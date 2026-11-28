import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash, verifyPassword } from '../server/api-utils.mjs';

const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
const password = process.env.TEST_DB_PASSWORD;
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for disposable loopback MySQL.');
const database = `casa_roles_ui_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4495);
const base = `http://127.0.0.1:${appPort}`;
const cwd = fileURLToPath(new URL('..', import.meta.url));
const evidenceDir = resolve(cwd, '.experience/casa-cms-roles-journey/evidence');
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
const sourceSha256 = createHash('sha256').update(await readFile(resolve(cwd, 'src/admin.js'))).digest('hex');
const buildSha256 = createHash('sha256').update(await readFile(resolve(cwd, 'dist/index.html'))).digest('hex');
const ownerEmail = 'owner-roles@example.test';
const ownerPass = 'OwnerRolesTest123!';
const staffEmail = 'staff-roles@example.test';
const temporaryPass = 'StaffTemporary123!';
const chosenPass = 'StaffChosenSecret123!';
const resetPass = 'StaffResetSecret123!';
const finalPass = 'StaffFinalSecret123!';
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const child = spawn(process.execPath, ['server.mjs'], { cwd, env: { ...process.env,
  PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password,
  CMS_BOOTSTRAP_EMAIL: ownerEmail, CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash(ownerPass), CASA_EMAIL_ENABLED: 'false',
}, stdio: 'ignore' });
let browser;
let db;
let page;
let phase = 'startup';
const observations = [];
const errors = [];
await mkdir(evidenceDir, { recursive: true });
const capture = async (target, state, action, expected, actual, file, route) => {
  const viewport = target.viewportSize();
  await target.screenshot({ path: resolve(evidenceDir, file), fullPage: viewport.width <= 390 });
  observations.push({ route, state, viewport, sourceRevision, sourceSha256, buildSha256,
    timestamp: new Date().toISOString(), action, expected, actual, result: 'PASS', screenshot: file });
};
const noOverflow = async target => assert(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow at phone width');
const session = async id => {
  const [[row]] = await db.execute('SELECT csrf_token FROM admin_sessions WHERE admin_id=? ORDER BY created_at DESC LIMIT 1', [id]);
  assert(row?.csrf_token, 'Expected an active admin session');
  return row.csrf_token;
};
const signedIn = async (target, email, pass, portal) => {
  await target.goto(`${base}${portal}`, { waitUntil: 'domcontentloaded' });
  await target.locator('[data-admin-form=login] [name=email]').fill(email);
  await target.locator('[data-admin-form=login] [name=password]').fill(pass);
  await target.locator('[data-admin-form=login] button[type=submit]').click();
};
const waitReady = async () => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try { const response = await fetch(`${base}/api/health`); if (response.ok && (await response.json()).data.database === 'ready') return; } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Isolated CMS server did not become ready.');
};
try {
  await waitReady();
  db = await mysql.createConnection({ host, port, user: 'root', password, database });
  const [[bootstrapped]] = await db.execute('SELECT email,password_hash,role,active,must_change_password FROM admin_users WHERE email=?', [ownerEmail]);
  assert(bootstrapped, 'Expected isolated Super Admin bootstrap row');
  assert.equal(bootstrapped.role, 'SUPER_ADMIN');
  assert.equal(Number(bootstrapped.active), 1);
  assert.equal(Number(bootstrapped.must_change_password), 0);
  assert(verifyPassword(ownerPass, bootstrapped.password_hash), 'Bootstrap password hash did not match synthetic password');
  browser = await chromium.launch({ headless: true });
  const owner = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
  owner.setDefaultTimeout(90000);
  let releaseDashboard;
  let dashboardFinished;
  const heldDashboard = new Promise(resolve => { releaseDashboard = resolve; });
  const dashboardSettled = new Promise(resolve => { dashboardFinished = resolve; });
  await owner.route('**/api/admin/dashboard', async route => {
    const response = await route.fetch();
    await heldDashboard;
    await route.fulfill({ response });
    dashboardFinished();
  });
  page = owner;
  owner.on('pageerror', error => errors.push(`owner: ${error.message}`));
  phase = 'owner login and empty accounts';
  await signedIn(owner, ownerEmail, ownerPass, '/super-admin');
  await owner.locator('[data-admin-view=accounts]').waitFor();
  await owner.locator('[data-admin-view=accounts]').click();
  let accountsReady = false;
  for (let attempt = 0; attempt < 4 && !accountsReady; attempt += 1) {
    try { await owner.getByRole('heading', { name: 'People with access.' }).waitFor({ timeout: 15000 }); accountsReady = true; }
    catch {
      const retry = owner.locator('[data-admin-action=retry]');
      if (await retry.isVisible()) {
        await capture(owner, 'accounts-load-error', 'Open Team accounts during a temporary service error', 'Visible recovery action', 'Try again action shown', 'accounts-retry-1280.png', '/super-admin');
        await retry.click();
      }
    }
  }
  assert(accountsReady, 'Team accounts did not load after bounded recovery attempts');
  await owner.getByText('No staff accounts yet.').waitFor();
  releaseDashboard();
  await dashboardSettled;
  await owner.waitForTimeout(250);
  assert(await owner.getByRole('heading', { name: 'People with access.' }).isVisible(), 'Earlier dashboard load replaced Team accounts');
  assert(await owner.locator('[data-admin-form=create-staff]').isVisible());
  await owner.unroute('**/api/admin/dashboard');
  await capture(owner, 'accounts-empty-after-delayed-dashboard', 'Open Team accounts before the initial dashboard request settles', 'Latest navigation remains visible after older request resolves', 'Empty Team accounts and create form stay visible', 'accounts-empty-1280.png', '/super-admin');
  phase = 'create staff';
  const create = owner.locator('[data-admin-form=create-staff]');
  await create.locator('[name=displayName]').fill('Client Tester');
  await create.locator('[name=email]').fill(staffEmail);
  await create.locator('[name=password]').fill(temporaryPass);
  await create.locator('button[type=submit]').click();
  await owner.getByText('Staff account created.', { exact: false }).waitFor();
  await owner.locator('[data-admin-form=staff-account]').waitFor();
  const [[staff]] = await db.execute('SELECT id,must_change_password FROM admin_users WHERE email=?', [staffEmail]);
  assert.equal(Number(staff.must_change_password), 1);
  await capture(owner, 'staff-created', 'Create staff sign-in', 'Active account and saved feedback', 'Active account and saved feedback visible', 'accounts-created-1280.png', '/super-admin');
  phase = 'phone account view';
  await owner.setViewportSize({ width: 390, height: 844 });
  await noOverflow(owner);
  await capture(owner, 'accounts-mobile', 'Review account list at 390 CSS px', 'Account form and list remain readable', 'No horizontal overflow; account card visible', 'accounts-created-390.png', '/super-admin');
  phase = 'staff first login';
  const staffPage = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  staffPage.setDefaultTimeout(90000);
  page = staffPage;
  staffPage.on('pageerror', error => errors.push(`staff: ${error.message}`));
  await signedIn(staffPage, staffEmail, temporaryPass, '/admin');
  await staffPage.locator('.admin-required-card').waitFor();
  assert.equal(await staffPage.locator('[data-admin-view]').count(), 0);
  await noOverflow(staffPage);
  await capture(staffPage, 'first-password-change', 'Sign in with temporary staff password', 'Workspace locked until password change', 'Required password change screen; no workspace navigation', 'staff-first-password-390.png', '/admin');
  phase = 'staff role denial';
  const usersDenied = await staffPage.request.get(`${base}/api/admin/users`);
  const auditDenied = await staffPage.request.get(`${base}/api/admin/audit`);
  assert.equal(usersDenied.status(), 403);
  assert.equal(auditDenied.status(), 403);
  const csrfTemp = await session(staff.id);
  const exportDenied = await staffPage.request.post(`${base}/api/admin/export`, { headers: { Origin: base, 'X-CSRF-Token': csrfTemp }, data: { confirmSensitive: true } });
  assert.equal(exportDenied.status(), 403);
  phase = 'staff changes temporary password';
  const required = staffPage.locator('[data-admin-form=change-password]');
  await required.locator('[name=currentPassword]').fill(temporaryPass);
  await required.locator('[name=newPassword]').fill(chosenPass);
  await required.locator('[name=confirmPassword]').fill(chosenPass);
  await required.locator('button[type=submit]').press('Enter');
  await staffPage.getByText('Password updated. Please sign in again.').waitFor();
  assert.equal((await staffPage.request.get(`${base}/api/admin/me`)).status(), 401);
  await capture(staffPage, 'password-changed', 'Change temporary password by keyboard', 'Old session revoked and sign-in shown', 'Success feedback and sign-in shown', 'staff-password-changed-390.png', '/admin');
  await staffPage.locator('[data-admin-form=login] [name=email]').fill(staffEmail);
  await staffPage.locator('[data-admin-form=login] [name=password]').fill(chosenPass);
  await staffPage.locator('[data-admin-form=login] button[type=submit]').click();
  await staffPage.locator('.admin-nav-item[data-admin-view=products]').waitFor();
  await staffPage.getByRole('heading', { name: 'Today at Casa.' }).waitFor();
  assert.equal(await staffPage.locator('[data-admin-view=accounts],[data-admin-view=operations]').count(), 0);
  await noOverflow(staffPage);
  await capture(staffPage, 'staff-workspace', 'Sign in with chosen password', 'Staff dashboard and no Super Admin controls', 'Staff dashboard visible; private navigation absent', 'staff-dashboard-390.png', '/admin');
  phase = 'owner reset';
  page = owner;
  await owner.setViewportSize({ width: 1280, height: 850 });
  const account = owner.locator(`[data-admin-form=staff-account][data-id="${staff.id}"]`);
  await account.locator('[name=password]').fill(resetPass);
  await account.locator('button[type=submit]').click();
  await owner.getByText('Staff account and password saved.', { exact: false }).waitFor();
  assert.equal((await staffPage.request.get(`${base}/api/admin/me`)).status(), 401);
  await capture(owner, 'staff-reset', 'Reset staff password', 'Saved feedback and forced change on next sign-in', 'Saved feedback and account still active', 'accounts-reset-1280.png', '/super-admin');
  phase = 'reset login';
  page = staffPage;
  await signedIn(staffPage, staffEmail, resetPass, '/admin');
  await staffPage.locator('.admin-required-card').waitFor();
  await capture(staffPage, 'reset-requires-change', 'Sign in after password reset', 'Required change screen again', 'Workspace locked for temporary reset password', 'staff-reset-required-390.png', '/admin');
  const secondRequired = staffPage.locator('[data-admin-form=change-password]');
  await secondRequired.locator('[name=currentPassword]').fill(resetPass);
  await secondRequired.locator('[name=newPassword]').fill(finalPass);
  await secondRequired.locator('[name=confirmPassword]').fill(finalPass);
  await secondRequired.locator('button[type=submit]').click();
  await staffPage.getByText('Password updated. Please sign in again.').waitFor();
  await signedIn(staffPage, staffEmail, finalPass, '/admin');
  await staffPage.locator('.admin-nav-item[data-admin-view=products]').waitFor();
  await staffPage.getByRole('heading', { name: 'Today at Casa.' }).waitFor();
  phase = 'owner disable and audit/export';
  page = owner;
  const disable = owner.locator(`[data-admin-form=staff-account][data-id="${staff.id}"]`);
  await disable.locator('[name=active]').uncheck();
  await disable.locator('button[type=submit]').click();
  await owner.locator(`[data-admin-form=staff-account][data-id="${staff.id}"] .admin-status--cancelled`).waitFor();
  assert.equal((await staffPage.request.get(`${base}/api/admin/me`)).status(), 401);
  await capture(owner, 'staff-paused', 'Disable staff access', 'Paused badge and revoked active session', 'Paused badge visible and session denied', 'accounts-paused-1280.png', '/super-admin');
  await staffPage.locator('.admin-nav-item[data-admin-view=products]').click();
  await staffPage.getByText('Your session ended. Please sign in again.').waitFor();
  await capture(staffPage, 'session-expired', 'Use the staff workspace after access is disabled', 'Session-expiry feedback and sign-in recovery', 'Staff returned to sign-in with session-ended message', 'staff-session-ended-390.png', '/admin');
  await signedIn(staffPage, staffEmail, finalPass, '/admin');
  await staffPage.getByText('Email, password or account type is incorrect.').waitFor();
  await capture(staffPage, 'disabled-login', 'Attempt disabled staff login', 'Clear denial with no workspace', 'Incorrect credentials message; no workspace', 'staff-disabled-390.png', '/admin');
  phase = 'records activity error and retry';
  let failAuditOnce = true;
  await owner.route('**/api/admin/audit*', async route => {
    if (failAuditOnce) {
      failAuditOnce = false;
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Activity is temporarily unavailable.' } }) });
    } else await route.continue();
  });
  await owner.locator('.admin-nav-item[data-admin-view=operations]').click();
  await owner.getByRole('heading', { name: 'Records and activity.' }).waitFor();
  const retryActivity = owner.locator('.admin-ops-more');
  await retryActivity.waitFor({ state: 'visible' });
  assert.match(await owner.locator('.admin-ops-feedback').innerText(), /temporarily unavailable.*Try again/i);
  await capture(owner, 'activity-load-error', 'Open Records & activity while the first audit response fails', 'Visible retry action and clear error', 'Activity error and retry shown', 'activity-error-1280.png', '/super-admin');
  await retryActivity.click();
  await owner.locator('.admin-ops-event').first().waitFor();
  await owner.unroute('**/api/admin/audit*');
  assert(await owner.locator('.admin-ops-list').getByText('staff created', { exact: false }).count());
  await capture(owner, 'activity-recovered', 'Retry the activity list', 'Recorded staff actions visible', 'Activity list recovered and records rendered', 'activity-recovered-1280.png', '/super-admin');
  phase = 'records export UI';
  await owner.locator('.admin-ops-export [name=acknowledge]').check();
  const [download] = await Promise.all([
    owner.waitForEvent('download'),
    owner.locator('.admin-ops-export button[type=submit]').click(),
  ]);
  const downloadedData = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(downloadedData.format, 'casa-business-export-v1');
  assert(downloadedData.tables && typeof downloadedData.tables === 'object');
  await owner.getByText('Download started. Keep this file private.').waitFor();
  await capture(owner, 'export-feedback', 'Download synthetic business records from Records & activity', 'JSON download and private-data feedback', 'Download parsed and confirmation visible', 'activity-export-1280.png', '/super-admin');
  await owner.setViewportSize({ width: 390, height: 844 });
  await noOverflow(owner);
  await capture(owner, 'activity-mobile', 'Review activity and export result at 390 CSS px', 'Audit and export remain legible without overflow', 'Full phone page shows records, form and feedback', 'activity-export-390.png', '/super-admin');
  const [[superUser]] = await db.execute('SELECT id FROM admin_users WHERE email=?', [ownerEmail]);
  const ownerCsrf = await session(superUser.id);
  const audit = await owner.request.get(`${base}/api/admin/audit`);
  assert.equal(audit.status(), 200);
  const auditData = (await audit.json()).data.events;
  assert(auditData.some(event => event.action === 'STAFF_CREATED'));
  assert(auditData.some(event => event.action === 'STAFF_PASSWORD_RESET'));
  assert(auditData.some(event => event.action === 'STAFF_UPDATED'));
  const exported = await owner.request.post(`${base}/api/admin/export`, { headers: { Origin: base, 'X-CSRF-Token': ownerCsrf }, data: { confirmSensitive: true } });
  assert.equal(exported.status(), 200);
  const exportData = await exported.json();
  assert.equal(exportData.format, 'casa-business-export-v1');
  assert(exportData.tables && typeof exportData.tables === 'object');
  assert.deepEqual(errors, []);
  await writeFile(resolve(evidenceDir, 'browser-log.json'), JSON.stringify({ sourceRevision, sourceSha256, buildSha256,
    database: 'disposable local MySQL', counts: { observations: observations.length, staffRows: 1 }, observations, pageErrors: errors }, null, 2));
  console.log(`Casa CMS roles browser journey passed: ${observations.length} observations; staff create/change/reset/disable, denied routes, audit and export.`);
} catch (error) {
  console.error(`Casa roles journey failed during ${phase}: ${error.stack || error}`);
  if (page) await page.screenshot({ path: resolve(evidenceDir, 'failure.png'), fullPage: false }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  child.kill();
  await db?.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
