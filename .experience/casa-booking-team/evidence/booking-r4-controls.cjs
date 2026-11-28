const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const sources = Object.fromEntries(['src/booking.js', 'src/booking.css', 'src/main.js'].map(file => [file, createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));
const base = 'http://127.0.0.1:4180/#book';
const observations = [];
const pageErrors = [];

function check(condition, message) { if (!condition) throw new Error(message); }
async function screenshot(page, state, width, actual) {
  await page.locator(state.startsWith('keyboard') ? '.booking-time-grid' : '.form-status').scrollIntoViewIfNeeded();
  const name = `r4-booking-${state}-${width}.png`;
  await page.screenshot({ path: path.join(__dirname, name) });
  observations.push({ revision, state, viewport: page.viewportSize(), timestamp: new Date().toISOString(), actual, result: 'PASS', screenshot: name });
}
async function capturePanel(page, state, width, selector, actual) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  const name = `r4-booking-${state}-${width}.png`;
  await page.screenshot({ path: path.join(__dirname, name) });
  observations.push({ revision, state, viewport: page.viewportSize(), timestamp: new Date().toISOString(), actual, result: 'PASS', screenshot: name });
}
async function context(browser, width, dark = false) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, route => route.abort());
  return ctx;
}
async function pageFor(ctx) {
  const page = await ctx.newPage();
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('popup', popup => popup.close());
  return page;
}
async function dateChoice(page) {
  const date = page.locator('.booking-day-choice:not(:disabled)').first();
  await date.waitFor();
  return { locator: date, value: await date.getAttribute('data-booking-day') };
}
async function fillManual(page, date, label) {
  await page.locator('[name=date]').fill(date);
  await page.locator('select[name=time]').selectOption({ index: 1 });
  await page.locator('[name=name]').fill(`Casa ${label} Browser Check`);
  await page.locator('[name=phone]').fill('0712345678');
  await page.locator('[name=confirm]').check();
}
async function submitManual(page, state, width) {
  let posts = 0;
  page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/api/booking/request')) posts++; });
  await page.locator('.form-submit').click();
  await page.locator('.form-status').filter({ hasText: 'No slot has been reserved' }).waitFor({ timeout: 8000 });
  const status = await page.locator('.form-status').innerText();
  check(posts === 0, `${state}: unexpectedly saved a booking`);
  await screenshot(page, state, width, `${status}; online POST count ${posts}`);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  for (const width of [1440, 390]) {
    const ctx = await context(browser, width, width === 390);
    const page = await pageFor(ctx);
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.locator('.booking-day-choice').first().waitFor();
    await page.locator('select[name=treatment]').selectOption({ index: 1 });
    await page.locator('.booking-date-next').focus();
    check(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')) === 'Next month', 'Month navigation cannot receive focus');
    await page.keyboard.press('Enter');
    await page.getByText('December 2026', { exact: true }).waitFor();
    const traversed = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const active = await page.evaluate(() => ({ cls: document.activeElement?.className, label: document.activeElement?.getAttribute('aria-label') }));
      traversed.push(active);
      if (String(active.cls).includes('booking-day-choice')) break;
    }
    check(traversed.some(item => String(item.cls).includes('booking-day-choice')), `Date not reachable by Tab: ${JSON.stringify(traversed)}`);
    const selectedDay = await page.evaluate(() => document.activeElement?.getAttribute('data-booking-day'));
    await page.keyboard.press('Space');
    check(await page.locator(`[data-booking-day="${selectedDay}"]`).getAttribute('aria-pressed') === 'true', 'Space did not activate date');
    await page.locator('.booking-time-choice').first().waitFor();
    let timeTabs = 0;
    for (; timeTabs < 45; timeTabs++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.classList.contains('booking-time-choice'))) break;
    }
    check(timeTabs < 45, 'Time controls not reachable by Tab');
    const selectedTime = await page.evaluate(() => document.activeElement?.getAttribute('data-booking-time'));
    await page.keyboard.press('Enter');
    check(await page.locator(`.booking-time-choice[data-booking-time="${selectedTime}"]`).getAttribute('aria-pressed') === 'true', 'Enter did not activate time');
    const focus = await page.evaluate(() => ({ text: document.activeElement?.textContent?.trim(), outline: getComputedStyle(document.activeElement).outlineStyle, visible: document.activeElement?.matches(':focus-visible') }));
    check(focus.visible && focus.outline !== 'none', `Selected time has no visible keyboard focus: ${JSON.stringify(focus)}`);
    const summary = await page.locator('.booking-selection').innerText();
    check(summary.includes('pending request'), 'Keyboard selection did not update pending summary');
    await screenshot(page, 'keyboard-selected', width, { selectedDay, selectedTime, traversed, timeTabs, focus, summary });
    await ctx.close();
  }

  const groupCtx = await context(browser, 390, true);
  const group = await pageFor(groupCtx);
  await group.goto(base, { waitUntil: 'domcontentloaded' });
  await group.locator('.booking-day-choice').first().waitFor();
  await group.locator('select[name=treatment]').selectOption({ index: 1 });
  const groupDay = await dateChoice(group);
  await groupDay.locator.click();
  await group.locator('select[name=people]').selectOption('2');
  await group.locator('.booking-flow-note').filter({ hasText: 'No slot is held' }).waitFor();
  await capturePanel(group, 'group-choice', 390, '.booking-flow-note', { people: await group.locator('select[name=people]').inputValue(), flowNote: await group.locator('.booking-flow-note').innerText(), availability: await group.locator('.booking-availability-status').innerText() });
  await fillManual(group, groupDay.value, 'Group');
  await submitManual(group, 'group-manual', 390);
  await groupCtx.close();

  const disabledCtx = await context(browser, 1440);
  await disabledCtx.route('**/api/booking/options', async route => {
    const result = await route.fetch(); const data = await result.json(); data.data.enabled = false;
    await route.fulfill({ response: result, json: data });
  });
  const disabled = await pageFor(disabledCtx);
  await disabled.goto(base, { waitUntil: 'domcontentloaded' });
  await disabled.locator('.booking-flow-note').waitFor();
  check(await disabled.locator('.booking-availability').isHidden(), 'Disabled calendar incorrectly displayed');
  await capturePanel(disabled, 'calendar-disabled-choice', 1440, '.booking-flow-note', { calendarHidden: true, flowNote: await disabled.locator('.booking-flow-note').innerText(), manualTimeOptions: await disabled.locator('select[name=time] option').allTextContents() });
  await disabled.locator('select[name=treatment]').selectOption({ index: 1 });
  await fillManual(disabled, '2026-12-02', 'Disabled');
  await submitManual(disabled, 'calendar-disabled', 1440);
  await disabledCtx.close();

  const noSlotsCtx = await context(browser, 390, true);
  await noSlotsCtx.route('**/api/booking/availability?**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { slots: [] } }) }));
  const noSlots = await pageFor(noSlotsCtx);
  await noSlots.goto(base, { waitUntil: 'domcontentloaded' });
  await noSlots.locator('.booking-day-choice').first().waitFor();
  await noSlots.locator('select[name=treatment]').selectOption({ index: 1 });
  const noSlotsDay = await dateChoice(noSlots);
  await noSlotsDay.locator.click();
  await noSlots.locator('.booking-availability-status').filter({ hasText: 'No online times are available' }).waitFor();
  check(await noSlots.locator('.booking-time-choice').count() === 3, 'No-slots fallback did not show three manual windows');
  await capturePanel(noSlots, 'no-slots-choice', 390, '.booking-availability-status', { availability: await noSlots.locator('.booking-availability-status').innerText(), manualTimes: await noSlots.locator('.booking-time-choice').allTextContents() });
  await fillManual(noSlots, noSlotsDay.value, 'No Slots');
  await submitManual(noSlots, 'no-slots-manual', 390);
  await noSlotsCtx.close();

  check(pageErrors.length === 0, `Browser errors: ${pageErrors.join('; ')}`);
  await browser.close();
  const record = { revision, sources, environment: 'local isolated test app and MySQL; WhatsApp navigations blocked', observations, pageErrors };
  fs.writeFileSync(path.join(__dirname, 'r4-booking-controls-browser-log.json'), JSON.stringify(record, null, 2));
  console.log(JSON.stringify({ revision, observations: observations.map(x => x.state), pageErrors }, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
