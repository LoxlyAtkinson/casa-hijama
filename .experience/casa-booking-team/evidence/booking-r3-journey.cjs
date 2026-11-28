const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const base = 'http://127.0.0.1:4180';
const observations = [];

function observe(state, width, height, action, expected, actual, screenshot) {
  observations.push({ route: '/#book', state, viewport: { width, height }, timestamp: new Date().toISOString(), action, expected, actual, result: 'PASS', screenshot, revision });
}
async function capture(page, state, width, height, actual) {
  await page.locator('.form-status').scrollIntoViewIfNeeded();
  const screenshot = `r3-journey-${state}-${width}.png`;
  await page.screenshot({ path: path.join(__dirname, screenshot) });
  observe(state, width, height, 'Submitted booking form and inspected feedback', 'A truthful saved or manual result is visible.', actual, screenshot);
}
async function openSlot() {
  const options = (await (await fetch(`${base}/api/booking/options`)).json()).data;
  for (let offset = 2; offset <= 30; offset += 1) {
    const day = new Date(`${options.minDate}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + offset);
    const date = day.toISOString().slice(0, 10);
    const query = new URLSearchParams({ date, serviceId: String(options.services[0].id), therapistId: String(options.therapists[0].id) });
    const data = (await (await fetch(`${base}/api/booking/availability?${query}`)).json()).data;
    const slot = data.slots.find(item => item.available);
    if (slot) return { date, time: slot.time, serviceId: options.services[0].id, therapistId: options.therapists[0].id };
  }
  throw new Error('No isolated test slot available in the next 30 days');
}
async function prepare(page, slot, label) {
  await page.goto(`${base}/#book`, { waitUntil: 'domcontentloaded' });
  await page.locator('.booking-day-choice').first().waitFor();
  await page.locator('select[name=treatment]').selectOption(String(slot.serviceId));
  await page.locator('select[name=therapist]').selectOption(String(slot.therapistId));
  for (let tries = 0; tries < 3 && !(await page.locator(`[data-booking-day="${slot.date}"]`).count()); tries += 1) await page.locator('.booking-date-next').click();
  await page.locator(`[data-booking-day="${slot.date}"]`).click();
  await page.locator(`.booking-time-choice[data-booking-time="${slot.time}"]`).waitFor();
  await page.locator(`.booking-time-choice[data-booking-time="${slot.time}"]`).click();
  await page.locator('[name=name]').fill(`Casa ${label} Browser Check`);
  await page.locator('[name=phone]').fill('0712345678');
  await page.locator('[name=email]').fill('booking-check@example.invalid');
  await page.locator('[name=confirm]').check();
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const slot = await openSlot();
  const firstContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const secondContext = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  for (const context of [firstContext, secondContext]) await context.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, route => route.abort());
  const first = await firstContext.newPage();
  const second = await secondContext.newPage();
  first.on('popup', popup => popup.close());
  second.on('popup', popup => popup.close());
  await prepare(first, slot, 'First');
  await prepare(second, slot, 'Competing');
  await first.locator('.form-submit').click();
  await first.locator('.form-status').filter({ hasText: /Request CHB-\d+ is saved/ }).waitFor({ timeout: 15000 });
  const saved = await first.locator('.form-status').innerText();
  const reference = saved.match(/CHB-\d+/)?.[0];
  if (!reference) throw new Error(`No saved reference: ${saved}`);
  await capture(first, 'saved', 1440, 900, saved);
  await second.locator('.form-submit').click();
  await second.locator('.form-status').filter({ hasText: /just been requested by someone else/ }).waitFor({ timeout: 15000 });
  const collision = await second.locator('.form-status').innerText();
  if (collision.includes('is saved')) throw new Error(`Second request unexpectedly saved: ${collision}`);
  await capture(second, 'collision', 390, 844, collision);

  const admin = await firstContext.newPage();
  await admin.goto(`${base}/admin`, { waitUntil: 'domcontentloaded' });
  await admin.locator('[data-admin-form=login] [name=email]').fill('test@casahijama.local');
  if (!process.env.CASA_TEST_ADMIN_PASSWORD) throw new Error('Set CASA_TEST_ADMIN_PASSWORD for the local test account.');
  await admin.locator('[data-admin-form=login] [name=password]').fill(process.env.CASA_TEST_ADMIN_PASSWORD);
  await admin.locator('[data-admin-form=login] button[type=submit]').click();
  await admin.getByRole('button', { name: 'Appointments', exact: true }).first().click();
  await admin.getByText(reference).first().waitFor({ timeout: 15000 });
  const adminRecord = await admin.getByText(reference).first().locator('xpath=ancestor::article').innerText();
  if (!adminRecord.includes('REQUESTED')) throw new Error(`Saved request not pending in admin: ${adminRecord}`);
  const adminScreenshot = 'r3-journey-admin-pending-1440.png';
  await admin.getByText(reference).first().scrollIntoViewIfNeeded();
  await admin.screenshot({ path: path.join(__dirname, adminScreenshot) });
  observe('admin-pending', 1440, 900, `Opened admin appointments after ${reference} was submitted`, 'The request is persisted with REQUESTED status.', adminRecord, adminScreenshot);

  const manual = await secondContext.newPage();
  let manualApiPosts = 0;
  manual.on('request', request => { if (request.url().endsWith('/api/booking/request') && request.method() === 'POST') manualApiPosts += 1; });
  await manual.route('**/api/booking/options', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'TEST_OFFLINE', message: 'Offline test' } }) }));
  manual.on('popup', popup => popup.close());
  await manual.goto(`${base}/#book`, { waitUntil: 'domcontentloaded' });
  await manual.locator('.booking-flow-note').filter({ hasText: /Live times are unavailable/ }).waitFor();
  await manual.locator('select[name=treatment]').selectOption({ index: 1 });
  await manual.locator('[name=date]').fill(slot.date);
  await manual.locator('select[name=people]').selectOption('2');
  await manual.locator('select[name=time]').selectOption({ index: 1 });
  await manual.locator('[name=name]').fill('Casa Manual Browser Check');
  await manual.locator('[name=phone]').fill('0712345678');
  await manual.locator('[name=confirm]').check();
  await manual.locator('.form-submit').click();
  await manual.locator('.form-status').filter({ hasText: /No slot has been reserved/ }).waitFor();
  const manualStatus = await manual.locator('.form-status').innerText();
  if (manualApiPosts !== 0) throw new Error(`Manual fallback posted ${manualApiPosts} online booking requests`);
  await capture(manual, 'manual-offline', 390, 844, `${manualStatus}; online booking POST count ${manualApiPosts}`);

  await browser.close();
  const record = { revision, slot, reference, observations };
  fs.writeFileSync(path.join(__dirname, 'r3-booking-journey-browser-log.json'), JSON.stringify(record, null, 2));
  console.log(JSON.stringify({ revision, slot, reference, states: observations.map(item => item.state) }, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
