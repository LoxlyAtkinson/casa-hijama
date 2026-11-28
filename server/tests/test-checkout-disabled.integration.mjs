import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['localhost', '127.0.0.1'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for disposable local MySQL.');
const database = `casa_test_disabled_${randomUUID().replaceAll('-', '').slice(0, 10)}`;
const appPort = 7300 + Math.floor(Math.random() * 250);
const base = `http://127.0.0.1:${appPort}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const db = mysql.createPool({ host, port, database, user: 'root', password, connectionLimit: 4 });
const env = { ...process.env, NODE_ENV: 'test', PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password };
for (const name of ['CASA_YOCO_TEST_CHECKOUT_ENABLED', 'CASA_YOCO_TEST_SECRET_KEY', 'CASA_YOCO_TEST_WEBHOOK_SECRET', 'CASA_CHECKOUT_ACCESS_SECRET', 'CASA_YOCO_TEST_MERCHANT_ID', 'CASA_YOCO_TEST_API_URL']) delete env[name];
const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('../..', import.meta.url), env, stdio: ['ignore', 'pipe', 'pipe'] });
let childError = '';
child.stderr.on('data', chunk => { childError = (childError + String(chunk)).slice(-1200); });
const evidenceDir = new URL('../../.experience/casa-checkout-test/evidence/disabled/', import.meta.url);
await mkdir(evidenceDir, { recursive: true });
const visual = [];
async function capture(page, state, action, expected, actual) {
  const measured = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth > innerWidth + 2 }));
  assert.equal(measured.overflow, false, `${state} horizontal overflow`);
  const screenshotId = `${state}-${measured.width}.png`;
  await page.screenshot({ path: fileURLToPath(new URL(screenshotId, evidenceDir)), fullPage: false });
  visual.push({ state, route: new URL(page.url()).pathname, capturedAt: new Date().toISOString(), viewport: { width: measured.width, height: measured.height },
    action, expected, actual: { ...actual, overflow: measured.overflow }, screenshotId });
}

try {
  let ready = false;
  for (let i = 0; i < 300; i++) {
    try { const response = await fetch(`${base}/api/health`); ready = (await response.json()).data.database === 'ready'; if (ready) break; }
    catch { await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  assert(ready, `Disposable disabled-config app did not start. Exit ${child.exitCode ?? 'running'}. ${childError.replaceAll(password, '[redacted]')}`);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
      await context.route('https://wa.me/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>WhatsApp test handoff intercepted</h1>' }));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/products`, { waitUntil: 'networkidle' });
      await page.locator('.shop-card-add[data-shop-add="1"]').first().waitFor();
      await capture(page, 'shop-entry', 'Open Products with test payment environment absent', 'Collection and enquiry bag available', { productCards: await page.locator('.product-card').count(), pageErrors: [...errors] });
      await page.locator('.shop-card-add[data-shop-add="1"]').first().click();
      await page.locator('.shop-bag-trigger').click();
      await page.locator('.shop-bag-dialog[open] .shop-order-form').waitFor();
      await page.waitForFunction(() => !document.querySelector('.shop-order-submit')?.disabled);
      await capture(page, 'shop-bag', 'Add priced product and open enquiry bag', 'Order request form and current quote available', { formVisible: await page.locator('.shop-order-form').isVisible(), pageErrors: [...errors] });
      await page.locator('.shop-order-form input[name="name"]').fill('Disabled Checkout Test');
      await page.locator('.shop-order-form input[name="phone"]').fill('0712345678');
      await page.locator('.shop-order-form input[name="email"]').fill('disabled@example.test');
      await page.locator('.shop-order-form input[name="consent"]').check();
      const responseWait = page.waitForResponse(response => response.url().endsWith('/api/orders/request') && response.request().method() === 'POST');
      await page.locator('.shop-order-submit').click();
      const orderResponse = await responseWait;
      assert.equal(orderResponse.status(), 201);
      const payload = (await orderResponse.json()).data;
      assert.match(payload.reference, /^CHO-\d+$/);
      assert.equal(Object.hasOwn(payload, 'testCheckoutAccessToken'), false, 'Disabled feature must not return access token');
      await page.locator('.shop-order-complete').waitFor();
      assert.equal(await page.locator('.shop-payment-link').count(), 0, 'Saved request must not show test-payment link');
      const whatsapp = page.locator('.shop-whatsapp');
      const href = await whatsapp.getAttribute('href');
      assert.match(href, /^https:\/\/wa\.me\//);
      assert(href.includes(encodeURIComponent(payload.reference)), 'WhatsApp handoff should include order reference');
      await capture(page, 'shop-saved', 'Submit order request', 'Saved reference and WhatsApp action; no test-payment link', { reference: payload.reference, paymentLinkCount: 0, whatsappVisible: await whatsapp.isVisible(), pageErrors: [...errors] });
      const popupWait = page.waitForEvent('popup');
      await whatsapp.click();
      const popup = await popupWait;
      await popup.waitForLoadState();
      await popup.getByRole('heading', { name: 'WhatsApp test handoff intercepted' }).waitFor();
      await capture(popup, 'shop-whatsapp-handoff', 'Click Continue on WhatsApp', 'Visitor-initiated WhatsApp target opens; no message sent', { destinationHost: new URL(popup.url()).host, referenceInPrefill: popup.url().includes(encodeURIComponent(payload.reference)), pageErrors: [...errors] });
      const [[saved]] = await db.execute('SELECT reference FROM orders WHERE reference=?', [payload.reference]);
      assert.equal(saved?.reference, payload.reference, 'Order must be durable in disposable database');
      await context.close();
    }
  } finally { await browser.close(); }
  const [[attempts]] = await db.execute('SELECT COUNT(*) AS n FROM payment_attempts');
  assert.equal(attempts.n, 0, 'Disabled shop must not create hosted checkout attempts');
  const sourceDigest = createHash('sha256');
  for (const file of ['server/payment-checkout.mjs', 'server/payment-schema.mjs', 'server/api.mjs', 'server/public-api.mjs', 'server/admin-api.mjs', 'src/order-payment.js', 'src/order-payment.css', 'src/shop.js', 'src/main.js']) sourceDigest.update(file).update(await readFile(new URL(`../../${file}`, import.meta.url)));
  const bundleDigest = createHash('sha256');
  const dist = new URL('../../dist/', import.meta.url);
  bundleDigest.update(await readFile(new URL('index.html', dist)));
  for (const file of (await readdir(new URL('assets/', dist))).filter(name => /^index-.*\.(js|css)$/.test(name)).sort()) bundleDigest.update(file).update(await readFile(new URL(`assets/${file}`, dist)));
  const sourceSha256 = sourceDigest.digest('hex');
  const bundleSha256 = bundleDigest.digest('hex');
  await writeFile(new URL('browser-log.json', evidenceDir), JSON.stringify({ testResult: 'PASS', featureFlag: 'absent', sourceSha256, bundleSha256,
    visual: visual.map(entry => ({ ...entry, sourceSha256, bundleSha256 })) }, null, 2));
  console.log('Casa disabled test checkout: Shop entry, bag, durable request, no payment link, WhatsApp handoff at 390/1280 passed.');
} finally {
  child.kill();
  await db.end();
  await root.query(`DROP DATABASE \`${database}\``);
  await root.end();
}
