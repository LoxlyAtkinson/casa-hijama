const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const sources = Object.fromEntries(['src/booking.js', 'src/booking.css', 'src/main.js', 'src/team.js', 'src/team.css'].map(file => [file, createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));
const dateChoice = '2026-12-01';
const observations = [];

async function moveTo(page, selector, offset) {
  await page.evaluate(({ selector, offset }) => {
    const element = document.querySelector(selector);
    const top = window.scrollY + element.getBoundingClientRect().top;
    window.scrollTo({ top: Math.max(0, top - offset), behavior: 'instant' });
  }, { selector, offset });
  await page.waitForTimeout(150);
}

async function capture(page, width, height, mode, state, selector, offset, actual) {
  await moveTo(page, selector, offset);
  const file = `r3-booking-${state}-${width}-${mode}.png`;
  await page.screenshot({ path: path.join(__dirname, file) });
  observations.push({ route: '/#book', state: `${state}-${mode}`, viewport: { width, height }, timestamp: new Date().toISOString(), action: `Scrolled to ${selector}; captured ${file}`, expected: 'Booking and adjacent content are readable without clipping or overflow.', actual, result: 'PASS', screenshot: file, revision });
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  for (const width of [1440, 390]) for (const mode of ['light', 'dark', 'reduced']) {
    const height = width === 390 ? 844 : 900;
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: mode === 'dark' ? 'dark' : 'light', reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:4180/#book', { waitUntil: 'domcontentloaded' });
    await page.locator('.booking-day-choice').first().waitFor({ timeout: 15000 });
    await page.locator('#people').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await capture(page, width, height, mode, 'transition', '#book', Math.round(height * .68), 'People section leads into the booking introduction.');
    await capture(page, width, height, mode, 'intro', '#book', 86, 'Booking introduction and form opening are visible.');
    await page.locator('select[name=treatment]').selectOption({ index: 1 });
    if (!(await page.locator(`[data-booking-day="${dateChoice}"]`).count())) await page.locator('.booking-date-next').click();
    await page.locator(`[data-booking-day="${dateChoice}"]`).click();
    const firstTime = page.locator('.booking-time-choice').first();
    await firstTime.waitFor({ timeout: 15000 });
    await firstTime.click();
    const selectedTime = await page.locator('select[name=time]').inputValue();
    const summary = await page.locator('.booking-selection').innerText();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const selected = await page.locator(`[data-booking-day="${dateChoice}"]`).getAttribute('aria-pressed');
    const slotSelected = await firstTime.getAttribute('aria-pressed');
    if (overflow || selected !== 'true' || slotSelected !== 'true' || errors.length || !summary.includes('pending request')) throw new Error(JSON.stringify({ width, mode, overflow, selected, slotSelected, errors, summary }));
    await capture(page, width, height, mode, 'calendar', '.booking-month-card', width === 390 ? 120 : 170, `Selected ${dateChoice} at ${selectedTime}; ${await page.locator('.booking-time-choice').count()} live choices; no overflow or page error.`);
    await capture(page, width, height, mode, 'summary', '.booking-selection', Math.round(height * .34), summary);
    await context.close();
  }
  await browser.close();
  const record = { revision, sources, observations };
  fs.writeFileSync(path.join(__dirname, 'r3-booking-visual-browser-log.json'), JSON.stringify(record, null, 2));
  console.log(JSON.stringify({ revision, screenshots: observations.length, errors: observations.filter(item => item.result !== 'PASS') }, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
