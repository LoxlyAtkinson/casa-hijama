import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = process.env.CASA_TEST_ORIGIN || 'http://127.0.0.1:4173';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const plusDays = days => { const date = new Date(`${today}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
const testDate = plusDays(2);
const services = [
  { id: 1, name: 'Wet Cupping', durationMinutes: 45, bufferMinutes: 60 },
  { id: 2, name: 'Massage', durationMinutes: 60, bufferMinutes: 30 },
];

const browser = await chromium.launch({ headless: true });
try {
  for (const enabled of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/api/booking/options', route => route.fulfill({ json: { data: { enabled, minDate: today, maxDate: plusDays(60), closedDates: [], weeklyOffDays: [], services, therapists: [{ id: 1, name: 'Therapist' }] } } }));
    await page.route('**/api/booking/availability?**', route => route.fulfill({ json: { data: { date: testDate, slots: [{ time: '09:00', available: true }, { time: '10:00', available: true }] } } }));
    await page.goto(`${origin}/?booking=open`, { waitUntil: 'domcontentloaded' });
    await page.locator('#booking-dialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#booking-form [name=email]').getAttribute('required'), '');
    await page.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length === 3);
    assert.equal(await page.locator('#booking-form [name=date]').isDisabled(), true);
    assert.equal(await page.locator('#booking-form [data-booking-day]:not(:disabled)').count(), 0);
    assert.equal(await page.locator('#booking-form [data-booking-time]').count(), 0);
    await page.locator('#booking-form [name=treatment]').selectOption('1');
    assert.equal(await page.locator('#booking-form [name=date]').isEnabled(), true);
    await page.locator(`#booking-form [data-booking-day="${testDate}"]`).click();
    await page.waitForFunction((live) => document.querySelectorAll('#booking-form [data-booking-time]').length >= (live ? 2 : 3), enabled);
    if (enabled) assert.match(await page.locator('#booking-form .booking-time-grid').innerText(), /09:00–09:45/);
    else assert.match(await page.locator('#booking-form .booking-availability-status').innerText(), /enquiry|preferred/i);
    await page.locator('#booking-form [data-booking-time]').first().click();
    assert.notEqual(await page.locator('#booking-form [name=time]').inputValue(), '');
    await page.locator('#booking-form [name=treatment]').selectOption('2');
    assert.equal(await page.locator('#booking-form [name=date]').inputValue(), '');
    assert.equal(await page.locator('#booking-form [name=time]').inputValue(), '');
    assert.equal(await page.locator('#booking-form [data-booking-time]').count(), 0);
    if (enabled) {
      await page.locator('#booking-form [name=people]').selectOption('2');
      assert.equal(await page.locator('#booking-form [data-booking-time]').count(), 0);
      await page.locator(`#booking-form [data-booking-day="${testDate}"]`).click();
      await page.waitForFunction(() => document.querySelectorAll('#booking-form [data-booking-time]').length === 3);
      assert.match(await page.locator('#booking-form .booking-availability-status').innerText(), /group/i);
    }
    await page.close();
  }
  const noService = await browser.newPage();
  await noService.route('**/api/booking/options', route => route.fulfill({ json: { data: { enabled: false, minDate: today, maxDate: plusDays(60), services: [], therapists: [] } } }));
  await noService.goto(`${origin}/?booking=open`, { waitUntil: 'domcontentloaded' });
  await noService.waitForFunction(() => document.querySelector('#booking-form .booking-flow-note')?.textContent?.includes('unavailable'));
  assert.equal(await noService.locator('#booking-form [name=date]').isDisabled(), true);
  assert.equal(await noService.locator('#booking-form [data-booking-time]').count(), 0);
  await noService.close();
  const closed = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await closed.route('**/api/booking/options', route => route.fulfill({ json: { data: { enabled: true, minDate: today, maxDate: plusDays(60), closedDates: [testDate], weeklyOffDays: [], services, therapists: [{ id: 1, name: 'Therapist' }] } } }));
  await closed.goto(`${origin}/?booking=open`, { waitUntil: 'domcontentloaded' });
  await closed.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length === 3);
  await closed.locator('#booking-form [name=treatment]').selectOption('1');
  const closedDay = closed.locator(`#booking-form [data-booking-day="${testDate}"]`);
  assert.equal(await closedDay.getAttribute('aria-disabled'), 'true');
  await closedDay.focus();
  await closed.keyboard.press('Enter');
  assert.match(await closed.locator('#booking-form .booking-availability-status').innerText(), /studio closed/i);
  assert.equal(await closed.locator('#booking-form [name=date]').inputValue(), '');
  await closed.close();
  const slowOptions = await browser.newPage();
  await slowOptions.route('**/api/booking/options', async route => {
    await new Promise(resolve => setTimeout(resolve, 500));
    await route.fulfill({ json: { data: { enabled: false, minDate: today, maxDate: plusDays(60), services, therapists: [] } } });
  });
  await slowOptions.goto(`${origin}/?booking=open`, { waitUntil: 'domcontentloaded' });
  assert.equal(await slowOptions.locator('#booking-form [name=treatment]').isDisabled(), true);
  assert.equal(await slowOptions.locator('#booking-form [name=date]').isDisabled(), true);
  await slowOptions.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length === 3);
  assert.equal(await slowOptions.locator('#booking-form [name=treatment]').isEnabled(), true);
  await slowOptions.locator('#booking-form [name=treatment]').selectOption('1');
  assert.equal(await slowOptions.locator('#booking-form [name=date]').isEnabled(), true);
  await slowOptions.close();
  process.stdout.write('Booking selection, selected-day times, stale-slot clearing, closed-day reason and slow-options gate verified.\n');
} finally {
  await browser.close();
}
