import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { passwordHash } from '../api-utils.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['localhost', '127.0.0.1'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for disposable local MySQL.');
const database = `casa_test_pay_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = 6700 + Math.floor(Math.random() * 300);
const fakePort = appPort + 400;
const base = `http://127.0.0.1:${appPort}`;
const fakeBase = `http://127.0.0.1:${fakePort}`;
const merchant = 'merchant_test_casa';
const key = 'sk_test_fake_checkout_key_only';
const accessSecret = 'local-only-access-secret-that-is-more-than-32-characters';
const webhookBytes = randomBytes(32);
const webhookSecret = `whsec_${webhookBytes.toString('base64')}`;
Object.assign(process.env, { CASA_YOCO_TEST_CHECKOUT_ENABLED: 'true', CASA_YOCO_TEST_SECRET_KEY: key,
  CASA_YOCO_TEST_WEBHOOK_SECRET: webhookSecret, CASA_CHECKOUT_ACCESS_SECRET: accessSecret,
  CASA_YOCO_TEST_MERCHANT_ID: merchant, CASA_PUBLIC_URL: base, CASA_YOCO_TEST_API_URL: fakeBase, NODE_ENV: 'test' });
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const db = mysql.createPool({ host, port, database, user: 'root', password, connectionLimit: 4 });
let checkoutCount = 0;
const checkouts = new Map();
const fake = createServer(async (request, response) => {
  if (request.url === '/api/checkouts' && request.method === 'POST') {
    assert.equal(request.headers.authorization, `Bearer ${key}`);
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    checkoutCount += 1;
    const id = `ch_test_${String(checkoutCount).padStart(6, '0')}`;
    const record = { id, status: 'created', amount: payload.amount, currency: payload.currency, processingMode: 'test',
      merchantId: merchant, redirectUrl: `${fakeBase}/checkout/${id}`, successUrl: payload.successUrl };
    checkouts.set(id, record);
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(record));
    return;
  }
  const checkoutPage = /^\/checkout\/(ch_[A-Za-z0-9_-]+)$/.exec(request.url || '');
  if (checkoutPage && checkouts.has(checkoutPage[1])) {
    const target = checkouts.get(checkoutPage[1]).successUrl;
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<main><h1>Fake Yoco test checkout</h1><a id="return-to-casa" href="${target}">Return to Casa Hijama</a></main>`);
    return;
  }
  const match = /^\/api\/checkouts\/(ch_[A-Za-z0-9_-]+)$/.exec(request.url || '');
  if (match && request.method === 'GET' && checkouts.has(match[1])) {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(checkouts.get(match[1])));
    return;
  }
  response.writeHead(404).end();
});
await new Promise(resolve => fake.listen(fakePort, '127.0.0.1', resolve));
const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('../..', import.meta.url),
  env: { ...process.env, NODE_ENV: 'test', PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: 'owner@example.test', CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('OwnerSecret123!'),
    CASA_YOCO_TEST_CHECKOUT_ENABLED: 'true', CASA_YOCO_TEST_SECRET_KEY: key, CASA_YOCO_TEST_WEBHOOK_SECRET: webhookSecret,
    CASA_CHECKOUT_ACCESS_SECRET: accessSecret, CASA_YOCO_TEST_MERCHANT_ID: merchant, CASA_PUBLIC_URL: base,
    CASA_YOCO_TEST_API_URL: fakeBase }, stdio: 'ignore' });
let cookie = '';
let csrf = '';
async function call(path, method = 'GET', payload, expected = 200, admin = false, extra = {}) {
  const headers = { Accept: 'application/json', ...extra };
  if (payload !== undefined) Object.assign(headers, { 'Content-Type': 'application/json', Origin: base });
  if (admin) Object.assign(headers, { Cookie: cookie, 'X-CSRF-Token': csrf });
  const response = await fetch(`${base}${path}`, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  return { response, result };
}
async function event(type, checkoutId, amount, { mode = 'test', currency = 'ZAR', timestamp = Math.floor(Date.now() / 1000), tamper = false, eventId = `evt_${randomUUID().replaceAll('-', '')}` } = {}) {
  const payload = { id: eventId, type, createdDate: new Date().toISOString(), payload: type === 'checkout.expired'
    ? { id: checkoutId, type: 'checkout', status: 'expired', amount, currency, mode, metadata: { checkoutId } }
    : { id: `p_${randomUUID().replaceAll('-', '')}`, type: 'payment', status: type === 'payment.succeeded' ? 'succeeded' : 'failed', amount, currency, mode, metadata: { checkoutId } } };
  const raw = JSON.stringify(payload);
  const webhookId = `msg_${randomUUID().replaceAll('-', '')}`;
  const digest = createHmac('sha256', webhookBytes).update(`${webhookId}.${timestamp}.${raw}`).digest('base64');
  const response = await fetch(`${base}/api/payments/yoco-test/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json',
    'webhook-id': webhookId, 'webhook-timestamp': String(timestamp), 'webhook-signature': `v1,${tamper ? 'A'.repeat(44) : digest}` }, body: raw });
  return { response, data: await response.json(), eventId, webhookId, raw, digest, timestamp };
}
const orderPayload = productId => ({ requestId: randomUUID(), customer: { name: 'Payment Test', phone: '0712345678', email: 'pay@example.test' },
  fulfillment: { method: 'collection' }, items: [{ id: productId, quantity: 1 }], consent: true });

