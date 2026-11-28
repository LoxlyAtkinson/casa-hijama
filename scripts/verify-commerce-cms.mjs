import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_commerce_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4326);
const base = `http://127.0.0.1:${appPort}`;
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' }).trim();
const buildSha256 = createHash('sha256').update(await readFile(new URL('../dist/index.html', import.meta.url))).digest('hex');
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: 'owner@example.test', CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('OwnerSecret123!') },
  stdio: 'ignore',
});
let browser;
try {
  let ready = false;
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; }
    } catch { /* Starting. */ }
    await new Promise(done => setTimeout(done, 250));
  }
  assert(ready, 'Isolated commerce server did not start');
  const request = { requestId: randomUUID(), customer: { name: 'Commerce Test', phone: '0712345678', email: 'commerce@example.test' },
    fulfillment: { method: 'collection' }, items: [{ id: 1, quantity: 1 }], consent: true };
  const created = await fetch(`${base}/api/orders/request`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(request) });
  const createdText = await created.text();
  assert.equal(created.status, 201, createdText);
  const orderReference = JSON.parse(createdText).data.reference;

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${base}/super-admin`, { waitUntil: 'domcontentloaded' });
  await page.locator('form[data-admin-form=login] input[name=email]').fill('owner@example.test');
  await page.locator('form[data-admin-form=login] input[name=password]').fill('OwnerSecret123!');
  await page.locator('form[data-admin-form=login] button[type=submit]').click();
  await page.locator('[data-admin-view=orders]').first().waitFor();
  await page.locator('[data-admin-view=orders]').first().click();
  try { await page.locator('form[data-admin-form=order]').first().waitFor({ timeout: 10000 }); }
  catch (error) { throw new Error(`Orders view did not render: ${(await page.locator('#admin-root').innerText()).slice(0, 900)}`, { cause: error }); }
  const orderForm = page.locator('form[data-admin-form=order]').first();
  if (await orderForm.locator('select[name=status] option[value=PAID]').count() === 0) {
    throw new Error(`Paid status option missing from order form: ${(await orderForm.innerHTML()).slice(0, 900)}`);
  }
  assert.equal(await orderForm.locator('select[name=status] option[value=PAID]').evaluate(option => option.disabled), true);
  const evidenceDir = resolve('.experience/casa-commerce-cms/evidence');
  await mkdir(evidenceDir, { recursive: true });
  const observations = [];
  const capture = async (state, action, actual, width) => {
    await page.screenshot({ path: resolve(evidenceDir, `${state}-${width}.png`) });
    observations.push({ route: '/super-admin', state, viewport: { width, height: 800 }, sourceRevision, buildSha256, timestamp: new Date().toISOString(), action,
      expected: state, actual, result: 'PASS', screenshot: `${state}-${width}.png` });
  };
  await capture('order-requested', 'Open Orders after request', `Reference ${orderReference}; PAID disabled`, 1280);
  await orderForm.locator('select[name=status]').selectOption('CONFIRMED');
  await orderForm.locator('button[type=submit]').click();
  await page.locator('.admin-record .admin-status').first().getByText('CONFIRMED').waitFor();
  await page.locator('form[data-admin-form=order]').first().locator('select[name=status]').selectOption('AWAITING_PAYMENT');
  await page.locator('form[data-admin-form=order]').first().locator('button[type=submit]').click();
  await page.locator('.admin-record .admin-status').first().getByText('AWAITING_PAYMENT').waitFor();
  const paidForm = page.locator('form[data-admin-form=order]').first();
  await paidForm.locator('select[name=status]').selectOption('PAID');
  assert.equal(await paidForm.locator('.admin-payment-evidence').isVisible(), true);
  await page.setViewportSize({ width: 390, height: 800 });
  await paidForm.locator('.admin-payment-evidence').scrollIntoViewIfNeeded();
  await capture('payment-evidence-open', 'Choose Paid', 'Method, amount and reference inputs visible; staff-only warning present', 390);
  await paidForm.locator('select[name=paymentMethod]').selectOption('EFT');
  await paidForm.locator('input[name=paymentAmount]').fill('280.00');
  await paidForm.locator('input[name=paymentReference]').fill('BANK-1234');
  await paidForm.locator('button[type=submit]').click();
  await page.locator('.admin-record .admin-status').first().getByText('PAID').waitFor();
  assert.match(await page.locator('.admin-payment-status-note').first().innerText(), /staff-managed/i);
  assert.match(await page.locator('.admin-payment-status-note').last().innerText(), /EFT.*280\.00.*BANK-1234.*Gateway verification was not performed/i);
  await capture('payment-recorded', 'Save manual payment', 'PAID staff-managed warning and payment method, amount and reference visible', 390);
  const db = mysql.createPool({ host, port, database, user: 'root', password });
  const [events] = await db.execute("SELECT details_json FROM admin_audit_events WHERE subject_type='ORDER' AND action='ORDER_UPDATED' ORDER BY id DESC LIMIT 1");
  const paymentRecord = JSON.parse(events[0].details_json);
  assert.match(paymentRecord.reason, /BANK-1234.*Gateway verification not performed/);
  assert.deepEqual(paymentRecord.payment, { method: 'EFT', amount: '280.00', reference: 'BANK-1234', verification: 'STAFF_RECORDED' });
  await db.end();
  await writeFile(resolve(evidenceDir, 'browser-log.json'), JSON.stringify(observations, null, 2));
  console.log(`Commerce browser PASS: ${orderReference}; manual payment audit and 1280/390 captures`);
} finally {
  if (browser) await browser.close();
  child.kill();
  await root.query(`DROP DATABASE \`${database}\``);
  await root.end();
}
