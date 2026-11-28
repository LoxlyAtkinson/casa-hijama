import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../api-utils.mjs';
import { statements } from '../migrations/001-init.mjs';
import { readOnlyStockBaseline, stockBaseline } from '../../scripts/report-order-stock-baseline.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const database = `casa_stock_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = 5500 + Math.floor(Math.random() * 1000);
const base = `http://127.0.0.1:${appPort}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const db = mysql.createPool({ host, port, database, user: 'root', password, connectionLimit: 3 });
for (const sql of statements.slice(0, 4)) {
  await db.query(sql.includes('CREATE TABLE IF NOT EXISTS order_items')
    ? sql.replace(',\n    INDEX idx_order_items_product_order (product_id, order_id)', '') : sql);
}
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: 'owner@example.test', CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('OwnerSecret123!') },
  stdio: 'ignore',
});
let browser;

let cookie = '';
let csrf = '';
async function call(path, method = 'GET', body, expected = 200, admin = false) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) Object.assign(headers, { 'Content-Type': 'application/json', Origin: base });
  if (admin) Object.assign(headers, { Cookie: cookie, 'X-CSRF-Token': csrf });
  const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  return { response, result };
}

try {
  let ready = false;
  for (let i = 0; i < 120; i += 1) {
    try { ready = (await call('/api/health')).result.data.database === 'ready'; if (ready) break; }
    catch { await new Promise(done => setTimeout(done, 250)); }
  }
  assert(ready, 'Isolated stock server did not start');
  const [indexes] = await db.execute(`SELECT INDEX_NAME FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_items' AND INDEX_NAME = 'idx_order_items_product_order'`);
  assert.equal(indexes.length, 2, 'Existing databases must gain the composite stock index');
  await db.execute('UPDATE products SET stock_quantity = 1, stock_status = ? WHERE id = 1', ['available']);
  const request = () => ({ requestId: randomUUID(), customer: { name: 'Stock Guest', phone: '0712345678', email: 'stock@example.test' },
    fulfillment: { method: 'collection' }, items: [{ id: 1, quantity: 1 }], consent: true });
  const first = (await call('/api/orders/request', 'POST', request(), 201)).result.data.reference;
  const second = (await call('/api/orders/request', 'POST', request(), 201)).result.data.reference;
  const login = await call('/api/admin/login', 'POST', { email: 'owner@example.test', password: 'OwnerSecret123!' });
  cookie = login.response.headers.get('set-cookie')?.split(';')[0] || '';
  csrf = login.result.data.csrfToken;
  const orders = (await call('/api/admin/orders', 'GET', undefined, 200, true)).result.data.orders;
  const firstId = orders.find(row => row.reference === first).id;
  const secondId = orders.find(row => row.reference === second).id;
  const confirm = id => fetch(`${base}/api/admin/orders/${id}`, { method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ status: 'CONFIRMED' }) });
  const contentionStarted = Date.now();
  const attempts = await Promise.all([confirm(firstId), confirm(secondId)]);
  const contentionMs = Date.now() - contentionStarted;
  assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409], 'Exactly one concurrent order may hold the last unit');
  assert(contentionMs < 10000, `Concurrent stock decision took ${contentionMs} ms`);
  const heldId = attempts[0].status === 200 ? firstId : secondId;
  const waitingId = heldId === firstId ? secondId : firstId;
  assert.equal((await call('/api/catalog')).result.data.products.find(product => product.id === 1).stockQuantity, 0);
  const adminProduct = (await call('/api/admin/products', 'GET', undefined, 200, true)).result.data.products.find(product => product.id === 1);
  assert.deepEqual([adminProduct.stockQuantity, adminProduct.reservedQuantity, adminProduct.availableQuantity], [1, 1, 0]);
  const heldBaseline = (await stockBaseline(db)).find(product => product.productId === 1);
  assert.deepEqual([heldBaseline.onHand, heldBaseline.held, heldBaseline.available], [1, 1, 0]);
  const baselineConnection = await db.getConnection();
  try {
    const readOnly = (await readOnlyStockBaseline(baselineConnection)).find(product => product.productId === 1);
    assert.deepEqual([readOnly.onHand, readOnly.held, readOnly.available], [1, 1, 0]);
  } finally { baselineConnection.release(); }
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${base}/super-admin`, { waitUntil: 'domcontentloaded' });
  await page.locator('form[data-admin-form=login] input[name=email]').fill('owner@example.test');
  await page.locator('form[data-admin-form=login] input[name=password]').fill('OwnerSecret123!');
  await page.locator('form[data-admin-form=login] button[type=submit]').click();
  await page.locator('[data-admin-view=products]').first().click();
  const note = page.locator('.admin-stock-note');
  await note.waitFor();
  assert.match(await note.innerText(), /1 held for confirmed orders.*0 available to new customers/);
  const evidenceDir = resolve('.experience/casa-commerce-cms/evidence');
  await mkdir(evidenceDir, { recursive: true });
  const buildSha256 = createHash('sha256').update(await readFile(resolve('dist/index.html'))).digest('hex');
  const sourceHash = createHash('sha256');
  for (const file of ['src/admin.js', 'src/admin.css', 'server/order-stock.mjs', 'server/public-api.mjs', 'server/admin-api.mjs', 'server/operations.mjs', 'server/db.mjs', 'server/migrations/001-init.mjs']) {
    sourceHash.update(file).update(await readFile(resolve(file)));
  }
  const sourceSha256 = sourceHash.digest('hex');
  const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const captures = [];
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await note.scrollIntoViewIfNeeded();
    const filename = `order-stock-held-${width}.png`;
    await page.screenshot({ path: resolve(evidenceDir, filename) });
    captures.push({ route: '/super-admin', state: 'product-stock-held', viewport: { width, height: 800 }, sourceRevision, sourceSha256, buildSha256,
      timestamp: new Date().toISOString(), action: 'Confirm one of two orders for the last unit, then open Products', actual: await note.innerText(), result: 'PASS', screenshot: filename });
  }
  await call('/api/admin/products/1', 'PATCH', { stockStatus: 'unavailable' }, 200, true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-admin-view=products]').first().click();
  await page.locator('.admin-stock-note').waitFor();
  assert.match(await page.locator('.admin-stock-note').innerText(), /Marked unavailable in the shop/);
  await page.locator('.admin-stock-note').scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(evidenceDir, 'order-stock-unavailable-390.png') });
  captures.push({ route: '/super-admin', state: 'product-stock-unavailable', viewport: { width: 390, height: 800 }, sourceRevision, sourceSha256, buildSha256,
    timestamp: new Date().toISOString(), action: 'Mark a held product unavailable and reopen Products', actual: await page.locator('.admin-stock-note').innerText(), result: 'PASS', screenshot: 'order-stock-unavailable-390.png' });
  await call('/api/admin/products/1', 'PATCH', { stockStatus: 'available' }, 200, true);
  await writeFile(resolve(evidenceDir, 'order-stock-browser-log.json'), JSON.stringify(captures, null, 2));
  await call('/api/orders/quote', 'POST', { items: [{ id: 1, quantity: 1 }] }, 409);
  await call('/api/admin/products/1', 'PATCH', { stockQuantity: 0 }, 409, true);
  await call(`/api/admin/orders/${heldId}`, 'PATCH', { status: 'CANCELLED' }, 200, true);
  assert.equal((await call('/api/catalog')).result.data.products.find(product => product.id === 1).stockQuantity, 1);
  await db.execute("UPDATE products SET stock_quantity = 1, stock_status = 'available' WHERE id = 2");
  const multiRequest = request();
  multiRequest.items.push({ id: 2, quantity: 1 });
  const multiRef = (await call('/api/orders/request', 'POST', multiRequest, 201)).result.data.reference;
  const multiId = (await call('/api/admin/orders', 'GET', undefined, 200, true)).result.data.orders.find(row => row.reference === multiRef).id;
  await db.execute('UPDATE products SET stock_quantity = 0 WHERE id = 2');
  await call(`/api/admin/orders/${multiId}`, 'PATCH', { status: 'CONFIRMED' }, 409, true);
  assert.equal((await call('/api/catalog')).result.data.products.find(product => product.id === 1).stockQuantity, 1, 'A failed multi-item hold must not consume another item');
  await call(`/api/admin/orders/${waitingId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  await call(`/api/admin/orders/${waitingId}`, 'PATCH', { status: 'AWAITING_PAYMENT' }, 200, true);
  await call(`/api/admin/orders/${waitingId}`, 'PATCH', { status: 'PAID', paymentEvidence: { method: 'EFT', amount: '280.00', reference: 'BANK-1234' } }, 200, true);
  await call(`/api/admin/orders/${waitingId}`, 'PATCH', { status: 'FULFILLED' }, 200, true);
  await call(`/api/admin/orders/${waitingId}`, 'PATCH', { status: 'FULFILLED' }, 200, true);
  const [[product]] = await db.execute('SELECT stock_quantity FROM products WHERE id = 1');
  assert.equal(product.stock_quantity, 0, 'Fulfilment must deduct physical stock exactly once');
  const finalBaseline = (await stockBaseline(db)).find(item => item.productId === 1);
  assert.deepEqual([finalBaseline.onHand, finalBaseline.held, finalBaseline.available, finalBaseline.historicalFulfilled], [0, 0, 0, 1]);
  assert.equal((await call('/api/catalog')).result.data.products.find(item => item.id === 1).stockQuantity, 0);
  const [audit] = await db.execute("SELECT details_json FROM admin_audit_events WHERE subject_type='ORDER' AND action='ORDER_UPDATED'");
  assert.deepEqual(audit.map(row => JSON.parse(row.details_json).stockChange).filter(Boolean).sort(), ['DEDUCTED', 'HELD', 'HELD', 'RELEASED']);
  console.log(`Order stock integration: holds, concurrent confirmation (${contentionMs} ms), release, fulfilment and idempotent deduction passed in isolated MySQL.`);
} finally {
  if (browser) await browser.close();
  child.kill();
  await db.end();
  await root.query(`DROP DATABASE \`${database}\``);
  await root.end();
}
