import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
const password = process.env.TEST_DB_PASSWORD;
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Use isolated local MySQL only.');
const database = `casa_receipt_ui_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const project = fileURLToPath(new URL('..', import.meta.url));
const evidence = fileURLToPath(new URL('../.experience/casa-cms-inbox-receipt/evidence/', import.meta.url));
await mkdir(evidence, { recursive: true });
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim();
const sourceHash = createHash('sha256');
for (const file of ['server/notifications.mjs', 'server/admin-api.mjs', 'server/db.mjs', 'server/migrations/001-init.mjs', 'src/admin.js']) {
  sourceHash.update(file).update(await readFile(join(project, file)));
}
const sourceSha256 = sourceHash.digest('hex');
const buildSha256 = createHash('sha256').update(await readFile(join(project, 'dist/index.html'))).digest('hex');
async function freePort() {
  const socket = createTcpServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const assigned = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return assigned;
}
const appPort = await freePort();
const base = `http://127.0.0.1:${appPort}`;
const received = [];
const gateway = createHttpServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const mail = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  received.push(mail);
  response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ success: true, messageId: randomUUID() }));
});
await new Promise(resolve => gateway.listen(0, '127.0.0.1', resolve));
const gatewayUrl = `http://127.0.0.1:${gateway.address().port}/api/email/send`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const app = spawn(process.execPath, ['server.mjs'], { cwd: project,
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, NODE_ENV: 'test', CASA_EMAIL_ENABLED: 'true',
    CASA_EMAIL_GATEWAY_URL: gatewayUrl, CASA_EMAIL_TEST_RECIPIENTS: 'proof@example.test', CASA_EMAIL_POLL_MS: '3600000',
    CMS_BOOTSTRAP_EMAIL: 'owner@example.test', CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('ReceiptOwner12345!') }, stdio: 'ignore' });
