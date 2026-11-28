import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
const password = process.env.TEST_DB_PASSWORD;
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated loopback MySQL only.');
const database = `casa_booking_ui_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4491);
const base = `http://127.0.0.1:${appPort}`;
const staffEmail = 'booking-staff@example.test';
const staffPassword = 'BookingStaffTest123!';
const cwd = fileURLToPath(new URL('..', import.meta.url));
const evidenceDir = resolve(cwd, '.experience/casa-cms-booking-journey/evidence');
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
const buildSha256 = createHash('sha256').update(await readFile(resolve(cwd, 'dist/index.html'))).digest('hex');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const plusDays = (day, amount) => { const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + amount); return date.toISOString().slice(0, 10); };
const weekday = day => new Date(`${day}T00:00:00Z`).getUTCDay();
let selectedDate = plusDays(today, 4);
while (weekday(selectedDate) === 0) selectedDate = plusDays(selectedDate, 1);
let closureDate = plusDays(selectedDate, 1);
while (weekday(closureDate) === 0) closureDate = plusDays(closureDate, 1);
const sunday = (() => { let date = plusDays(today, 1); while (weekday(date) !== 0) date = plusDays(date, 1); return date; })();
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const fakeGateway = createServer((request, response) => {
  request.resume(); response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ success: true, messageId: 'booking-fixture-only' }));
});
await new Promise(resolve => fakeGateway.listen(0, '127.0.0.1', resolve));
const gatewayPort = fakeGateway.address().port;
const child = spawn(process.execPath, ['server.mjs'], { cwd, env: { ...process.env,
  PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password,
  CMS_BOOTSTRAP_EMAIL: 'owner-booking@example.test', CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('OwnerBookingTest123!'),
  CASA_EMAIL_ENABLED: 'true', CASA_EMAIL_POLL_MS: '3600000', CASA_EMAIL_GATEWAY_URL: `http://127.0.0.1:${gatewayPort}/send`,
}, stdio: 'ignore' });
let browser;
let db;
let activePage;
let phase = 'startup';
const observations = [];
await mkdir(evidenceDir, { recursive: true });
const capture = async (page, state, action, expected, actual, filename, route) => {
  const viewport = page.viewportSize();
  await page.screenshot({ path: resolve(evidenceDir, filename), fullPage: false });
  observations.push({ route, state, viewport, sourceRevision, buildSha256, timestamp: new Date().toISOString(), action, expected, actual, result: 'PASS', screenshot: filename });
};
const goToDay = async (page, day) => {
  const button = page.locator(`#booking-form [data-booking-day="${day}"]`);
  for (let attempt = 0; attempt < 5 && await button.count() === 0; attempt += 1) {
    const visible = await page.locator('#booking-form [data-booking-day]').first().getAttribute('data-booking-day');
    const direction = visible.slice(0, 7) < day.slice(0, 7) ? 'next' : 'prev';
    await page.locator(`#booking-form .booking-date-${direction}`).click();
  }
  await button.waitFor();
  return button;
};
async function waitForApp() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try { const response = await fetch(`${base}/api/health`); if (response.ok && (await response.json()).data.database === 'ready') return; } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Isolated Casa server did not become ready.');
}
async function openBooking(page) {
  await page.goto(`${base}/?booking=open`, { waitUntil: 'domcontentloaded' });
  await page.locator('#booking-dialog[open] #booking-form').waitFor();
  await page.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length > 1);
}
async function selectDayAndTime(page, day, time) {
  await page.locator('#booking-form [name=treatment]').selectOption('1');
  await (await goToDay(page, day)).click();
  await page.locator(`#booking-form [data-booking-time="${time}"]`).waitFor();
}
try {
  await waitForApp();
  phase = 'staff configuration';
  db = await mysql.createConnection({ host, port, database, user: 'root', password });
  await db.execute("INSERT INTO admin_users (email,password_hash,display_name,role,must_change_password) VALUES (?,?,?,'STAFF',0)", [staffEmail, passwordHash(staffPassword), 'Booking Staff']);
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const [rows] = await db.query('SELECT last_run_at FROM notification_worker_state WHERE id=1');
    if (rows[0]?.last_run_at) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ headless: true });
  const admin = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
  activePage = admin;
  const pageErrors = [];
  admin.on('pageerror', error => pageErrors.push(error.message));
  await admin.goto(`${base}/admin`, { waitUntil: 'domcontentloaded' });
  await admin.locator('[data-admin-form=login] [name=email]').fill(staffEmail);
  await admin.locator('[data-admin-form=login] [name=password]').fill(staffPassword);
  await admin.locator('[data-admin-form=login] button[type=submit]').click();
  await admin.locator('[data-admin-view=availability]').first().waitFor();
  await admin.locator('[data-admin-view=availability]').first().click();
  await admin.locator('form[data-admin-form=service][data-id="1"]').waitFor();
  const service = admin.locator('form[data-admin-form=service][data-id="1"]');
  await service.locator('[name=durationMinutes]').fill('45');
  await service.locator('[name=bufferMinutes]').fill('60');
  await service.locator('button[type=submit]').click();
  await admin.getByText('Treatment saved.', { exact: false }).first().waitFor();
  const therapistTwo = admin.locator('form[data-admin-form=therapist][data-id="2"]');
  await therapistTwo.locator('[name=active]').uncheck();
  await therapistTwo.locator('button[type=submit]').click();
  await admin.getByText('Therapist saved.', { exact: false }).first().waitFor();
  const weekly = admin.locator('form[data-admin-form=weekly-hours]');
  for (let day = 1; day <= 6; day += 1) {
    const row = weekly.locator(`.admin-setup-day[data-day-index="${day}"]`);
    await row.locator(`input[name="day-${day}"]`).check();
    await row.locator('[data-window-start]').fill('09:00');
    await row.locator('[data-window-end]').fill('17:00');
  }
  assert.equal(await weekly.locator('.admin-setup-day[data-day-index="0"] input[name="day-0"]').isChecked(), false);
  await weekly.locator('button[type=submit]').click();
  await weekly.locator('.admin-section-state').getByText('Weekly hours saved').waitFor();
  const closures = admin.locator('form[data-admin-form=closed-dates]');
  await closures.locator('[name=newClosedDate]').fill(closureDate);
  await closures.locator('[data-admin-action=add-closed-date]').click();
  await closures.locator('button[type=submit]').click();
  await closures.locator('.admin-section-state').getByText('Closed dates saved').waitFor();
  const live = admin.locator('form[data-admin-form=live-booking]');
  await live.getByText('Booking email worker ready').waitFor();
  await live.locator('[name=booking_enabled]').check();
  await live.locator('button[type=submit]').click();
  await live.locator('.admin-section-state').getByText('Live booking is open').waitFor();
  await admin.reload({ waitUntil: 'domcontentloaded' });
  await admin.locator('[data-admin-view=availability]').first().click();
  await admin.locator('form[data-admin-form=service][data-id="1"] [name=durationMinutes]').waitFor();
  assert.equal(await admin.locator('form[data-admin-form=service][data-id="1"] [name=durationMinutes]').inputValue(), '45');
  assert.equal(await admin.locator('form[data-admin-form=service][data-id="1"] [name=bufferMinutes]').inputValue(), '60');
  assert.equal(await admin.locator('form[data-admin-form=weekly-hours] .admin-setup-day[data-day-index="0"] input[name="day-0"]').isChecked(), false);
  assert.equal(await admin.locator('form[data-admin-form=live-booking] [name=booking_enabled]').isChecked(), true);
  await capture(admin, 'staff-schedule-saved', 'Save treatment, hours, Sunday off, closure and live switch; reload', 'Persisted 45-minute session, 60-minute gap and live switch', 'Saved controls reloaded; Sunday off', 'staff-schedule-1280.png', '/admin');

  phase = 'visitor request';
  const visitor = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
  activePage = visitor;
  visitor.on('pageerror', error => pageErrors.push(error.message));
  await openBooking(visitor);
  assert.equal(await visitor.locator('#booking-form [name=treatment]').inputValue(), '');
  assert.equal(await (await goToDay(visitor, selectedDate)).isDisabled(), true, 'date must wait for treatment');
  await visitor.locator('#booking-form [name=treatment]').selectOption('1');
  const sundayButton = await goToDay(visitor, sunday);
  assert.equal(await sundayButton.getAttribute('aria-disabled'), 'true', 'Sunday must be visibly off');
  const closureButton = await goToDay(visitor, closureDate);
  assert.equal(await closureButton.getAttribute('aria-disabled'), 'true', 'one-off closure must be marked');
  const dayButton = await goToDay(visitor, selectedDate);
  await dayButton.focus(); await dayButton.press('Enter');
  await visitor.locator('#booking-form [data-booking-time="09:00"]').waitFor();
  const firstTime = visitor.locator('#booking-form [data-booking-time="09:00"]');
  assert.match(await firstTime.innerText(), /09:00.{1,3}09:45/);
  assert.match(await visitor.locator('.booking-service-note').innerText(), /45 minute treatment.*60 minute studio gap/s);
  await firstTime.focus(); await firstTime.press('Space');
  assert.equal(await firstTime.getAttribute('aria-pressed'), 'true');
  await firstTime.scrollIntoViewIfNeeded();
  await capture(visitor, 'visitor-exact-times', 'Choose treatment, keyboard-activate day and time', '45-minute exact span and separate 60-minute gap', await visitor.locator('.booking-selection').innerText(), 'visitor-times-1280.png', '/?booking=open');
  await visitor.locator('#booking-form [name=name]').fill('Journey Guest');
  await visitor.locator('#booking-form [name=phone]').fill('0712345678');
  await visitor.locator('#booking-form [name=email]').fill('journey@example.test');
  await visitor.locator('#booking-form [name=confirm]').check();
  await visitor.locator('#booking-form .form-submit').click();
  await visitor.locator('#booking-confirmation-title').waitFor({ state: 'visible' });
  const reference = await visitor.locator('[data-booking-confirmation=reference]').innerText();
  assert.match(reference, /^CHB-/);
  assert.match(await visitor.locator('[data-booking-confirmation=when]').innerText(), /09:00.{1,3}09:45/);
  assert.match(await visitor.locator('.booking-confirmation-copy').innerText(), /held for review/);
  assert.equal(visitor.context().pages().length, 1, 'WhatsApp should remain optional');
  await capture(visitor, 'visitor-request-saved', 'Submit exact appointment request', 'Saved reference and pending confirmation', reference, 'visitor-confirmation-1280.png', '/?booking=open');
  const [[booking]] = await db.query('SELECT id,status,start_minute,end_minute FROM bookings WHERE reference=?', [reference]);
  assert.equal(booking.status, 'REQUESTED'); assert.equal(Number(booking.start_minute), 540); assert.equal(Number(booking.end_minute), 645);
  const [[held]] = await db.query('SELECT COUNT(*) AS n FROM booking_slots WHERE booking_id=?', [booking.id]);
  assert.equal(Number(held.n), 7, '45+60 minutes occupies seven 15-minute slots');
  const conflict = await fetch(`${base}/api/booking/request`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: randomUUID(), name: 'Second Guest', phone: '0712345678', email: 'second@example.test', serviceId: 1, therapistId: 1, date: selectedDate, time: '09:30', people: 1, notes: '', consent: true }) });
  assert.equal(conflict.status, 409, `Overlapping direct request should conflict: ${await conflict.text()}`);
  phase = 'mobile occupancy';
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  activePage = phone;
  phone.on('pageerror', error => pageErrors.push(error.message));
  await openBooking(phone);
  await selectDayAndTime(phone, selectedDate, '09:00');
  assert.equal(await phone.locator('#booking-form [data-booking-time="09:00"]').isDisabled(), true);
  for (const time of ['09:30', '10:00', '10:30']) assert.equal(await phone.locator(`#booking-form [data-booking-time="${time}"]`).isDisabled(), true, `${time} must be occupied by treatment or gap`);
  assert.equal(await phone.locator('#booking-form [data-booking-time="11:00"]').isDisabled(), false);
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true, 'mobile booking should not overflow');
  await phone.locator('#booking-form [data-booking-time="11:00"]').scrollIntoViewIfNeeded();
  await capture(phone, 'visitor-gap-occupied', 'Reopen date after request', '09:00–10:45 occupancy blocks overlapping starts', '09:00, 09:30, 10:00 and 10:30 unavailable; 11:00 available', 'visitor-gap-390.png', '/?booking=open');

  phase = 'staff booking lifecycle';
  activePage = admin;
  await admin.locator('[data-admin-view=bookings]').first().click();
  const record = admin.locator('.admin-record').filter({ hasText: reference }).first();
  await record.waitFor();
  await record.locator('form[data-admin-form=booking] [name=status]').selectOption('CONFIRMED');
  await record.locator('form[data-admin-form=booking] button[type=submit]').click();
  const confirmed = admin.locator('.admin-record').filter({ hasText: reference }).first();
  await confirmed.locator('.admin-status').getByText('CONFIRMED').waitFor();
  await confirmed.locator('.admin-reschedule summary').click();
  await confirmed.locator('form[data-admin-form=booking-schedule] [name=time]').fill('11:00');
  await confirmed.locator('form[data-admin-form=booking-schedule] button[type=submit]').click();
  const moved = admin.locator('.admin-record').filter({ hasText: reference }).first();
  await moved.locator('.admin-status').getByText('REQUESTED').waitFor();
  assert.match(await moved.innerText(), /11:00/);
  await capture(admin, 'staff-rescheduled', 'Confirm then reschedule appointment', 'Status returns to Requested at 11:00', 'Reference and revised time visible', 'staff-rescheduled-1280.png', '/admin');
  await phone.reload({ waitUntil: 'domcontentloaded' });
  await openBooking(phone);
  await selectDayAndTime(phone, selectedDate, '09:00');
  assert.equal(await phone.locator('#booking-form [data-booking-time="09:00"]').isDisabled(), false, 'old slot must reopen');
  assert.equal(await phone.locator('#booking-form [data-booking-time="11:00"]').isDisabled(), true, 'new slot must occupy');
  await moved.locator('form[data-admin-form=booking] [name=status]').selectOption('CANCELLED');
  await moved.locator('form[data-admin-form=booking] button[type=submit]').click();
  await admin.locator('.admin-record').filter({ hasText: reference }).first().locator('.admin-status').getByText('CANCELLED').waitFor();
  await phone.reload({ waitUntil: 'domcontentloaded' });
  await openBooking(phone);
  await selectDayAndTime(phone, selectedDate, '11:00');
  assert.equal(await phone.locator('#booking-form [data-booking-time="11:00"]').isDisabled(), false, 'cancelled slot must reopen');
  await capture(phone, 'visitor-slot-reopened', 'Reopen date after staff cancellation', '11:00 becomes available again', 'Exact slot visible and available', 'visitor-reopened-390.png', '/?booking=open');
  assert.deepEqual(pageErrors, [], 'No browser page errors');
  await writeFile(resolve(evidenceDir, 'browser-log.json'), JSON.stringify(observations, null, 2));
  console.log(`Booking browser PASS: ${reference}, 45-minute session plus 60-minute gap, off/closed days, confirm/reschedule/cancel, 1280/390 captures`);
} catch (error) {
  const failure = { result: 'FAIL', phase, message: error.message, sourceRevision, buildSha256, timestamp: new Date().toISOString(), completed: observations };
  await writeFile(resolve(evidenceDir, 'browser-failure.json'), JSON.stringify(failure, null, 2));
  if (activePage && !activePage.isClosed()) await activePage.screenshot({ path: resolve(evidenceDir, 'browser-failure.png'), fullPage: false }).catch(() => {});
  throw error;
} finally {
  if (browser) await browser.close();
  child.kill();
  await new Promise(resolve => fakeGateway.close(resolve));
  if (db) await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
