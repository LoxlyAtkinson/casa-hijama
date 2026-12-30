import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
for (const width of [320, 390, 1280]) {
  let booking = { id: 42, reference: 'TEST-42', name: 'Test client', phone: '0712345678', date, time: '09:00', status: 'REQUESTED', serviceId: 1, serviceName: 'Wet Hijama', therapistId: 1, therapistName: 'Female', durationMinutes: 75, bufferMinutes: 60, people: 1 };
  const page = await browser.newPage({ viewport: { width, height: 700 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/admin/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    let data = {};
    if (path.endsWith('/me')) data = { admin: { id: 1, displayName: 'Test staff', email: 'staff@example.com', role: 'STAFF' }, csrfToken: 'test' };
    else if (path.endsWith('/dashboard')) data = { pendingBookings: 1, pendingOrders: 0, newCheckins: 0, newEnquiries: 0, notificationIssues: 0, lowStock: 0 };
    else if (path.endsWith('/settings')) data = { settings: { booking_enabled: true } };
    else if (path.endsWith('/notifications')) data = { items: [] };
    else if (path.endsWith('/booking-capacity')) data = { liveReady: true };
    else if (path.endsWith('/services')) data = { services: [{ id: 1, name: 'Wet Hijama', active: true, durationMinutes: 75, bufferMinutes: 60 }] };
    else if (path.endsWith('/therapists')) data = { therapists: [{ id: 1, name: 'Female', active: true }] };
    else if (path.endsWith('/bookings/42/schedule') && request.method() === 'GET') data = { durationMinutes: 75, bufferMinutes: 60, slots: [{ time: '10:00', treatmentEnd: '11:15', available: true }] };
    else if (path.endsWith('/bookings/42/schedule') && request.method() === 'PATCH') { booking = { ...booking, ...JSON.parse(request.postData()), status: 'REQUESTED' }; data = { changed: true }; }
    else if (path.endsWith('/bookings/42') && request.method() === 'PATCH') { booking = { ...booking, ...JSON.parse(request.postData()) }; data = { booking }; }
    else if (path.endsWith('/bookings')) data = { bookings: url.searchParams.has('requested') ? (booking.status === 'REQUESTED' ? [booking] : []) : [booking], nextOffset: null };
    await route.fulfill({ json: { data } });
  });
  await page.goto('http://127.0.0.1:4196/admin');
  if (width < 800) {
    await page.locator('.admin-mobile-sections summary').click();
    await page.locator('.admin-mobile-sections [data-admin-view=bookings]').click();
  } else await page.locator('.admin-desktop-nav [data-admin-view=bookings]').click();
  await page.locator('.admin-calendar-panel').waitFor();
  console.log('open', width, await page.evaluate(() => ({ documentWidth: document.documentElement.scrollWidth, viewport: innerWidth, calendarTop: Math.round(document.querySelector('.admin-calendar-panel').getBoundingClientRect().top), requestedCount: document.querySelectorAll('.admin-requested-queue li').length })));
  await page.locator('.admin-requested-queue [data-calendar-day]').first().click();
  await page.locator('[data-calendar-booking]').first().click();
  console.log('detail', width, await page.evaluate(() => ({ detailsOpen: document.querySelector('#admin-booking-records').open, recordTop: Math.round(document.querySelector('#admin-booking-42').getBoundingClientRect().top), focus: document.activeElement?.textContent?.trim(), documentWidth: document.documentElement.scrollWidth })));
  await page.screenshot({ path: `.experience/casa-mobile-2026-12-29/reviews/judge-booking-detail-${width}-before.png` });
  await page.locator('#admin-booking-42 select[name=status]').selectOption('CONFIRMED');
  await page.locator('#admin-booking-42 form[data-admin-form=booking] button[type=submit]').click();
  await page.locator('#admin-booking-42 .admin-status--confirmed').waitFor({ state: 'visible' });
  console.log('confirm', width, await page.evaluate(() => ({ status: document.querySelector('#admin-booking-42 .admin-status')?.textContent, recordTop: Math.round(document.querySelector('#admin-booking-42').getBoundingClientRect().top), focus: document.activeElement?.textContent?.trim(), notice: document.querySelector('.admin-feedback')?.textContent, detailsOpen: document.querySelector('#admin-booking-records')?.open, documentWidth: document.documentElement.scrollWidth })));
  await page.screenshot({ path: `.experience/casa-mobile-2026-12-29/reviews/judge-booking-confirm-${width}-verified.png` });
  await page.locator('#admin-booking-42 .admin-reschedule summary').click();
  await page.locator('#admin-booking-42 .admin-schedule-slot').first().waitFor();
  console.log('reschedule-controls', width, await page.evaluate(() => ({ slotCount: document.querySelectorAll('#admin-booking-42 .admin-schedule-slot').length, formWidth: Math.round(document.querySelector('#admin-booking-42 .admin-schedule-form').getBoundingClientRect().width), documentWidth: document.documentElement.scrollWidth })));
  await page.locator('#admin-booking-42 .admin-schedule-slot').first().click();
  await page.locator('#admin-booking-42 .admin-schedule-form button[type=submit]').click();
  await page.locator('#admin-booking-42 .admin-status--requested').waitFor({ state: 'visible' });
  console.log('reschedule', width, await page.evaluate(() => ({ status: document.querySelector('#admin-booking-42 .admin-status')?.textContent, time: document.querySelector('#admin-booking-42 .admin-record-top p')?.textContent, detailsOpen: document.querySelector('#admin-booking-records')?.open, recordTop: Math.round(document.querySelector('#admin-booking-42').getBoundingClientRect().top), focus: document.activeElement?.textContent?.trim(), documentWidth: document.documentElement.scrollWidth })));
  await page.locator('#admin-booking-42 select[name=status]').selectOption('CANCELLED');
  await page.locator('#admin-booking-42 form[data-admin-form=booking] button[type=submit]').click();
  await page.locator('#admin-booking-42 .admin-status--cancelled').waitFor();
  console.log('cancel', width, await page.evaluate(() => ({ status: document.querySelector('#admin-booking-42 .admin-status')?.textContent, detailsOpen: document.querySelector('#admin-booking-records')?.open, recordTop: Math.round(document.querySelector('#admin-booking-42').getBoundingClientRect().top), focus: document.activeElement?.textContent?.trim(), documentWidth: document.documentElement.scrollWidth })));
  await page.close();
  console.log('errors', width, errors);
}
await browser.close();

