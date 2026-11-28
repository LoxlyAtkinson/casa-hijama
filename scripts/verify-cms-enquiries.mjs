import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
const password = process.env.TEST_DB_PASSWORD;
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Use isolated local MySQL only.');
const database = `casa_enquiry_ui_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const fixtureEmail = 'enquiry-staff@example.test';
const fixturePassword = 'EnquiryStaffSecret123!';
const project = fileURLToPath(new URL('..', import.meta.url));
const evidence = fileURLToPath(new URL('../.experience/casa-cms-enquiry-journey/evidence/', import.meta.url));
await mkdir(evidence, { recursive: true });
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim();
const sourceHash = createHash('sha256');
for (const file of ['src/whatsapp-enquiry.js', 'server/public-api.mjs', 'src/body-journey.js', 'server/body-checkins.mjs']) {
  sourceHash.update(file).update(await readFile(join(project, file)));
}
const sourceSha256 = sourceHash.digest('hex');
const buildSha256 = createHash('sha256').update(await readFile(join(project, 'dist/index.html'))).digest('hex');

async function freePort() {
  const socket = createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const assigned = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return assigned;
}
const appPort = await freePort();
const base = `http://127.0.0.1:${appPort}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const app = spawn(process.execPath, ['server.mjs'], { cwd: project,
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CASA_EMAIL_ENABLED: 'false' }, stdio: 'ignore' });
const observations = [];
let browser;
let db;
function note(route, state, viewport, action, actual, screenshot) {
  observations.push({ route, state, viewport, sourceRevision, sourceSha256, buildSha256,
    timestamp: new Date().toISOString(), action, expected: state, actual, result: 'PASS', screenshot });
}
async function capture(page, file, state, action, actual) {
  const viewport = page.viewportSize();
  await page.screenshot({ path: join(evidence, file), fullPage: false });
  note(new URL(page.url()).pathname, state, viewport, action, actual, file);
}

