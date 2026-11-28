import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL only.');
const database = `casa_content_ui_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4192);
const origin = `http://127.0.0.1:${appPort}`;
const email = 'content-admin@example.test';
const adminPassword = 'ContentAdminSecret123!';
const staffEmail = 'content-staff@example.test';
const staffPassword = 'ContentStaffSecret123!';
const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' }).trim();
const buildSha256 = createHash('sha256').update(await readFile(new URL('../dist/index.html', import.meta.url))).digest('hex');
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: email, CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash(adminPassword), CASA_EMAIL_ENABLED: 'false' },
  stdio: 'ignore',
});
let browser;
const evidence = new URL('../.experience/casa-content-cms/evidence/', import.meta.url);
await mkdir(evidence, { recursive: true });
const log = [];
function observation(route, state, viewport, action, expected, actual, result, screenshot) {
  log.push({ route, state, viewport, sourceRevision, buildSha256, timestamp: new Date().toISOString(), action, expected, actual, result, screenshot });
}

try {
  let ready = false;
  for (let n = 0; n < 120; n++) {
    try {
      const response = await fetch(origin + '/api/health');
      if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; }
    } catch { /* Server is starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Isolated content CMS server did not become ready');
  const setupDb = await mysql.createConnection({ host, port, database, user: 'root', password });
  try {
    await setupDb.execute("INSERT INTO admin_users (email,password_hash,display_name,role,active,must_change_password) VALUES (?,?,?,'STAFF',1,0)",
      [staffEmail, passwordHash(staffPassword), 'Content Staff']);
  } finally { await setupDb.end(); }
  assert.equal((await fetch(origin + '/api/admin/content/preview')).status, 401);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(origin + '/super-admin', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-admin-form=login] [name=email]').fill(email);
  await page.locator('[data-admin-form=login] [name=password]').fill(adminPassword);
  await page.locator('[data-admin-form=login] button[type=submit]').click();
  await page.locator('[data-admin-view=content]').waitFor({ state: 'visible' });
  await page.locator('[data-admin-view=content]').click();
  try { await page.locator('.content-editor-form [name=home_hero_title]').waitFor({ state: 'visible', timeout: 10000 }); }
  catch (error) { console.error('Content editor load state:', (await page.locator('#admin-root').innerText()).slice(0, 800)); throw error; }
  assert.equal(await page.locator('.content-editor-form [name=home_hero_title]').inputValue(), 'Feel at home.');
  const previewTitle = 'A private Casa preview.';
  const previewShopIntro = 'A private collection preview.';
  const previewWetCopy = 'A private treatment preview for Casa visitors.';
  const previewVisitCopy = 'A private visit preview for Casa visitors.';
  const previewFaqCopy = 'Ask Casa directly about your available treatment options.';
  await page.locator('.content-editor-form [name=home_hero_title]').fill(previewTitle);
  await page.locator('.content-editor-form [name=shop_intro]').fill(previewShopIntro);
  await page.locator('.content-editor-form [name=wet_cupping_body]').fill(previewWetCopy);
  await page.locator('.content-editor-form [name=information_visit_body]').fill(previewVisitCopy);
  await page.locator('.content-editor-form [name=faq_treatments_answer]').fill(previewFaqCopy);
  await page.locator('.content-editor-form [name=home_intro_image]').selectOption('/assets/private-room.png');
  await page.locator('.content-editor-form button[type=submit]').click();
  await page.getByText('Draft saved. Preview it before publishing.').waitFor();
  const liveBefore = await context.newPage();
  await liveBefore.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await liveBefore.locator('.hero-copy h1').getByText('Feel at home.').waitFor();
  assert.match(await liveBefore.locator('.intro-visual img').getAttribute('src'), /studio\.jpg$/);
  const liveShop = await context.newPage();
  await liveShop.goto(origin + '/products', { waitUntil: 'domcontentloaded' });
  assert.doesNotMatch(await liveShop.locator('.catalog-intro>p:first-of-type').innerText(), /private collection preview/i);
  const preview = await context.newPage();
  await preview.goto(origin + '/?cms-preview=1', { waitUntil: 'domcontentloaded' });
  await preview.locator('.hero-copy h1').getByText(previewTitle).waitFor();
  assert.match(await preview.locator('.content-preview-banner').innerText(), /PRIVATE DRAFT PREVIEW/);
  assert.equal(await page.locator('a[href="/products?cms-preview=1"]').isVisible(), true);
  const shopPreview = await context.newPage();
  await shopPreview.goto(origin + '/products?cms-preview=1', { waitUntil: 'domcontentloaded' });
  await shopPreview.locator('.catalog-intro>p:first-of-type').getByText(previewShopIntro).waitFor();
  assert.match(await shopPreview.locator('.content-preview-banner').innerText(), /PRIVATE DRAFT PREVIEW/);
  await shopPreview.screenshot({ path: fileURLToPath(new URL('draft-shop-desktop.png', evidence)), fullPage: false });
  observation('/products?cms-preview=1', 'draft-shop-banner', { width: 1280, height: 850 }, 'Open Shop draft preview', 'Private banner identifies draft state', await shopPreview.locator('.content-preview-banner').innerText(), 'PASS', 'draft-shop-desktop.png');
  await shopPreview.locator('.catalog-intro>p:first-of-type').scrollIntoViewIfNeeded();
  await shopPreview.screenshot({ path: fileURLToPath(new URL('draft-shop-intro-desktop.png', evidence)), fullPage: false });
  observation('/products?cms-preview=1', 'draft-shop-intro', { width: 1280, height: 850 }, 'Scroll to Shop introduction', 'Saved draft introduction appears', await shopPreview.locator('.catalog-intro>p:first-of-type').innerText(), 'PASS', 'draft-shop-intro-desktop.png');
  const treatmentPreview = await context.newPage();
  await treatmentPreview.goto(origin + '/cupping-therapy?cms-preview=1', { waitUntil: 'domcontentloaded' });
  await treatmentPreview.locator('#wet .detail-grid > div:last-child p:not(.lead)').getByText(previewWetCopy).waitFor();
  await treatmentPreview.locator('#wet .detail-grid > div:last-child p:not(.lead)').scrollIntoViewIfNeeded();
  await treatmentPreview.screenshot({ path: fileURLToPath(new URL('draft-treatment-desktop.png', evidence)), fullPage: false });
  observation('/cupping-therapy?cms-preview=1', 'draft-treatment', { width: 1280, height: 850 }, 'Open treatment draft preview', 'Saved wet cupping copy appears in private preview', await treatmentPreview.locator('#wet .detail-grid > div:last-child p:not(.lead)').innerText(), 'PASS', 'draft-treatment-desktop.png');
  const informationPreview = await context.newPage();
  await informationPreview.goto(origin + '/more-information?cms-preview=1', { waitUntil: 'domcontentloaded' });
  await informationPreview.locator('#your-visit > p').getByText(previewVisitCopy).waitFor();
  await informationPreview.locator('#questions details:first-of-type summary').click();
  await informationPreview.locator('#questions details:first-of-type p').getByText(previewFaqCopy).waitFor();
  const infoApi = await informationPreview.evaluate(async () => (await (await fetch('/api/site-content')).json()).data);
  assert.notEqual(infoApi.information_visit_body, previewVisitCopy, 'Public API must keep serving published copy before publish');
  await informationPreview.locator('#questions details:first-of-type p').scrollIntoViewIfNeeded();
  await informationPreview.screenshot({ path: fileURLToPath(new URL('draft-information-desktop.png', evidence)), fullPage: false });
  observation('/more-information?cms-preview=1', 'draft-information', { width: 1280, height: 850 }, 'Open FAQ in private draft preview', 'Visit and FAQ copy use saved draft while public API remains published', await informationPreview.locator('#questions details:first-of-type p').innerText(), 'PASS', 'draft-information-desktop.png');
  await preview.screenshot({ path: fileURLToPath(new URL('draft-desktop.png', evidence)), fullPage: false });
  observation('/?cms-preview=1', 'draft-preview', { width: 1280, height: 850 }, 'Save draft and open private preview', 'Draft headline appears only in signed-in preview', await preview.locator('.hero-copy h1').innerText(), 'PASS', 'draft-desktop.png');
  await page.locator('[data-content-publish]').click();
  await page.getByText('Content published. The live website now uses this version.').waitFor();
  await liveBefore.reload({ waitUntil: 'domcontentloaded' });
  await liveBefore.locator('.hero-copy h1').getByText(previewTitle).waitFor();
  await liveBefore.locator('.intro-visual img').scrollIntoViewIfNeeded();
  assert.match(await liveBefore.locator('.intro-visual img').getAttribute('src'), /private-room\.png$/);
  await liveShop.reload({ waitUntil: 'domcontentloaded' });
  await liveShop.locator('.catalog-intro>p:first-of-type').getByText(previewShopIntro).waitFor();
  const treatmentLive = await context.newPage();
  await treatmentLive.goto(origin + '/cupping-therapy', { waitUntil: 'domcontentloaded' });
  await treatmentLive.locator('#wet .detail-grid > div:last-child p:not(.lead)').getByText(previewWetCopy).waitFor();
  const informationLive = await context.newPage();
  await informationLive.goto(origin + '/more-information', { waitUntil: 'domcontentloaded' });
  await informationLive.locator('#your-visit > p').getByText(previewVisitCopy).waitFor();
  await informationLive.locator('#questions details:first-of-type summary').click();
  await informationLive.locator('#questions details:first-of-type p').getByText(previewFaqCopy).waitFor();
  assert.equal((await (await fetch(origin + '/api/site-content')).json()).data.information_visit_body, previewVisitCopy);
  const mobileInformation = await context.newPage();
  await mobileInformation.setViewportSize({ width: 390, height: 844 });
  await mobileInformation.goto(origin + '/more-information', { waitUntil: 'domcontentloaded' });
  await mobileInformation.locator('#your-visit > p').getByText(previewVisitCopy).waitFor();
  await mobileInformation.locator('#your-visit > p').scrollIntoViewIfNeeded();
  assert.equal(await mobileInformation.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true, 'Published information page should fit mobile viewport');
  await mobileInformation.screenshot({ path: fileURLToPath(new URL('published-information-mobile.png', evidence)), fullPage: false });
  observation('/more-information', 'published-information-mobile', { width: 390, height: 844 }, 'Open published information on phone width', 'Saved visit copy appears without horizontal overflow', await mobileInformation.locator('#your-visit > p').innerText(), 'PASS', 'published-information-mobile.png');
  await liveShop.locator('.catalog-intro>p:first-of-type').scrollIntoViewIfNeeded();
  await liveShop.screenshot({ path: fileURLToPath(new URL('published-shop-intro-desktop.png', evidence)), fullPage: false });
  observation('/products', 'published-shop-intro', { width: 1280, height: 850 }, 'Publish saved draft', 'Live Shop introduction changes', await liveShop.locator('.catalog-intro>p:first-of-type').innerText(), 'PASS', 'published-shop-intro-desktop.png');
  await liveBefore.screenshot({ path: fileURLToPath(new URL('published-desktop.png', evidence)), fullPage: false });
  observation('/', 'published', { width: 1280, height: 850 }, 'Publish saved draft', 'Live headline changes to saved draft', await liveBefore.locator('.hero-copy h1').innerText(), 'PASS', 'published-desktop.png');
  const initialVersion = page.locator('[data-content-rollback]').first();
  await initialVersion.click();
  await page.getByText(/restored and published/).waitFor();
  await liveBefore.reload({ waitUntil: 'domcontentloaded' });
  await liveBefore.locator('.hero-copy h1').getByText('Feel at home.').waitFor();
  assert.match(await liveBefore.locator('.intro-visual img').getAttribute('src'), /studio\.jpg$/);
  await treatmentLive.reload({ waitUntil: 'domcontentloaded' });
  assert.notEqual(await treatmentLive.locator('#wet .detail-grid > div:last-child p:not(.lead)').innerText(), previewWetCopy);
  await informationLive.reload({ waitUntil: 'domcontentloaded' });
  assert.notEqual(await informationLive.locator('#your-visit > p').innerText(), previewVisitCopy);
  assert.notEqual(await informationLive.locator('#questions details:first-of-type p').innerText(), previewFaqCopy);
  assert.notEqual((await (await fetch(origin + '/api/site-content')).json()).data.information_visit_body, previewVisitCopy);
  await liveShop.reload({ waitUntil: 'domcontentloaded' });
  assert.doesNotMatch(await liveShop.locator('.catalog-intro>p:first-of-type').innerText(), /private collection preview/i);
  await liveShop.locator('.catalog-intro>p:first-of-type').scrollIntoViewIfNeeded();
  await liveShop.screenshot({ path: fileURLToPath(new URL('rolled-back-shop-intro-desktop.png', evidence)), fullPage: false });
  observation('/products', 'rolled-back-shop-intro', { width: 1280, height: 850 }, 'Restore initial version', 'Live Shop introduction returns to published original', await liveShop.locator('.catalog-intro>p:first-of-type').innerText(), 'PASS', 'rolled-back-shop-intro-desktop.png');
  await liveBefore.screenshot({ path: fileURLToPath(new URL('rolled-back-desktop.png', evidence)), fullPage: false });
  observation('/', 'rolled-back', { width: 1280, height: 850 }, 'Restore initial version', 'Live headline returns to original', await liveBefore.locator('.hero-copy h1').innerText(), 'PASS', 'rolled-back-desktop.png');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
  await page.screenshot({ path: fileURLToPath(new URL('editor-mobile.png', evidence)), fullPage: false });
  assert.equal(await page.locator('.content-editor-form').isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), true, 'Mobile editor should not overflow horizontally');
  observation('/super-admin', 'content-editor-mobile', { width: 390, height: 844 }, 'Open content editor on narrow viewport', 'Fields and actions fit width', 'Visible without horizontal overflow', 'PASS', 'editor-mobile.png');
  const publicContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const visitor = await publicContext.newPage();
  await visitor.goto(origin + '/?cms-preview=1', { waitUntil: 'domcontentloaded' });
  await visitor.locator('.content-preview-banner--error').waitFor();
  await visitor.locator('.hero-copy h1').getByText('Feel at home.').waitFor();
  await visitor.screenshot({ path: fileURLToPath(new URL('unsigned-preview-mobile.png', evidence)), fullPage: false });
  observation('/?cms-preview=1', 'unsigned-preview-fallback', { width: 390, height: 844 }, 'Open draft preview without CMS sign-in', 'Only published copy and unavailable banner appear', await visitor.locator('.content-preview-banner').innerText(), 'PASS', 'unsigned-preview-mobile.png');
  const staffContext = await browser.newContext({ viewport: { width: 1280, height: 850 } });
  const staff = await staffContext.newPage();
  staff.on('pageerror', error => errors.push(error.message));
  await staff.goto(origin + '/admin', { waitUntil: 'domcontentloaded' });
  await staff.locator('[data-admin-form=login] [name=email]').fill(staffEmail);
  await staff.locator('[data-admin-form=login] [name=password]').fill(staffPassword);
  await staff.locator('[data-admin-form=login] button[type=submit]').click();
  await staff.locator('[data-admin-view=content]').waitFor({ state: 'visible' });
  assert.equal(await staff.locator('[data-admin-view=accounts]').count(), 0, 'Staff must not see team account controls');
  await staff.locator('[data-admin-view=content]').click();
  await staff.locator('.content-editor-form [name=home_hero_title]').waitFor({ state: 'visible' });
  await staff.screenshot({ path: fileURLToPath(new URL('staff-editor-desktop.png', evidence)), fullPage: false });
  observation('/admin', 'staff-content-editor', { width: 1280, height: 850 }, 'Staff signs in and opens Website content', 'Content editor opens without team-account controls', 'Editor visible; team accounts hidden', 'PASS', 'staff-editor-desktop.png');
  assert.equal(errors.length, 0, `Browser errors: ${errors.join('; ')}`);
  await writeFile(new URL('browser-log.json', evidence), JSON.stringify(log, null, 2));
  console.log('Content CMS browser: private draft, publish, rollback, unauthenticated fallback and mobile layout passed.');
} finally {
  if (browser) await browser.close();
  child.kill();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
