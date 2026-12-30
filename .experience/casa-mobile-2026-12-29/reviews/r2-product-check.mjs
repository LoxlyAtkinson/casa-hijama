import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6vZkAAAAASUVORK5CYII=';
for (const width of [320, 390]) {
  let product = { id: 2, name: 'Oil B', cat: 'oils', desc: 'Original description', price: 120, stockStatus: 'available', stockQuantity: 4, availableQuantity: 4, active: true, image, images: [{ url: image, alt: 'Oil bottle', main: true }], photoAlt: 'Oil bottle' };
  let attempts = 0;
  const page = await browser.newPage({ viewport: { width, height: 700 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/admin/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data = {};
    if (path.endsWith('/me')) data = { admin: { id: 1, displayName: 'Test staff', email: 'staff@example.com', role: 'STAFF' }, csrfToken: 'test' };
    else if (path.endsWith('/dashboard')) data = { pendingBookings: 0, pendingOrders: 0, newCheckins: 0, newEnquiries: 0, notificationIssues: 0, lowStock: 0 };
    else if (path.endsWith('/settings')) data = { settings: {} };
    else if (path.endsWith('/notifications')) data = { items: [] };
    else if (path.endsWith('/booking-capacity')) data = { liveReady: false };
    else if (path.endsWith('/products/2') && request.method() === 'PATCH') {
      attempts += 1;
      if (attempts === 1) return route.fulfill({ status: 422, json: { error: { message: 'Please review the price.' } } });
      product = { ...product, ...JSON.parse(request.postData()) };
      data = product;
    } else if (path.endsWith('/products')) data = { products: [{ id: 1, name: 'Oil A', cat: 'oils', price: 100, active: true }, product], categories: [{ slug: 'oils', label: 'Oils', active: true }] };
    else if (path.endsWith('/media')) data = { usage: {} };
    await route.fulfill({ json: { data } });
  });
  await page.goto('http://127.0.0.1:4184/admin');
  await page.locator('.admin-mobile-sections summary').click();
  await page.locator('.admin-mobile-sections [data-admin-view=products]').click();
  await page.locator('.admin-product-row').nth(1).click();
  await page.locator('.admin-edit-form input[name=name]').fill('Oil B revised');
  await page.locator('.admin-edit-form input[name=price]').fill('125');
  await page.locator('.admin-edit-form textarea[name=desc]').fill('Updated product description');
  await page.locator('.admin-edit-form button[type=submit]').click();
  await page.locator('.admin-product-save-feedback').waitFor({ state: 'visible' });
  console.log('failed-save', width, await page.evaluate(() => ({ name: document.querySelector('.admin-edit-form input[name=name]').value, price: document.querySelector('.admin-edit-form input[name=price]').value, description: document.querySelector('.admin-edit-form textarea[name=desc]').value, feedback: document.querySelector('.admin-product-save-feedback').textContent, focusedFeedback: document.activeElement?.classList.contains('admin-product-save-feedback'), retryEnabled: !document.querySelector('.admin-edit-form button[type=submit]').disabled, documentWidth: document.documentElement.scrollWidth })));
  await page.screenshot({ path: `./.experience/casa-mobile-2026-12-29/reviews/r2-product-failed-${width}.png` });
  await page.locator('.admin-edit-form button[type=submit]').click();
  await page.locator('.admin-product-saved').waitFor({ state: 'visible' });
  console.log('saved', width, await page.evaluate(() => ({ name: document.querySelector('.admin-edit-form input[name=name]').value, price: document.querySelector('.admin-edit-form input[name=price]').value, description: document.querySelector('.admin-edit-form textarea[name=desc]').value, selected: document.querySelector('.admin-product-row[aria-pressed=true] strong')?.textContent, localSaved: document.querySelector('.admin-product-saved')?.textContent, editorHeadingTop: Math.round(document.querySelector('.admin-detail-panel .admin-form-head h2').getBoundingClientRect().top), focus: document.activeElement?.textContent?.trim().slice(0, 50), documentWidth: document.documentElement.scrollWidth })));
  await page.screenshot({ path: `./.experience/casa-mobile-2026-12-29/reviews/r2-product-saved-${width}.png` });
  console.log('errors', width, errors, 'attempts', attempts);
  await page.close();
}
await browser.close();