const observations = [];
let db;
let browser;
function note(page, state, action, actual, screenshot) {
  observations.push({ route: new URL(page.url()).pathname, state, viewport: page.viewportSize(),
    timestamp: new Date().toISOString(), sourceRevision, sourceSha256, buildSha256,
    action, expected: state, actual, result: 'PASS', screenshot });
}
async function capture(page, file, state, action, actual) {
  await page.screenshot({ path: join(evidence, file), fullPage: false });
  note(page, state, action, actual, file);
}
async function signIn(page, path, email, secret) {
  await page.goto(base + path, { waitUntil: 'domcontentloaded' });
  await page.locator('form[data-admin-form=login] input[name=email]').fill(email);
  await page.locator('form[data-admin-form=login] input[name=password]').fill(secret);
  await page.locator('form[data-admin-form=login] button[type=submit]').click();
  await page.locator('.admin-shell').waitFor();
}
async function clickNotifications(page) {
  await page.locator('button[data-admin-view=notifications]').click();
  await page.locator('h1').getByText('Notifications.').waitFor();
}
function latestCode() {
  const text = received.at(-1)?.text || '';
  const code = /code within 30 minutes: ([A-F0-9]{12})/.exec(text)?.[1];
  assert(code, 'Fake gateway must receive a code-bearing message.');
  return code;
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try { const response = await fetch(base + '/api/health'); if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; } }
    catch { /* App starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Isolated app did not become database ready.');
  db = await mysql.createPool({ host, port, database, user: 'root', password, dateStrings: true });
  await db.execute("INSERT INTO admin_users (email,password_hash,display_name,role,active,must_change_password) VALUES (?,?,?,'STAFF',1,0)",
    ['staff@example.test', passwordHash('ReceiptStaff12345!'), 'Receipt Staff']);
  browser = await chromium.launch({ headless: true });
  const ownerContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const owner = await ownerContext.newPage();
  const pageErrors = [];
  owner.on('pageerror', error => pageErrors.push(error.message));
  await signIn(owner, '/super-admin', 'owner@example.test', 'ReceiptOwner12345!');
  await clickNotifications(owner);
  const sendForm = owner.locator('form[data-admin-form=notification-test-send]');
  await sendForm.locator('input[name=recipient]').fill('proof@example.test');
  await sendForm.locator('input[name=acknowledgeExternalSend]').check();
  assert.equal(received.length, 0);
  await capture(owner, 'owner-test-form-1280.png', 'approved-inbox-test-form', 'Open Notifications as Super Admin', 'Approved recipient and explicit send consent are visible');
  await sendForm.locator('button[type=submit]').click();
  await owner.locator('form[data-admin-form=notification-inbox-verify]').first().waitFor();
  assert.equal(received.length, 1);
  assert.deepEqual(received[0].to, ['proof@example.test']);
  const firstCode = latestCode();
  assert(!(await owner.locator('body').innerText()).includes(firstCode), 'Code must not appear in CMS markup.');
  const firstForm = owner.locator('form[data-admin-form=notification-inbox-verify]').first();
  const firstId = Number(await firstForm.getAttribute('data-id'));
  assert.match(received[0].subject, new RegExp(`test #${firstId}$`), 'Mail subject identifies the CMS test.');
  assert.match(received[0].text, new RegExp(`Test ID: ${firstId}(?:\\n|$)`), 'Mail body identifies the CMS test.');
  assert.match(await firstForm.locator('label').innerText(), new RegExp(`test #${firstId}`), 'CMS code form identifies the same test.');
  const [[preProof]] = await db.execute('SELECT receipt_code_hash,receipt_verified_at FROM notification_test_sends WHERE id=?', [firstId]);
  assert(preProof.receipt_code_hash && !preProof.receipt_verified_at);
  await firstForm.locator('input[name=code]').focus();
  await owner.keyboard.press('Tab');
  assert.equal(await owner.evaluate(() => document.activeElement?.textContent?.trim()), 'Verify inbox receipt', 'Keyboard Tab reaches the proof action.');
  await firstForm.scrollIntoViewIfNeeded();
  await capture(owner, 'owner-pending-1280.png', 'inbox-code-pending', 'Submit approved test email', 'Gateway receives code; CMS shows pending verification without exposing code');
  const activeSendForm = owner.locator('form[data-admin-form=notification-test-send]');
  await activeSendForm.locator('input[name=recipient]').fill('proof@example.test');
  await activeSendForm.locator('input[name=acknowledgeExternalSend]').check();
  await activeSendForm.locator('button[type=submit]').click();
  await activeSendForm.locator('.admin-section-feedback').getByText(new RegExp(`Test #${firstId} is still active`)).waitFor();
  assert.equal(received.length, 1, 'Active same-address rejection cannot send a second email.');
  await activeSendForm.scrollIntoViewIfNeeded();
  await capture(owner, 'owner-active-test-1280.png', 'active-test-rejected', 'Request a second test for the same active inbox', `Inline feedback points to test #${firstId}; no second mail was sent`);
  await firstForm.locator('input[name=code]').fill('000000000000');
  await firstForm.locator('button[type=submit]').click();
  await firstForm.locator('.admin-section-feedback').getByText(/did not match/i).waitFor();
  const [[wrong]] = await db.execute('SELECT receipt_attempts,receipt_verified_at FROM notification_test_sends WHERE id=?', [firstId]);
  assert.equal(Number(wrong.receipt_attempts), 1);
  assert.equal(wrong.receipt_verified_at, null);
  await capture(owner, 'owner-wrong-code-1280.png', 'wrong-code-feedback', 'Enter an incorrect code', 'Inline error appears; no inbox proof is recorded');
  await firstForm.locator('input[name=code]').fill(firstCode);
  await firstForm.locator('button[type=submit]').click();
  await owner.locator('.admin-inbox-proofs').getByText(/Inbox verified/i).waitFor();
  const [[proved]] = await db.execute('SELECT receipt_code_hash,receipt_verified_at FROM notification_test_sends WHERE id=?', [firstId]);
  assert.equal(proved.receipt_code_hash, null);
  assert(proved.receipt_verified_at);
  const [[audit]] = await db.execute("SELECT COUNT(*) AS n FROM admin_audit_events WHERE action='INBOX_RECEIPT_VERIFIED' AND subject_id=?", [String(firstId)]);
  assert.equal(Number(audit.n), 1);
  await capture(owner, 'owner-verified-1280.png', 'inbox-receipt-verified', 'Enter the code from fake gateway', 'Verified receipt appears with audit record and no code leak');

  const secondSend = owner.locator('form[data-admin-form=notification-test-send]');
  await secondSend.locator('input[name=recipient]').fill('proof@example.test');
  await secondSend.locator('input[name=acknowledgeExternalSend]').check();
  await secondSend.locator('button[type=submit]').click();
  await owner.locator('form[data-admin-form=notification-inbox-verify]').first().waitFor();
  assert.equal(received.length, 2);
  const secondCode = latestCode();
  const secondForm = owner.locator('form[data-admin-form=notification-inbox-verify]').first();
  const secondId = Number(await secondForm.getAttribute('data-id'));
  await owner.setViewportSize({ width: 390, height: 844 });
  await secondForm.locator('input[name=code]').focus();
  await owner.keyboard.press('Tab');
  assert.equal(await owner.evaluate(() => document.activeElement?.textContent?.trim()), 'Verify inbox receipt', 'Phone keyboard Tab reaches the proof action.');
  await owner.setViewportSize({ width: 1280, height: 800 });
  await db.execute('UPDATE notification_test_sends SET receipt_expires_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 SECOND) WHERE id=?', [secondId]);
  await secondForm.locator('input[name=code]').fill(secondCode);
  await secondForm.locator('button[type=submit]').click();
  await secondForm.locator('.admin-section-feedback').getByText(/expired|attempt limit/i).waitFor();
  const [[expired]] = await db.execute('SELECT receipt_verified_at FROM notification_test_sends WHERE id=?', [secondId]);
  assert.equal(expired.receipt_verified_at, null);
  await capture(owner, 'owner-expired-1280.png', 'expired-code-feedback', 'Enter a code after expiry', 'Inline recovery says to send a new controlled test email');

  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.reload({ waitUntil: 'domcontentloaded' });
  await clickNotifications(owner);
  assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Phone view must not overflow.');
  assert(await owner.locator('.admin-inbox-proofs').getByText(/Inbox verified/i).count());
  assert.equal(await owner.locator(`form[data-admin-form=notification-inbox-verify][data-id="${secondId}"]`).count(), 0, 'Expired code form must disappear after reload.');
  assert.match(await owner.locator('.admin-inbox-proofs').innerText(), /expired\. Send a new controlled test email/i);
  await owner.locator('.admin-inbox-proofs').scrollIntoViewIfNeeded();
  await capture(owner, 'owner-verified-390.png', 'mobile-verified-and-expired-proof', 'Open Notifications on a phone after expiry', 'Verified receipt remains visible; expired form is gone with a new-test next step at 390 CSS px');

  const staffContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const staff = await staffContext.newPage();
  await signIn(staff, '/admin', 'staff@example.test', 'ReceiptStaff12345!');
  await clickNotifications(staff);
  assert.equal(await staff.locator('form[data-admin-form=notification-test-send]').count(), 0);
  assert.equal(await staff.locator('form[data-admin-form=notification-inbox-verify]').count(), 0);
  const denied = await staff.evaluate(async id => {
    const me = await fetch('/api/admin/me').then(response => response.json());
    const response = await fetch(`/api/admin/notifications/test-sends/${id}/verify`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.data.csrfToken },
      body: JSON.stringify({ code: '000000000000' }),
    });
    return response.status;
  }, secondId);
  assert.equal(denied, 403);
  await staff.locator('.admin-record-list').scrollIntoViewIfNeeded();
  await capture(staff, 'staff-denied-390.png', 'staff-proof-controls-denied', 'Open Notifications as Staff and call proof endpoint', 'Proof controls absent and direct Staff API write denied 403');

  await owner.setViewportSize({ width: 1280, height: 800 });
  for (let sent = 3; sent <= 6; sent += 1) {
    const send = owner.locator('form[data-admin-form=notification-test-send]');
    await send.locator('input[name=recipient]').fill('proof@example.test');
    await send.locator('input[name=acknowledgeExternalSend]').check();
    await send.locator('button[type=submit]').click();
    for (let poll = 0; received.length < sent && poll < 100; poll += 1) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(received.length, sent, `Fake gateway received controlled test ${sent} only once.`);
    const [[latest]] = await db.query('SELECT MAX(id) AS id FROM notification_test_sends');
    await owner.locator(`form[data-admin-form=notification-inbox-verify][data-id="${latest.id}"]`).waitFor();
    await db.execute('UPDATE notification_test_sends SET receipt_expires_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 SECOND) WHERE id=?', [latest.id]);
  }
  const throttledSend = owner.locator('form[data-admin-form=notification-test-send]');
  await throttledSend.locator('input[name=recipient]').fill('proof@example.test');
  await throttledSend.locator('input[name=acknowledgeExternalSend]').check();
  await throttledSend.locator('button[type=submit]').click();
  await throttledSend.locator('.admin-section-feedback').getByText(/about an hour/i).waitFor();
  const [[sentRows]] = await db.query('SELECT COUNT(*) AS n FROM notification_test_sends');
  assert.equal(Number(sentRows.n), 6, 'Durable quota must stop at six rows.');
  assert.equal(received.length, 6, 'Seventh request cannot hand mail to the fake gateway.');
  await throttledSend.scrollIntoViewIfNeeded();
  await capture(owner, 'owner-send-throttled-1280.png', 'send-rate-limited', 'Request a seventh controlled test within one hour', 'Inline retry message appears after six durable send rows; fake gateway received exactly six');
  assert.deepEqual(pageErrors, []);
  await writeFile(join(evidence, 'browser-log.json'), JSON.stringify(observations, null, 2));
  console.log(`Casa inbox receipt browser journey passed: ${observations.length} observed states; no real email sent.`);
} finally {
  await browser?.close();
  app.kill();
  await db?.end();
  await new Promise(resolve => gateway.close(resolve));
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
