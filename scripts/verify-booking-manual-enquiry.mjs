import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = process.env.CASA_TEST_ORIGIN || 'http://127.0.0.1:4173';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const date = new Date(`${today}T00:00:00Z`);
date.setUTCDate(date.getUTCDate() + 2);
const selectedDate = date.toISOString().slice(0, 10);

const browser = await chromium.launch({ headless: true });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    let saved = null;
    await page.route('**/api/booking/options', route => route.fulfill({ json: { data: {
      enabled: false, minDate: today, maxDate: selectedDate, closedDates: [], weeklyOffDays: [],
      services: [{ id: 1, name: 'Wet Cupping', durationMinutes: 45, bufferMinutes: 60 }], therapists: [],
    } } }));
    await page.route('**/api/enquiries', async route => {
      saved = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: { data: { reference: 'CHE-000321', savedMessage: saved.message, savedContact: { name: saved.name, email: saved.email, phone: saved.phone }, whatsappUrl: 'https://wa.me/27838738292?text=test' } } });
    });
    await page.goto(`${origin}/?booking=open`, { waitUntil: 'domcontentloaded' });
    await page.locator('#booking-form [name=treatment]').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length === 2);
    await page.locator('#booking-form [name=treatment]').selectOption('1');
    await page.locator(`#booking-form [data-booking-day="${selectedDate}"]`).click();
    await page.locator('#booking-form [data-booking-time]').first().click();
    await page.locator('#booking-form [name=name]').fill('Test Guest');
    await page.locator('#booking-form [name=phone]').fill('0712345678');
    await page.locator('#booking-form [name=email]').fill('booking-test@example.test');
    await page.locator('#booking-form [name=confirm]').check();
    await page.locator('#booking-form .form-submit').click();
    await page.locator('#booking-confirmation-title').waitFor({ state: 'visible' });
    assert.equal(saved?.category, 'bookings');
    assert.equal(saved?.consent, true);
    assert.equal(saved?.name, 'Test Guest');
    assert.match(saved?.message || '', /Wet Cupping.*Morning.*1 person/);
    assert.equal(await page.locator('[data-booking-confirmation=reference]').innerText(), 'CHE-000321');
    assert.match(await page.locator('.booking-confirmation-copy').innerText(), /No appointment slot is held/);
    assert.match(await page.locator('[data-booking-confirmation=when]').innerText(), /Morning/);
    assert.equal(page.context().pages().length, 1, 'WhatsApp must remain optional');
    await page.close();
  }
  const retryPage = await browser.newPage({ viewport: { width: 390, height: 850 } });
  let original = null;
  let attempts = 0;
  await retryPage.route('**/api/booking/options', route => route.fulfill({ json: { data: {
    enabled: false, minDate: today, maxDate: selectedDate, closedDates: [], weeklyOffDays: [],
    services: [{ id: 1, name: 'Wet Cupping', durationMinutes: 45, bufferMinutes: 60 }], therapists: [],
  } } }));
  await retryPage.route('**/api/enquiries', async route => {
    attempts += 1;
    const incoming = route.request().postDataJSON();
    if (!original) original = incoming;
    if (attempts === 1) return route.fulfill({ status: 503, json: { error: { message: 'The response was interrupted.' } } });
    assert.equal(incoming.requestId, original.requestId, 'retry must use the original idempotency key');
    await route.fulfill({ status: 201, json: { data: {
      reference: 'CHE-000322', savedMessage: original.message,
      savedContact: { name: original.name, email: original.email, phone: original.phone },
      whatsappUrl: 'https://wa.me/27838738292?text=original',
    } } });
  });
  await retryPage.goto(`${origin}/?booking=open`, { waitUntil: 'domcontentloaded' });
  await retryPage.locator('#booking-form [name=treatment]').waitFor({ state: 'visible' });
  await retryPage.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length === 2);
  await retryPage.locator('#booking-form [name=treatment]').selectOption('1');
  await retryPage.locator(`#booking-form [data-booking-day="${selectedDate}"]`).click();
  await retryPage.locator('#booking-form [data-booking-time]').first().click();
  await retryPage.locator('#booking-form [name=name]').fill('Original Guest');
  await retryPage.locator('#booking-form [name=phone]').fill('0712345678');
  await retryPage.locator('#booking-form [name=email]').fill('original@example.test');
  await retryPage.locator('#booking-form [name=confirm]').check();
  await retryPage.locator('#booking-form .form-submit').click();
  await retryPage.locator('#booking-form .form-status').getByText(/not confirmed as saved/).waitFor();
  await retryPage.locator('#booking-form [name=email]').fill('edited@example.test');
  await retryPage.locator('#booking-form .form-submit').click();
  await retryPage.locator('#booking-confirmation-title').waitFor({ state: 'visible' });
  assert.match(await retryPage.locator('.booking-confirmation-copy').innerText(), /latest contact edits were not saved/);
  assert.match(await retryPage.locator('.booking-confirmation-copy').innerText(), /original@example\.test/);
  assert.doesNotMatch(await retryPage.locator('.booking-confirmation-copy').innerText(), /edited@example\.test/);
  await retryPage.close();
  process.stdout.write('Manual booking enquiry persisted before optional WhatsApp; mobile and desktop confirmation distinguish enquiry from held slot.\n');
} finally {
  await browser.close();
}
