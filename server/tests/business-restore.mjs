import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { statements } from '../migrations/001-init.mjs';
import { ensureContentCmsSchema } from '../content-cms.mjs';
import { ensureMediaSchema, mediaPath, validateMediaUpload } from '../media-cms.mjs';
import { ensureOperationsSchema, sendBusinessExport } from '../operations.mjs';
import { restoreBusinessData, validateBusinessExport } from '../business-restore.mjs';
import { passwordHash, verifyPassword } from '../api-utils.mjs';

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForApp(base) {
  for (let n = 0; n < 80; n++) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok && (await response.json()).data.database === 'ready') return;
    } catch { /* Startup is in progress. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Restored local app did not become ready.');
}

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const sourceName = `casa_restore_source_${suffix}`;
const targetName = `casa_restore_target_${suffix}`;
const recoveryEmail = 'recovery@example.test';
const recoveryPassword = 'Unique-Recovery-Test-Password-2026!';
const changedPassword = 'Changed-Recovery-Test-Password-2026!';
const oldPassword = 'Old-Owner-Test-Password-2026!';
const folder = await mkdtemp(join(tmpdir(), 'casa-restore-'));
const file = join(folder, 'business.json');
const root = await mysql.createConnection({ host, port, user: 'root', password });
let source;
let target;
let app;
let browser;
try {
  await root.query(`CREATE DATABASE \`${sourceName}\``);
  await root.query(`CREATE DATABASE \`${targetName}\``);
  source = await mysql.createPool({ host, port, database: sourceName, user: 'root', password, dateStrings: true });
  const connection = await source.getConnection();
  try {
    for (const sql of statements) await connection.query(sql);
    await ensureMediaSchema(connection);
    await ensureOperationsSchema(connection);
    await connection.execute(`INSERT INTO site_settings (setting_key,setting_value) VALUES ('booking_enabled','true')`);
    await ensureContentCmsSchema(connection);
    const oldHash = passwordHash(oldPassword);
    await connection.execute(`INSERT INTO admin_users (email,password_hash,display_name,role)
      VALUES ('owner@example.test',?,'Owner','SUPER_ADMIN')`, [oldHash]);
    await connection.execute(`INSERT INTO notification_test_sends
      (request_id,admin_id,recipient_email,status,receipt_code_hash,receipt_expires_at,receipt_verified_at)
      VALUES (?,1,'owner@example.test','ACCEPTED',?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR),UTC_TIMESTAMP())`,
    [randomUUID(), 'a'.repeat(64)]);
    await connection.execute(`INSERT INTO products (name,category,description,price_cents,price_label,image)
      VALUES ('Recovery Balm','skincare','Local recovery fixture',19000,'R190','/assets/product-1.jpg')`);
    await connection.execute(`INSERT INTO services (name,duration_minutes,buffer_minutes) VALUES ('Recovery Cupping',45,60)`);
    await connection.execute(`INSERT INTO therapists (name) VALUES ('Therapist')`);
    await connection.execute(`INSERT INTO bookings (customer_name,customer_phone,service_id,service_name,therapist_id,therapist_name,booking_date,start_minute,end_minute)
      VALUES ('Guest','0712345678',1,'Recovery Cupping',1,'Therapist','2026-12-02',540,585)`);
    await connection.execute(`INSERT INTO booking_slots (therapist_id,booking_date,slot_index,booking_id) VALUES (1,'2026-12-02',36,1)`);
    await connection.execute(`INSERT INTO notification_outbox (booking_id,logical_key,event_type,recipient_role,recipient_email,schedule_version,snapshot_json,due_at,next_attempt_at)
      VALUES (1,'restore-probe','REQUEST','STAFF','staff@example.test',1,'{}',NOW(),NOW())`);
    const fixture = await readFile(fileURLToPath(new URL('../../public/assets/shop-packshots/product-1.webp', import.meta.url)));
    const image = validateMediaUpload({ name: 'Treatment studio', alt: 'Warm treatment studio', mimeType: 'image/webp', dataBase64: fixture.toString('base64') });
    const [mediaRow] = await connection.execute(`INSERT INTO site_media (name,alt_text,mime_type,width,height,bytes,sha256,data_base64,created_by)
      VALUES (?,?,?,?,?,?,?,?,1)`, [image.name, image.alt, 'image/webp', image.width, image.height, image.bytes, image.sha256, image.dataBase64]);
    const imageUrl = mediaPath(mediaRow.insertId, image.sha256);
    await connection.execute(`UPDATE site_settings SET setting_value=? WHERE setting_key='home_intro_image'`, [JSON.stringify(imageUrl)]);
    const [[version]] = await connection.query('SELECT id,snapshot_json FROM site_content_versions ORDER BY id DESC LIMIT 1');
    const snapshot = { ...JSON.parse(version.snapshot_json), home_intro_image: imageUrl, home_intro_image_alt: image.alt };
    await connection.execute('UPDATE site_content_versions SET snapshot_json=? WHERE id=?', [JSON.stringify(snapshot), version.id]);
    await connection.execute('UPDATE site_content_drafts SET draft_json=? WHERE id=1', [JSON.stringify(snapshot)]);
  } finally { connection.release(); }
  const response = { chunks: [], headersSent: false,
    writeHead() { this.headersSent = true; }, write(chunk) { this.chunks.push(chunk); return true; },
    end(chunk) { this.chunks.push(chunk); }, destroy(error) { throw error; } };
  await sendBusinessExport(source, response);
  const raw = response.chunks.join('');
  const document = JSON.parse(raw);
  assert.equal(validateBusinessExport(document).bookings, 1);
  assert.equal(validateBusinessExport(document).site_media, 1);
  const legacyDocument = structuredClone(document);
  delete legacyDocument.tables.site_media;
  assert.equal(validateBusinessExport(legacyDocument).site_media, 0);
  const corruptImageDocument = structuredClone(document);
  corruptImageDocument.tables.site_media[0].sha256 = '0'.repeat(64);
  assert.throws(() => validateBusinessExport(corruptImageDocument), /altered CMS image/);
  assert(!raw.includes(oldPassword));
  assert(!raw.includes('scrypt$'));
  await writeFile(file, raw, { mode: 0o600 });

  const env = { ...process.env, DB_HOST: host, DB_PORT: String(port), DB_NAME: targetName,
    DB_USER: 'root', DB_PASSWORD: password, CONFIRM_RESTORE_DB: targetName,
    RESTORE_ADMIN_EMAIL: recoveryEmail, RESTORE_ADMIN_PASSWORD: recoveryPassword,
    CASA_EMAIL_ENABLED: 'false' };
  const script = fileURLToPath(new URL('../../scripts/restore-business-export.mjs', import.meta.url));
  const refused = spawnSync(process.execPath, [script, file], { env: { ...env, DB_HOST: 'db.example.test' }, encoding: 'utf8' });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /loopback MySQL host/);
  const run = spawnSync(process.execPath, [script, file], { env, encoding: 'utf8', timeout: 180000 });
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout.trim());
  assert.equal(report.mailJobsHeld, 1);
  assert.equal(report.disabledOtherAdmins, 1);
  target = await mysql.createPool({ host, port, database: targetName, user: 'root', password, dateStrings: true });
  const [[booking]] = await target.query('SELECT b.customer_name,s.name AS service_name FROM bookings b JOIN services s ON s.id=b.service_id');
  const [[media]] = await target.query('SELECT sha256,data_base64,alt_text FROM site_media LIMIT 1');
  assert.equal(media.sha256, document.tables.site_media[0].sha256);
  assert.equal(media.data_base64, document.tables.site_media[0].data_base64);
  assert.equal(media.alt_text, 'Warm treatment studio');
  const [[restoredSetting]] = await target.query("SELECT setting_value FROM site_settings WHERE setting_key='home_intro_image'");
  assert.equal(JSON.parse(restoredSetting.setting_value), mediaPath(document.tables.site_media[0].id, media.sha256));
  const [[restoredVersion]] = await target.query('SELECT snapshot_json FROM site_content_versions ORDER BY id DESC LIMIT 1');
  assert.equal(JSON.parse(restoredVersion.snapshot_json).home_intro_image, JSON.parse(restoredSetting.setting_value));
  assert.equal(booking.service_name, 'Recovery Cupping');
  const [[slot]] = await target.query('SELECT booking_id FROM booking_slots');
  assert.equal(Number(slot.booking_id), 1);
  const [[job]] = await target.query('SELECT status,last_error_code FROM notification_outbox');
  assert.equal(job.status, 'UNKNOWN');
  assert.equal(job.last_error_code, 'RESTORED_NEEDS_REVIEW');
  const [[restoredReceipt]] = await target.query('SELECT receipt_code_hash,receipt_expires_at,receipt_verified_at FROM notification_test_sends LIMIT 1');
  assert.equal(restoredReceipt.receipt_code_hash, null);
  assert.equal(restoredReceipt.receipt_expires_at, null);
  assert.equal(restoredReceipt.receipt_verified_at, null);
  const [[bookingState]] = await target.query("SELECT setting_value FROM site_settings WHERE setting_key='booking_enabled'");
  assert.equal(JSON.parse(bookingState.setting_value), false, 'restored booking must remain closed until the owner reviews operations');
  const [admins] = await target.query('SELECT email,password_hash,active,must_change_password FROM admin_users ORDER BY id');
  assert.equal(admins.length, 2);
  assert.equal(admins.find(row => row.email === 'owner@example.test').active, 0);
  assert.equal(admins.find(row => row.email === recoveryEmail).must_change_password, 1);
  assert(verifyPassword(recoveryPassword, admins.find(row => row.email === recoveryEmail).password_hash));
  const corrupt = structuredClone(document);
  corrupt.tables.bookings[0].service_id = 999999;
  const restoreConnection = await target.getConnection();
  try {
    await assert.rejects(restoreBusinessData(restoreConnection, corrupt, { recoveryEmail, recoveryPassword }), /foreign key constraint/i);
  } finally { restoreConnection.release(); }
  const [[surviving]] = await target.query('SELECT customer_name FROM bookings WHERE id=1');
  assert.equal(surviving.customer_name, 'Guest', 'failed import must roll back the prior data');
  const repeated = spawnSync(process.execPath, [script, file], { env, encoding: 'utf8' });
  assert.notEqual(repeated.status, 0);
  assert.match(repeated.stderr, /not empty/);
  assert.equal((await readFile(file, 'utf8')).length, raw.length);
  const appPort = await freePort();
  const base = `http://127.0.0.1:${appPort}`;
  app = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('../..', import.meta.url)),
    env: { ...env, PORT: String(appPort), CMS_BOOTSTRAP_EMAIL: '', CMS_BOOTSTRAP_PASSWORD_HASH: '' }, stdio: 'ignore' });
  await waitForApp(base);
  const recoveredImage = await fetch(base + JSON.parse(restoredSetting.setting_value));
  assert.equal(recoveredImage.status, 200);
  assert.equal(createHash('sha256').update(Buffer.from(await recoveredImage.arrayBuffer())).digest('hex'), media.sha256);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  const evidence = fileURLToPath(new URL('../../.experience/casa-cms-recovery/evidence/', import.meta.url));
  await mkdir(evidence, { recursive: true });
  const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8' }).trim();
  const buildSha256 = createHash('sha256').update(await readFile(new URL('../../dist/index.html', import.meta.url))).digest('hex');
  const observations = [];
  const capture = async (filename, state, action, actual) => {
    await page.screenshot({ path: join(evidence, filename), fullPage: true });
    observations.push({ route: '/super-admin', state, viewport: { width: 1440, height: 900 }, sourceRevision,
      buildSha256, timestamp: new Date().toISOString(), action, expected: state, actual, result: 'PASS', screenshot: filename });
  };
  await page.goto(`${base}/super-admin`, { waitUntil: 'domcontentloaded' });
  const login = page.locator('form[data-admin-form="login"]');
  await login.waitFor();
  await login.locator('input[name="email"]').fill('owner@example.test');
  await login.locator('input[name="password"]').fill(oldPassword);
  await login.locator('button[type="submit"]').click();
  await assert.doesNotReject(() => page.locator('.admin-login-error').getByText(/incorrect/i).waitFor());
  assert.equal(await page.locator('.admin-shell').count(), 0, 'former owner must not enter the restored workspace');
  await capture('recovery-former-admin-denied.png', 'former-admin-denied', 'Sign in with exported former owner password', 'Access denied; workspace not rendered');
  await login.locator('input[name="email"]').fill(recoveryEmail);
  await login.locator('input[name="password"]').fill(recoveryPassword);
  await login.locator('button[type="submit"]').click();
  const change = page.locator('form[data-admin-form="change-password"]');
  await change.waitFor();
  await page.getByRole('heading', { name: /make this account yours/i }).waitFor();
  assert.equal(await page.locator('.admin-shell').count(), 0, 'workspace stays locked before password change');
  await capture('recovery-first-login.png', 'first-login-password-change', 'Sign in as recovery Super Admin', 'Password change required before workspace access');
  await change.locator('input[name="currentPassword"]').fill(recoveryPassword);
  await change.locator('input[name="newPassword"]').fill(changedPassword);
  await change.locator('input[name="confirmPassword"]').fill(changedPassword);
  await change.locator('button[type="submit"]').click();
  await page.getByText('Password updated. Please sign in again.').waitFor();
  await login.locator('input[name="email"]').fill(recoveryEmail);
  await login.locator('input[name="password"]').fill(changedPassword);
  await login.locator('button[type="submit"]').click();
  await page.getByRole('heading', { name: 'Live booking is off.' }).waitFor();
  await capture('recovery-dashboard.png', 'booking-off-dashboard', 'Change password and sign in again', 'Recovered overview shows Live booking is off');
  await page.locator('button[data-admin-view="bookings"]').first().click();
  await page.getByText('Guest', { exact: true }).first().waitFor();
  await page.getByText('Recovery Cupping').first().waitFor();
  await capture('recovery-appointments.png', 'recovered-appointment', 'Open Appointments', 'Guest and Recovery Cupping are visible');
  await page.locator('button[data-admin-view="products"]').first().click();
  await page.getByText('Recovery Balm').first().waitFor();
  await capture('recovery-products.png', 'recovered-product', 'Open Products', 'Recovery Balm is visible');
  await writeFile(join(evidence, 'browser-log.json'), JSON.stringify(observations, null, 2));
  console.log('Business recovery: local guards, relational import, rollback, first-login password change, former-admin denial, booking off, and recovered booking/product browser checks passed.');
} finally {
  if (browser) await browser.close();
  if (app) app.kill();
  if (source) await source.end();
  if (target) await target.end();
  await root.query(`DROP DATABASE IF EXISTS \`${sourceName}\``);
  await root.query(`DROP DATABASE IF EXISTS \`${targetName}\``);
  await root.end();
  await rm(folder, { recursive: true, force: true });
}