try {
  let ready = false;
  for (let n = 0; n < 120; n += 1) {
    try { const response = await fetch(`${base}/api/health`); if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; } }
    catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Isolated app did not become database-ready.');
  db = await mysql.createPool({ host, port, database, user: 'root', password, dateStrings: true });
  await db.execute("INSERT INTO admin_users (email,password_hash,display_name,role,active,must_change_password) VALUES (?,?,?,'STAFF',1,0)",
    [fixtureEmail, passwordHash(fixturePassword), 'Enquiry Staff']);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('.enquiry-fab').click();
  await page.locator('.enquiry-dialog[open]').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'enquiry-title');
  const form = page.locator('.enquiry-form');
  await form.locator('[name=name]').fill('First Guest');
  await form.locator('[name=email]').fill('first@example.test');
  await form.locator('[name=category]').selectOption('consultation');
  await form.locator('[name=phone]').fill('0712345678');
  await form.locator('[name=message]').fill('Please explain a first visit.');
  await form.locator('[name=consent]').check();
  const [[before]] = await db.query('SELECT COUNT(*) AS n FROM enquiries');
  assert.equal(Number(before.n), 0);
  await capture(page, 'enquiry-form-1280.png', 'enquiry-form', 'Open Ask us and enter details', 'Focused dialog and required contact fields visible');
  await form.locator('button[type=submit]').click();
  await page.locator('.enquiry-result:not([hidden])').waitFor();
  const reference = await page.locator('.enquiry-reference strong').innerText();
  assert.match(reference, /^CHE-\d+$/);
  const href = await page.locator('.enquiry-whatsapp').getAttribute('href');
  const target = new URL(href);
  assert.equal(target.hostname, 'wa.me');
  assert.match(target.searchParams.get('text'), /First Guest/);
  assert.match(target.searchParams.get('text'), /Please explain a first visit/);
  const [[saved]] = await db.execute('SELECT customer_name,customer_email,customer_phone,category,message FROM enquiries WHERE reference=?', [reference]);
  assert.deepEqual({ ...saved }, { customer_name: 'First Guest', customer_email: 'first@example.test', customer_phone: '0712345678', category: 'consultation', message: 'Please explain a first visit.' });
  await capture(page, 'enquiry-saved-1280.png', 'enquiry-saved', 'Save enquiry without opening WhatsApp', `${reference} saved in DB; optional WhatsApp link contains saved details`);

  await page.locator('.enquiry-again').click();
  let releaseFailure;
  let requestPersisted;
  const persisted = new Promise(resolve => { requestPersisted = resolve; });
  let intercept = true;
  await page.route('**/api/enquiries', async route => {
    if (!intercept) return route.continue();
    intercept = false;
    await route.fetch();
    requestPersisted();
    await new Promise(resolve => { releaseFailure = resolve; });
    await route.abort('failed');
  });
  await form.locator('[name=name]').fill('Original Retry Guest');
  await form.locator('[name=email]').fill('retry@example.test');
  await form.locator('[name=category]').selectOption('products');
  await form.locator('[name=phone]').fill('0723456789');
  await form.locator('[name=message]').fill('Original product question.');
  await form.locator('[name=consent]').check();
  await form.locator('button[type=submit]').click();
  await Promise.race([persisted, new Promise((_, reject) => setTimeout(() => reject(new Error('Interrupted enquiry request did not reach the server.')), 15000))]);
  const [[persistedRow]] = await db.query("SELECT reference,customer_name,customer_email,customer_phone,category,message FROM enquiries WHERE customer_email='retry@example.test'");
  assert.deepEqual({ customer_name: persistedRow.customer_name, customer_phone: persistedRow.customer_phone, category: persistedRow.category, message: persistedRow.message },
    { customer_name: 'Original Retry Guest', customer_phone: '0723456789', category: 'products', message: 'Original product question.' });
  releaseFailure();
  await page.locator('.enquiry-status').getByText(/try again|failed to fetch/i).waitFor();
  await form.locator('button[type=submit]').waitFor({ state: 'visible' });
  assert.equal(await form.locator('button[type=submit]').isEnabled(), true, 'Interrupted save must reenable the form before editing');
  await form.locator('[name=name]').fill('Changed After Failed Save');
  await form.locator('[name=category]').selectOption('consultation');
  await form.locator('[name=message]').fill('Changed question after failed save.');
  await form.locator('button[type=submit]').click();
  await page.locator('.enquiry-result:not([hidden])').waitFor();
  assert.match(await page.locator('.enquiry-result p').first().innerText(), /latest edits were not saved/i);
  assert.equal(await page.locator('.enquiry-reference strong').innerText(), persistedRow.reference, 'Retry must return the original saved reference');
  const replayHref = new URL(await page.locator('.enquiry-whatsapp').getAttribute('href'));
  assert.match(replayHref.searchParams.get('text'), /Original Retry Guest/);
  assert.match(replayHref.searchParams.get('text'), /Original product question/);
  assert.doesNotMatch(replayHref.searchParams.get('text'), /Changed After Failed Save|Changed question after failed save/);
  const [[retryCount]] = await db.query("SELECT COUNT(*) AS n FROM enquiries WHERE customer_email='retry@example.test'");
  assert.equal(Number(retryCount.n), 1);
  const [[replayRow]] = await db.execute('SELECT reference,customer_name,customer_email,customer_phone,category,message FROM enquiries WHERE reference=?', [persistedRow.reference]);
  assert.deepEqual({ ...replayRow }, { ...persistedRow }, 'Retry must not mutate saved fields');
  await capture(page, 'enquiry-replay-1280.png', 'enquiry-replay', 'Retry after lost response, then edit enabled name, category and question', 'Original reference, fields and WhatsApp URL retained; changed edit warning and one DB row');
  await page.locator('.enquiry-again').click();
  await page.locator('.enquiry-close').click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.enquiry-fab').click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true);
  await capture(page, 'enquiry-form-390.png', 'enquiry-mobile', 'Open Ask us at phone width', 'Dialog fits without horizontal overflow');
  await page.locator('.enquiry-close').click();

  await page.locator('.bj-checkin-trigger').click();
  await page.locator('.bj-dialog[open]').waitFor();
  const intake = page.locator('.bj-intake-form');
  for (const name of ['duration', 'symptoms', 'goal', 'safety']) await intake.locator(`input[name=${name}]`).first().check();
  await intake.locator('button[type=submit]').click();
  await page.locator('.bj-intake-result:not([hidden])').waitFor();
  const contact = page.locator('.bj-contact-form');
  await contact.locator('[name=firstName]').fill('Body');
  await contact.locator('[name=surname]').fill('Guest');
  await contact.locator('[name=email]').fill('body@example.test');
  await contact.locator('[name=phone]').fill('0734567890');
  await contact.locator('button[type=submit]').click();
  const [[noConsent]] = await db.query('SELECT COUNT(*) AS n FROM body_checkins');
  assert.equal(Number(noConsent.n), 0, 'Unconsented check-in must not persist');
  await contact.locator('[name=consentHealth]').check();
  await capture(page, 'checkin-consent-390.png', 'checkin-consent', 'Review four answers and provide contact consent', 'Answers, safety language and explicit Send button visible');
  await contact.locator('button[type=submit]').click();
  await page.locator('.bj-saved:not([hidden])').waitFor();
  const bodyRef = await page.locator('.bj-saved-reference').innerText();
  assert.match(bodyRef, /^CHC-\d+$/);
  const [[bodyRow]] = await db.execute('SELECT first_name,surname,email,phone,region,consent_health_at FROM body_checkins WHERE reference=?', [bodyRef]);
  assert.equal(bodyRow.first_name, 'Body');
  assert.equal(bodyRow.surname, 'Guest');
  assert.equal(bodyRow.region, 'neck');
  assert(bodyRow.consent_health_at);
  await capture(page, 'checkin-saved-390.png', 'checkin-saved', 'Send private body check-in', `${bodyRef} saved; no appointment or diagnosis claim`);
  assert.equal((await fetch(base + '/api/admin/body-checkins')).status, 401);

  await page.locator('.bj-dialog-close').click();
  await page.locator('.bj-checkin-trigger').click();
  await page.locator('.bj-dialog[open]').waitFor();
  for (const name of ['duration', 'symptoms', 'goal', 'safety']) await intake.locator(`input[name=${name}]`).first().check();
  await intake.locator('button[type=submit]').click();
  await page.locator('.bj-intake-result:not([hidden])').waitFor();
  await contact.locator('[name=firstName]').fill('Original Checkin');
  await contact.locator('[name=surname]').fill('Retry Guest');
  await contact.locator('[name=email]').fill('checkin-retry@example.test');
  await contact.locator('[name=phone]').fill('0745678901');
  await contact.locator('[name=consentHealth]').check();
  let releaseCheckinFailure;
  let checkinRequestPersisted;
  const checkinPersisted = new Promise(resolve => { checkinRequestPersisted = resolve; });
  let interceptCheckin = true;
  await page.route('**/api/body-checkins', async route => {
    if (!interceptCheckin) return route.continue();
    interceptCheckin = false;
    await route.fetch();
    checkinRequestPersisted();
    await new Promise(resolve => { releaseCheckinFailure = resolve; });
    await route.abort('failed');
  });
  await contact.locator('button[type=submit]').click();
  await Promise.race([checkinPersisted, new Promise((_, reject) => setTimeout(() => reject(new Error('Interrupted check-in request did not reach the server.')), 15000))]);
  const [[originalCheckin]] = await db.query("SELECT reference,region,duration,symptoms,goal,safety,first_name,surname,email,phone FROM body_checkins WHERE email='checkin-retry@example.test'");
  assert.equal(originalCheckin.first_name, 'Original Checkin');
  assert.equal(originalCheckin.duration, 'Under a week');
  releaseCheckinFailure();
  await page.locator('.bj-send-status').getByText(/try again|failed to fetch/i).waitFor();
  assert.equal(await contact.locator('button[type=submit]').isEnabled(), true, 'Interrupted check-in must reenable the form before editing');
  await contact.locator('[name=firstName]').fill('Changed After Failure');
  await page.locator('.bj-edit').click();
  await intake.locator('input[name=duration]').nth(1).check();
  await intake.locator('button[type=submit]').click();
  await page.locator('.bj-intake-result:not([hidden])').waitFor();
  await contact.locator('button[type=submit]').click();
  await page.locator('.bj-saved:not([hidden])').waitFor();
  assert.equal(await page.locator('.bj-saved-reference').innerText(), originalCheckin.reference, 'Retry must return original check-in reference');
  assert.match(await page.locator('.bj-saved p').innerText(), /changes made after that submission were not saved/i);
  assert.equal(await page.locator('.bj-answer-summary').isVisible(), false, 'Edited answer summary must not appear under saved-original reference');
  assert.match(await page.locator('.bj-intake-result > h4').innerText(), /original check-in was received/i);
  assert.doesNotMatch(await page.locator('.bj-dialog').innerText(), /1–4 weeks/, 'Edited duration must not appear as saved');
  const [[checkinCount]] = await db.query("SELECT COUNT(*) AS n FROM body_checkins WHERE email='checkin-retry@example.test'");
  assert.equal(Number(checkinCount.n), 1, 'Retry must not create a second check-in');
  const [[replayCheckin]] = await db.execute('SELECT reference,region,duration,symptoms,goal,safety,first_name,surname,email,phone FROM body_checkins WHERE reference=?', [originalCheckin.reference]);
  assert.deepEqual({ ...replayCheckin }, { ...originalCheckin }, 'Retry must not mutate saved answers or contact details');
  await capture(page, 'checkin-replay-390.png', 'checkin-replay', 'Retry after lost response, then edit enabled contact and answer', 'Original reference, answers and contact retained; unsaved-edits notice and one DB row');

  const staff = await context.newPage();
  await staff.setViewportSize({ width: 1280, height: 800 });
  await staff.goto(base + '/admin', { waitUntil: 'domcontentloaded' });
  await staff.locator('[data-admin-form=login] [name=email]').fill(fixtureEmail);
  await staff.locator('[data-admin-form=login] [name=password]').fill(fixturePassword);
  await staff.locator('[data-admin-form=login] button[type=submit]').click();
  await staff.locator('[data-admin-view=enquiries]').waitFor();
  await staff.locator('[data-admin-view=enquiries]').click();
  await staff.getByText(reference).first().waitFor();
  await capture(staff, 'staff-enquiries-1280.png', 'staff-enquiries', 'Staff opens Enquiries', `${reference} visible privately`);
  await staff.locator('[data-admin-view=body-checkins]').click();
  await staff.getByText(bodyRef).first().waitFor();
  await capture(staff, 'staff-checkins-1280.png', 'staff-checkins', 'Staff opens Body check-ins', `${bodyRef} visible privately`);
  assert.equal(errors.length, 0, `Browser errors: ${errors.join('; ')}`);
  await writeFile(join(evidence, 'browser-log.json'), JSON.stringify(observations, null, 2));
  console.log(`Enquiry/check-in browser PASS: ${reference}, ${bodyRef}, DB persistence, replay, staff privacy, 1280/390.`);
} finally {
  if (browser) await browser.close();
  app.kill();
  if (db) await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