try {
  let ready = false;
  for (let i = 0; i < 120; i += 1) {
    try { ready = (await call('/api/health')).result.data.database === 'ready'; if (ready) break; }
    catch { await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  assert(ready, 'Disposable checkout server did not start');
  await db.execute("UPDATE products SET stock_quantity=1,stock_status='available' WHERE id IN (1,2)");
  const orderInput = orderPayload(1);
  const first = (await call('/api/orders/request', 'POST', orderInput, 201)).result.data;
  assert.match(first.testCheckoutAccessToken, /^[A-Za-z0-9_-]{40,}$/);
  const replay = (await call('/api/orders/request', 'POST', orderInput, 201)).result.data;
  assert.equal(replay.testCheckoutAccessToken, first.testCheckoutAccessToken);
  await call(`/api/orders/${first.reference}/test-payment`, 'GET', undefined, 403, false, { 'X-Order-Access': 'guessed' });
  const login = await call('/api/admin/login', 'POST', { email: 'owner@example.test', password: 'OwnerSecret123!' });
  cookie = login.response.headers.get('set-cookie')?.split(';')[0] || '';
  csrf = login.result.data.csrfToken;
  const orderId = (await call('/api/admin/orders', 'GET', undefined, 200, true)).result.data.orders.find(row => row.reference === first.reference).id;
  await call(`/api/orders/${first.reference}/test-checkout`, 'POST', { accessToken: first.testCheckoutAccessToken }, 409);
  await call(`/api/admin/orders/${orderId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  await call(`/api/admin/orders/${orderId}`, 'PATCH', { status: 'AWAITING_PAYMENT' }, 200, true);
  const pending = (await call(`/api/orders/${first.reference}/test-payment`, 'GET', undefined, 200, false, { 'X-Order-Access': first.testCheckoutAccessToken })).result.data;
  assert.equal(pending.canStart, true);
  const evidenceDir = new URL('../../.experience/casa-checkout-test/evidence/', import.meta.url);
  await mkdir(evidenceDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const visual = [];
  const actions = {
    ready: ['Open private link after staff approval', 'Eligible priced collection order and checkout action'],
    'resume-ready': ['Open same order in another viewport after attempt creation', 'Same hosted checkout can be resumed'],
    hosted: ['Click checkout action', 'Browser reaches fake hosted test checkout'],
    'returned-pending': ['Click fake provider return link', 'Casa shows pending and does not claim payment'],
    'failed-retry': ['Receive signed payment.failed and reopen private link', 'Distinct failure with same-checkout retry and contact'],
    'contact-recovery': ['Keyboard focus Ask Casa Hijama and press Enter', 'Enquiry dialog opens'],
    'contact-action': ['Scroll mobile dialogue action into view', 'Submit control is reachable'],
    'contact-saved': ['Submit disposable contact form', 'Casa saves enquiry and offers WhatsApp handoff'],
    'paid-verified': ['Receive signed payment.succeeded and reopen private link', 'Paid verified and checkout action hidden'],
    'expiry-review': ['Receive signed checkout.expired', 'Payment remains pending and stock held'],
    'expired-recovery': ['Provider confirms expiry after grace', 'Checkout expired and customer directed to Casa'],
    'invalid-link': ['Open guessed private link', 'Access is denied without personal data'],
    'dark-reduced': ['Open private link with dark scheme and reduced motion', 'Dark theme and reduced motion are active'],
  };
  const capture = async (page, width, state, errors) => {
    const measured = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth > innerWidth + 2,
      heading: document.querySelector('.enquiry-dialog[open] .enquiry-result:not([hidden]) h2')?.textContent?.trim() || document.querySelector('.enquiry-dialog[open] .enquiry-intro h2')?.textContent?.trim() || document.querySelector('#payment-status h2')?.textContent?.trim() || document.querySelector('main h1')?.textContent?.trim() || '',
      checkoutActionVisible: Boolean(document.querySelector('#payment-start')?.getClientRects().length),
      contactDialogOpen: Boolean(document.querySelector('.enquiry-dialog')?.open),
      whatsappHandoffVisible: Boolean(document.querySelector('.enquiry-result:not([hidden]) .enquiry-whatsapp')?.getClientRects().length),
      dark: document.documentElement.dataset.theme === 'dark', reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      contrast: (() => {
        const rgb = value => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const luminance = color => rgb(color).map(channel => { const x = channel / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }).reduce((sum, channel, i) => sum + channel * [.2126, .7152, .0722][i], 0);
        const ratio = (a, b) => { const x = luminance(a); const y = luminance(b); return Number(((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(2)); };
        const page = document.querySelector('.payment-page'); const panel = document.querySelector('.payment-status');
        return page && panel ? { page: ratio(getComputedStyle(page).color, getComputedStyle(page).backgroundColor),
          panel: ratio(getComputedStyle(panel).color, getComputedStyle(panel).backgroundColor) } : null;
      })() }));
    const { overflow } = measured;
    assert.equal(overflow, false, `${width}px ${state} page must not overflow horizontally`);
    if (state === 'dark-reduced' || state === 'invalid-link') {
      assert(measured.contrast?.page >= 4.5 && measured.contrast?.panel >= 4.5, `${width}px dark payment text contrast must meet 4.5:1`);
    }
    const screenshotId = `${state}-${width}.png`;
    await page.screenshot({ path: fileURLToPath(new URL(screenshotId, evidenceDir)), fullPage: true });
    visual.push({ state, route: new URL(page.url()).pathname, capturedAt: new Date().toISOString(),
      viewport: { width: measured.width, height: measured.height }, action: actions[state]?.[0], expected: actions[state]?.[1],
      actual: { heading: measured.heading, checkoutActionVisible: measured.checkoutActionVisible, contactDialogOpen: measured.contactDialogOpen,
        whatsappHandoffVisible: measured.whatsappHandoffVisible, overflow, pageErrors: [...errors], dark: measured.dark, reducedMotion: measured.reducedMotion,
        contrast: measured.contrast }, screenshotId });
    assert.deepEqual(errors, []);
  };
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/order-payment?reference=${first.reference}&access=${first.testCheckoutAccessToken}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: width === 390 ? 'Ready for the next step.' : 'Payment awaiting verification.' }).waitFor();
      assert.equal(new URL(page.url()).searchParams.has('access'), false, 'Private access token must leave the address bar');
      assert.equal(await page.locator('#payment-start').isVisible(), true);
      await capture(page, width, width === 390 ? 'ready' : 'resume-ready', errors);
      await page.locator('#payment-start').click();
      await page.getByRole('heading', { name: 'Fake Yoco test checkout' }).waitFor();
      assert.match(page.url(), /\/checkout\/ch_test_/);
      await capture(page, width, 'hosted', errors);
      await page.locator('#return-to-casa').click();
      await page.getByRole('heading', { name: 'Payment awaiting verification.' }).waitFor();
      await page.getByText('The checkout page has returned.').waitFor();
      await capture(page, width, 'returned-pending', errors);
      assert.equal(new URL(page.url()).searchParams.has('result'), false);
      await context.close();
    }
  } finally { await browser.close(); }
  const started = (await call(`/api/orders/${first.reference}/test-checkout`, 'POST', { accessToken: first.testCheckoutAccessToken })).result.data;
  assert.equal(started.state, 'READY');
  assert.match(started.redirectUrl, /^http:\/\/127\.0\.0\.1:/);
  const repeated = (await call(`/api/orders/${first.reference}/test-checkout`, 'POST', { accessToken: first.testCheckoutAccessToken })).result.data;
  assert.equal(repeated.redirectUrl, started.redirectUrl);
  assert.equal(checkoutCount, 1);
  await call(`/api/admin/orders/${orderId}`, 'PATCH', { status: 'PAID', paymentEvidence: { method: 'EFT', amount: '280.00', reference: 'BANK-1234' } }, 409, true);
  await call(`/api/admin/orders/${orderId}`, 'PATCH', { status: 'CANCELLED' }, 409, true);
  const [[attempt]] = await db.execute('SELECT checkout_id,amount_cents FROM payment_attempts WHERE order_id=?', [orderId]);
  assert.equal(attempt.amount_cents, 28000);
  const badSignature = await event('payment.succeeded', attempt.checkout_id, 28000, { tamper: true });
  assert.equal(badSignature.response.status, 403);
  const oldTimestamp = await event('payment.succeeded', attempt.checkout_id, 28000, { timestamp: Math.floor(Date.now() / 1000) - 400 });
  assert.equal(oldTimestamp.response.status, 403);
  const wrongAmount = await event('payment.succeeded', attempt.checkout_id, 27900);
  assert.equal(wrongAmount.response.status, 200);
  assert.equal(wrongAmount.data.data.result, 'AMOUNT_OR_MODE_MISMATCH');
  const wrongMode = await event('payment.succeeded', attempt.checkout_id, 28000, { mode: 'live' });
  assert.equal(wrongMode.data.data.result, 'AMOUNT_OR_MODE_MISMATCH');
  assert.equal((await call(`/api/orders/${first.reference}/test-payment`, 'GET', undefined, 200, false, { 'X-Order-Access': first.testCheckoutAccessToken })).result.data.orderStatus, 'AWAITING_PAYMENT');
  const failedEvent = await event('payment.failed', attempt.checkout_id, 28000);
  assert.equal(failedEvent.data.data.result, 'PAYMENT_FAILED_RETRYABLE');
  const failureStatus = (await call(`/api/orders/${first.reference}/test-payment`, 'GET', undefined, 200, false, { 'X-Order-Access': first.testCheckoutAccessToken })).result.data;
  assert.equal(failureStatus.attempt.issue, 'PAYMENT_FAILED');
  assert.equal(failureStatus.canResume, true);
  const failureBrowser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const context = await failureBrowser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/order-payment?reference=${first.reference}&access=${first.testCheckoutAccessToken}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Test payment did not go through.' }).waitFor();
      await page.getByRole('button', { name: /Return to test checkout/ }).waitFor();
      await capture(page, width, 'failed-retry', errors);
      await page.getByRole('button', { name: 'Ask Casa Hijama' }).focus();
      await page.keyboard.press('Enter');
      await page.getByRole('dialog', { name: /Ask us/ }).waitFor();
      await capture(page, width, 'contact-recovery', errors);
      const submit = page.locator('.enquiry-submit');
      await submit.scrollIntoViewIfNeeded();
      const buttonBox = await submit.boundingBox();
      assert(buttonBox && buttonBox.y >= 0 && buttonBox.y + buttonBox.height <= 850, 'Contact action must be reachable within the mobile viewport');
      await capture(page, width, 'contact-action', errors);
      await page.locator('.enquiry-form input[name="name"]').fill('Disposable Checkout Test');
      await page.locator('.enquiry-form input[name="email"]').fill('checkout-test@example.test');
      await page.locator('.enquiry-form select[name="category"]').selectOption('products');
      await page.locator('.enquiry-form input[name="consent"]').check();
      await submit.click();
      await page.getByRole('heading', { name: 'Your enquiry is saved.' }).waitFor();
      assert.match(await page.locator('.enquiry-whatsapp').getAttribute('href'), /^https:\/\/wa\.me\//);
      await capture(page, width, 'contact-saved', errors);
      await context.close();
    }
  } finally { await failureBrowser.close(); }
  const recoveryBrowser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const context = await recoveryBrowser.newContext({ viewport: { width, height: 850 }, colorScheme: 'dark', reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/order-payment?reference=${first.reference}&access=guessed`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'We could not check this order.' }).waitFor();
      assert.equal(await page.getByText('Payment Test').count(), 0, 'Invalid link must not expose customer details');
      await capture(page, width, 'invalid-link', errors);
      await page.goto(`${base}/order-payment?reference=${first.reference}&access=${first.testCheckoutAccessToken}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Test payment did not go through.' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
      assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
      await capture(page, width, 'dark-reduced', errors);
      await context.close();
    }
  } finally { await recoveryBrowser.close(); }
  const paidEvent = await event('payment.succeeded', attempt.checkout_id, 28000);
  assert.equal(paidEvent.data.data.result, 'PAID_VERIFIED');
  const duplicateResponse = await fetch(`${base}/api/payments/yoco-test/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json',
    'webhook-id': paidEvent.webhookId, 'webhook-timestamp': String(paidEvent.timestamp), 'webhook-signature': `v1,${paidEvent.digest}` }, body: paidEvent.raw });
  assert.equal(duplicateResponse.status, 200);
  assert.equal((await duplicateResponse.json()).data.repeated, true);
  assert.equal((await call(`/api/orders/${first.reference}/test-payment`, 'GET', undefined, 200, false, { 'X-Order-Access': first.testCheckoutAccessToken })).result.data.orderStatus, 'PAID');
  const paidBrowser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const context = await paidBrowser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/order-payment?reference=${first.reference}&access=${first.testCheckoutAccessToken}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Test payment verified.' }).waitFor();
      assert.equal(await page.locator('#payment-start').isVisible(), false);
      await capture(page, width, 'paid-verified', errors);
      await context.close();
    }
  } finally { await paidBrowser.close(); }

  const expiryOrder = (await call('/api/orders/request', 'POST', orderPayload(2), 201)).result.data;
  const expiryId = (await call('/api/admin/orders', 'GET', undefined, 200, true)).result.data.orders.find(row => row.reference === expiryOrder.reference).id;
  await call(`/api/admin/orders/${expiryId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  await call(`/api/admin/orders/${expiryId}`, 'PATCH', { status: 'AWAITING_PAYMENT' }, 200, true);
  await call(`/api/orders/${expiryOrder.reference}/test-checkout`, 'POST', { accessToken: expiryOrder.testCheckoutAccessToken });
  const [[expiryAttempt]] = await db.execute('SELECT checkout_id,amount_cents FROM payment_attempts WHERE order_id=?', [expiryId]);
  const expiredNotice = await event('checkout.expired', expiryAttempt.checkout_id, expiryAttempt.amount_cents);
  assert.equal(expiredNotice.data.data.result, 'EXPIRY_REVIEW');
  const expiryBrowser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const context = await expiryBrowser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/order-payment?reference=${expiryOrder.reference}&access=${expiryOrder.testCheckoutAccessToken}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Payment awaiting verification.' }).waitFor();
      assert.equal(await page.locator('#payment-start').isVisible(), false);
      await capture(page, width, 'expiry-review', errors);
      await context.close();
    }
  } finally { await expiryBrowser.close(); }
  assert.equal((await call('/api/catalog')).result.data.products.find(row => row.id === 2).stockQuantity, 0, 'Expiry alone must not release stock while late payment is possible');
  await db.execute('UPDATE payment_attempts SET expired_notified_at=UTC_TIMESTAMP() - INTERVAL 25 HOUR WHERE order_id=?', [expiryId]);
  checkouts.get(expiryAttempt.checkout_id).status = 'expired';
  const { reconcileExpiredTestCheckouts } = await import('../payment-checkout.mjs');
  const result = await reconcileExpiredTestCheckouts(db);
  assert.equal(result.released, 1);
  assert.equal((await call('/api/catalog')).result.data.products.find(row => row.id === 2).stockQuantity, 1);
  const expiredBrowser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const context = await expiredBrowser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/order-payment?reference=${expiryOrder.reference}&access=${expiryOrder.testCheckoutAccessToken}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'This checkout expired.' }).waitFor();
      assert.equal(await page.locator('#payment-start').isVisible(), false);
      await capture(page, width, 'expired-recovery', errors);
      await context.close();
    }
  } finally { await expiredBrowser.close(); }
  const late = await event('payment.succeeded', expiryAttempt.checkout_id, expiryAttempt.amount_cents);
  assert.equal(late.data.data.result, 'LATE_OR_DUPLICATE_PAYMENT_REVIEW');
  assert.equal((await call(`/api/orders/${expiryOrder.reference}/test-payment`, 'GET', undefined, 200, false, { 'X-Order-Access': expiryOrder.testCheckoutAccessToken })).result.data.orderStatus, 'PAYMENT_REVIEW');
  const [exceptions] = await db.execute("SELECT result FROM payment_events WHERE result IN ('AMOUNT_OR_MODE_MISMATCH','LATE_OR_DUPLICATE_PAYMENT_REVIEW')");
  assert.equal(exceptions.length, 3);
  const sourceFiles = ['server/payment-checkout.mjs', 'server/payment-schema.mjs', 'server/api.mjs', 'server/public-api.mjs', 'server/admin-api.mjs', 'src/order-payment.js', 'src/order-payment.css', 'src/shop.js', 'src/main.js'];
  const sourceDigest = createHash('sha256');
  for (const file of sourceFiles) sourceDigest.update(file).update(await readFile(new URL(`../../${file}`, import.meta.url)));
  const bundleDigest = createHash('sha256');
  const dist = new URL('../../dist/', import.meta.url);
  bundleDigest.update(await readFile(new URL('index.html', dist)));
  for (const file of (await readdir(new URL('assets/', dist))).filter(name => /^index-.*\.(js|css)$/.test(name)).sort()) bundleDigest.update(file).update(await readFile(new URL(`assets/${file}`, dist)));
  const sourceSha256 = sourceDigest.digest('hex');
  const bundleSha256 = bundleDigest.digest('hex');
  await writeFile(new URL('browser-log.json', evidenceDir), JSON.stringify({ testResult: 'PASS', sourceSha256, bundleSha256,
    visual: visual.map(entry => ({ ...entry, sourceSha256, bundleSha256 })) }, null, 2));
  console.log('Casa test checkout: priced collection, access, idempotency, signed webhook, mismatch, paid proof, expiry grace and late-payment review passed.');
} finally {
  child.kill();
  await new Promise(resolve => fake.close(resolve));
  await db.end();
  await root.query(`DROP DATABASE \`${database}\``);
  await root.end();
}
