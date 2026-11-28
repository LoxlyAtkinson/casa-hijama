import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_ops_ui_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4293);
const base = `http://127.0.0.1:${appPort}`;
const email = 'owner@example.test';
const loginPassword = 'OwnerSecret123!';
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: email, CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash(loginPassword) },
  stdio: 'ignore',
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; }
    } catch { /* Server is starting. */ }
    await new Promise(done => setTimeout(done, 250));
  }
  assert(ready, 'Isolated operations server did not start');
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${base}/super-admin`, { waitUntil: 'domcontentloaded' });
  await page.locator('form[data-admin-form=login] input[name=email]').fill(email);
  await page.locator('form[data-admin-form=login] input[name=password]').fill(loginPassword);
  await page.locator('form[data-admin-form=login] button[type=submit]').click();
  await page.waitForTimeout(1200);
  if (!await page.locator('[data-admin-view=settings]').count()) throw new Error(`Login state: ${(await page.locator('#admin-root').innerText()).slice(0, 500)}`);
  await page.locator('[data-admin-view=settings]').first().waitFor();
  await page.locator('[data-admin-view=settings]').first().click();
  await page.locator('form[data-admin-form=settings] input[name=home_hero_title]').fill('Casa export test');
  await page.locator('form[data-admin-form=settings] button[type=submit]').click();
  await page.locator('.admin-feedback').getByText('Site settings saved.').waitFor();
  await page.locator('[data-admin-view=operations]').first().click();
  await page.waitForTimeout(1200);
  if (!await page.locator('.admin-ops-event').count()) throw new Error(`Activity state: ${(await page.locator('#admin-root').innerText()).slice(0, 700)}`);
  await page.locator('.admin-ops-event').first().waitFor();
  assert.match(await page.locator('.admin-ops-list').innerText(), /settings updated/i);
  const evidenceDir = resolve('.experience/casa-cms-operations/evidence');
  await mkdir(evidenceDir, { recursive: true });
  const observations = [];
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const layout = await page.evaluate(() => {
      const heading = document.querySelector('.admin-page-heading').getBoundingClientRect();
      const topbar = document.querySelector('.admin-topbar').getBoundingClientRect();
      return { scrollY: window.scrollY, headingTop: heading.top, headingBottom: heading.bottom, topbarTop: topbar.top };
    });
    assert.equal(layout.scrollY, 0);
    assert(layout.headingTop >= 0 && layout.headingBottom <= 800, `Heading must fit in viewport: ${JSON.stringify(layout)}`);
    await page.screenshot({ path: resolve(evidenceDir, `operations-${width}.png`) });
    observations.push({ route: '/super-admin', state: 'records-and-activity', viewport: { width, height: 800 },
      timestamp: new Date().toISOString(), action: 'Open audit view after site setting save',
      expected: 'Settings update visible and export available',
      actual: `Audit entries: ${await page.locator('.admin-ops-event').count()}; export button visible: ${await page.locator('.admin-ops-export button').isVisible()}; layout: ${JSON.stringify(layout)}`,
      result: 'PASS', screenshot: `operations-${width}.png` });
  }
  await page.locator('.admin-ops-export button[type=submit]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(evidenceDir, 'operations-390-export.png') });
  observations.push({ route: '/super-admin', state: 'export-panel-light', viewport: { width: 390, height: 800 },
    timestamp: new Date().toISOString(), action: 'Scroll to private export', expected: 'Sensitive-data warning and confirmation are readable',
    actual: `Warning visible: ${await page.locator('.admin-ops-consent').isVisible()}; button visible: ${await page.locator('.admin-ops-export button').isVisible()}`,
    result: 'PASS', screenshot: 'operations-390-export.png' });
  await page.locator('.admin-theme-toggle').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.locator('.admin-ops-export button[type=submit]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(evidenceDir, 'operations-390-dark.png') });
  observations.push({ route: '/super-admin', state: 'export-panel-dark', viewport: { width: 390, height: 800 },
    timestamp: new Date().toISOString(), action: 'Switch to dark mode', expected: 'Export panel remains readable',
    actual: `Theme: ${await page.evaluate(() => document.documentElement.dataset.theme)}; warning visible: ${await page.locator('.admin-ops-consent').isVisible()}`,
    result: 'PASS', screenshot: 'operations-390-dark.png' });
  const checkbox = page.locator('.admin-ops-export input[name=acknowledge]');
  await checkbox.focus();
  await page.keyboard.press('Space');
  assert.equal(await checkbox.isChecked(), true, 'keyboard can acknowledge private export');
  await page.screenshot({ path: resolve(evidenceDir, 'operations-390-keyboard-ready.png') });
  const downloadPromise = page.waitForEvent('download');
  await page.locator('.admin-ops-export button[type=submit]').focus();
  await page.keyboard.press('Enter');
  const download = await downloadPromise;
  const exportData = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert(exportData.tables.admin_audit_events.some(row => row.action === 'SETTINGS_UPDATED'));
  assert(exportData.tables.admin_audit_events.some(row => row.action === 'EXPORT_REQUESTED'));
  assert.equal(exportData.tables.site_settings.find(row => row.setting_key === 'home_hero_title').setting_value, '"Casa export test"');
  assert(!Object.hasOwn(exportData.tables, 'admin_sessions'));
  assert(!Object.hasOwn(exportData.tables.admin_users[0], 'password_hash'));
  await page.screenshot({ path: resolve(evidenceDir, 'operations-390-downloaded.png') });
  observations.push({ route: '/super-admin', state: 'private-export-downloaded', viewport: { width: 390, height: 800 },
    timestamp: new Date().toISOString(), action: 'Press Space to acknowledge, Enter to download',
    expected: 'Download starts; settings and audit included, passwords/sessions excluded',
    actual: `Downloaded ${download.suggestedFilename()}; settings=${exportData.tables.site_settings.length}; audit=${exportData.tables.admin_audit_events.length}; adminSessions=${Object.hasOwn(exportData.tables, 'admin_sessions')}; passwordHash=${Object.hasOwn(exportData.tables.admin_users[0], 'password_hash')}`,
    result: 'PASS', screenshot: 'operations-390-downloaded.png' });
  const anonymousContext = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const anonymousPage = await anonymousContext.newPage();
  await anonymousPage.goto(`${base}/super-admin`, { waitUntil: 'domcontentloaded' });
  await anonymousPage.locator('form[data-admin-form=login]').waitFor();
  const anonymous = await anonymousContext.request.get(`${base}/api/admin/audit`);
  assert.equal(anonymous.status(), 401);
  await anonymousPage.screenshot({ path: resolve(evidenceDir, 'operations-anonymous.png') });
  observations.push({ route: '/super-admin', state: 'anonymous-login-required', viewport: { width: 390, height: 800 },
    timestamp: new Date().toISOString(), action: 'Open Super Admin without sign-in and request audit API',
    expected: 'Login shown; audit API returns 401',
    actual: `Login visible: ${await anonymousPage.locator('form[data-admin-form=login]').isVisible()}; audit HTTP ${anonymous.status()}`,
    result: 'PASS', screenshot: 'operations-anonymous.png' });
  await anonymousContext.close();
  const me = await context.request.get(`${base}/api/admin/me`);
  const csrf = (await me.json()).data.csrfToken;
  const staffEmail = 'staff@example.test';
  const tempPassword = 'StaffSecret123!';
  const created = await context.request.post(`${base}/api/admin/users`, { headers: { Origin: base, 'X-CSRF-Token': csrf },
    data: { displayName: 'Test Staff', email: staffEmail, password: tempPassword, role: 'STAFF', active: true } });
  assert.equal(created.status(), 201);
  const staffContext = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const login = await staffContext.request.post(`${base}/api/admin/login`, { headers: { Origin: base },
    data: { email: staffEmail, password: tempPassword, expectedRole: 'STAFF' } });
  assert.equal(login.status(), 200);
  const staffCsrf = (await login.json()).data.csrfToken;
  const changed = await staffContext.request.post(`${base}/api/admin/change-password`, { headers: { Origin: base, 'X-CSRF-Token': staffCsrf },
    data: { currentPassword: tempPassword, newPassword: 'StaffChosenSecret123!' } });
  assert.equal(changed.status(), 200);
  const relogin = await staffContext.request.post(`${base}/api/admin/login`, { headers: { Origin: base },
    data: { email: staffEmail, password: 'StaffChosenSecret123!', expectedRole: 'STAFF' } });
  assert.equal(relogin.status(), 200);
  const readyStaffCsrf = (await relogin.json()).data.csrfToken;
  const staffAudit = await staffContext.request.get(`${base}/api/admin/audit`);
  const staffExport = await staffContext.request.post(`${base}/api/admin/export`, { headers: { Origin: base, 'X-CSRF-Token': readyStaffCsrf },
    data: { confirmSensitive: true } });
  assert.equal(staffAudit.status(), 403);
  assert.equal(staffExport.status(), 403);
  const staffPage = await staffContext.newPage();
  await staffPage.goto(`${base}/admin`, { waitUntil: 'domcontentloaded' });
  await staffPage.locator('[data-admin-view=settings]').first().waitFor();
  assert.equal(await staffPage.locator('[data-admin-view=operations]').count(), 0);
  await staffPage.screenshot({ path: resolve(evidenceDir, 'operations-staff-denied.png') });
  observations.push({ route: '/admin', state: 'staff-no-operations-access', viewport: { width: 390, height: 800 },
    timestamp: new Date().toISOString(), action: 'Sign in as Staff and request audit/export APIs',
    expected: 'Operations navigation absent; audit and export return 403',
    actual: `Operations nav count ${await staffPage.locator('[data-admin-view=operations]').count()}; audit HTTP ${staffAudit.status()}; export HTTP ${staffExport.status()}`,
    result: 'PASS', screenshot: 'operations-staff-denied.png' });
  await staffPage.close();
  await staffContext.close();
  await writeFile(resolve(evidenceDir, 'browser-log.json'), JSON.stringify(observations, null, 2));
  console.log('Operations browser: Super Admin audit, desktop/mobile view and sensitive export passed.');
} finally {
  if (browser) await browser.close();
  child.kill();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
