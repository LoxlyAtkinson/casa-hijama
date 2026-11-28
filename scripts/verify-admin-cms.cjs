const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const root = path.resolve(__dirname, '..');
  const out = path.join(root, '.experience', 'casa-commerce-cms', 'evidence');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const observations = [];
  const errors = [];
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: width === 390 ? 'dark' : 'light' });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(`${width}: ${error.message}`));
    await page.goto('http://127.0.0.1:4180/admin', { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(out, `admin-login-${width}.png`), fullPage: true });
    observations.push({ width, state: 'login', heading: await page.locator('h1').first().innerText(), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
    await page.locator('[name=email]').fill('test@casahijama.local');
    await page.locator('[name=password]').fill('TestPass123!');
    await page.locator('[data-admin-form=login] button[type=submit]').click();
    await page.getByRole('button', { name: /Products/i }).first().waitFor({ timeout: 12000 });
    await page.screenshot({ path: path.join(out, `admin-dashboard-${width}.png`), fullPage: true });
    observations.push({ width, state: 'dashboard', body: (await page.locator('main').innerText()).slice(0, 220), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
    await page.getByRole('button', { name: /Products/i }).first().click();
    await page.getByRole('heading', { name: 'Your collection.' }).waitFor({ timeout: 12000 });
    await page.locator('.admin-product-thumb img').first().evaluate(image => image.decode().catch(() => {}));
    await page.screenshot({ path: path.join(out, `admin-products-${width}.png`), fullPage: true });
    observations.push({ width, state: 'products', body: (await page.locator('main').innerText()).slice(0, 220), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
    for (const [label, heading, slug] of [
      ['Orders', 'Every request,', 'orders'],
      ['Appointments', 'Upcoming care.', 'bookings'],
      ['Availability', 'Availability.', 'availability'],
      ['Site settings', 'Site settings.', 'settings'],
    ]) {
      await page.getByRole('button', { name: label, exact: true }).first().click();
      await page.getByRole('heading', { name: heading, exact: false }).waitFor({ timeout: 12000 });
      await page.screenshot({ path: path.join(out, `admin-${slug}-${width}.png`), fullPage: true });
      observations.push({ width, state: slug, overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
      if (slug === 'bookings') {
        const closed = page.locator('.admin-record').filter({ has: page.locator('.admin-status--rejected, .admin-status--cancelled') });
        const count = await closed.count();
        for (let index = 0; index < count; index += 1) {
          if (await closed.nth(index).locator('[data-admin-form=booking]').count()) throw new Error('Closed booking exposes status controls');
        }
        observations.push({ width, state: 'closed-booking-controls', count, ok: true });
      }
    }
    if (width === 390) {
      await page.getByRole('button', { name: 'Sign out' }).click();
      await page.locator('[data-admin-form=login]').waitFor({ timeout: 12000 });
      observations.push({ width, state: 'signed-out', ok: true });
    }
    await context.close();
  }
  await browser.close();
  console.log(JSON.stringify({ observations, errors }, null, 2));
  if (errors.length || observations.some(item => item.overflow)) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
