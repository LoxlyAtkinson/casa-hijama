import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const database = `casa_media_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4493);
const origin = `http://127.0.0.1:${appPort}`;
const email = 'media-admin@example.test';
const adminPassword = 'MediaTestSecret123!';
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const app = spawn(process.execPath, ['server.mjs'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: email,
    CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash(adminPassword), CASA_EMAIL_ENABLED: 'false' },
  stdio: 'ignore',
});
let browser;
const evidence = new URL('../.experience/casa-media-cms/evidence/', import.meta.url);
await mkdir(evidence, { recursive: true });
const sourceHash = createHash('sha256').update(await readFile(new URL('../src/content-editor.js', import.meta.url))).digest('hex');
const buildSha256 = createHash('sha256').update(await readFile(new URL('../dist/index.html', import.meta.url))).digest('hex');
const log = [];
const capture = async (page, name, state, action) => {
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), fullPage: false });
  log.push({ route: new URL(page.url()).pathname, state, viewport: page.viewportSize(), timestamp: new Date().toISOString(),
    action, expected: state, actual: state, result: 'PASS', screenshot: name, sourceHash, buildSha256 });
};
try {
  let ready = false;
  for (let n = 0; n < 180; n++) {
    try { const response = await fetch(origin + '/api/health'); if ((await response.json()).data.database === 'ready') { ready = true; break; } }
    catch { /* startup */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Media test server did not become ready');
  assert.equal((await fetch(origin + '/api/admin/media')).status, 401);
  assert.equal((await fetch(origin + '/api/admin/media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(origin + '/super-admin', { waitUntil: 'domcontentloaded' });
  try { await page.locator('[data-admin-form=login] [name=email]').waitFor({ state: 'visible', timeout: 12000 }); }
  catch (error) { throw new Error(`Admin login did not render: ${page.url()} ${pageErrors.join('; ')} ${(await page.locator('body').innerText()).slice(0, 400)}`, { cause: error }); }
  await page.locator('[data-admin-form=login] [name=email]').fill(email);
  await page.locator('[data-admin-form=login] [name=password]').fill(adminPassword);
  await page.locator('[data-admin-form=login] button[type=submit]').click();
  await page.locator('[data-admin-view=content]').click();
  assert.equal(await page.evaluate(async () => (await fetch('/api/admin/media', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', credentials: 'same-origin',
  })).status), 403, 'signed-in upload without CSRF must be denied');
  await page.locator('.content-media-upload input[type=file]').setInputFiles(fileURLToPath(new URL('../public/assets/product-23.jpg', import.meta.url)));
  await page.locator('.content-media-upload [name=alt]').fill('Kalonji massage oil bottle and packaging');
  await page.locator('.content-media-upload button[type=submit]').click();
  await page.waitForFunction(() => {
    const text = document.querySelector('.content-media-feedback')?.textContent || '';
    return text && !text.startsWith('Preparing');
  });
  assert.match(await page.locator('.content-media-feedback').innerText(), /Image saved/, 'upload feedback');
  const option = page.locator('[name=home_intro_image] option').last();
  const url = await option.getAttribute('value');
  assert.match(url, /^\/api\/media\/\d+\/[a-f0-9]{64}\.webp$/);
  await page.locator('.content-media-item').first().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const image = document.querySelector('.content-media-item img');
    return image?.complete && image.naturalWidth > 0;
  });
  await capture(page, 'editor-upload-1280.png', 'uploaded-image-in-library', 'Upload JPG and see searchable library');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.content-media-item').first().scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true, 'editor fits narrow viewport');
  await capture(page, 'editor-upload-390.png', 'uploaded-image-in-mobile-library', 'Find saved image on a phone width');
  await page.setViewportSize({ width: 1280, height: 850 });
  const response = await fetch(origin + url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.match(response.headers.get('cache-control'), /immutable/);
  assert.equal((await fetch(origin + url.replace(/[a-f0-9]{64}/, '0'.repeat(64)))).status, 404);
  await page.locator('[name=home_intro_image]').selectOption(url);
  await page.locator('[name=home_intro_image_alt]').fill('A close view of a Casa product bottle');
  await page.locator('.content-editor-form button[type=submit]').click();
  await page.getByText('Draft saved. Preview it before publishing.').waitFor();
  const preview = await context.newPage();
  await preview.emulateMedia({ reducedMotion: 'reduce' });
  await preview.goto(origin + '/?cms-preview=1');
  await preview.locator('.intro-visual img').scrollIntoViewIfNeeded();
  await preview.waitForFunction(path => document.querySelector('.intro-visual img')?.getAttribute('src') === path, url);
  assert.equal(await preview.locator('.intro-visual img').getAttribute('alt'), 'A close view of a Casa product bottle');
  assert.equal(await preview.locator('.intro-visual img').evaluate(img => img.complete && img.naturalWidth > 0), true);
  await capture(preview, 'draft-image-1280.png', 'draft-image-rendered', 'Open private Home preview');
  const live = await context.newPage();
  await live.emulateMedia({ reducedMotion: 'reduce' });
  await live.goto(origin + '/');
  assert.notEqual(await live.locator('.intro-visual img').getAttribute('src'), url);
  await page.locator('[data-content-publish]').click();
  await page.getByText('Content published. The live website now uses this version.').waitFor();
  await live.reload();
  await live.locator('.intro-visual img').scrollIntoViewIfNeeded();
  await live.waitForFunction(path => document.querySelector('.intro-visual img')?.getAttribute('src') === path, url);
  assert.equal(await live.locator('.intro-visual img').getAttribute('alt'), 'A close view of a Casa product bottle');
  await capture(live, 'published-image-1280.png', 'published-image-rendered', 'Publish saved draft');
  await live.setViewportSize({ width: 390, height: 844 });
  await live.locator('.intro-visual img').scrollIntoViewIfNeeded();
  assert.equal(await live.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true);
  await capture(live, 'published-image-390.png', 'published-image-mobile', 'View Home on narrow viewport');
  await page.locator('[data-content-rollback]').first().click();
  await page.getByText(/restored and published/).waitFor();
  await live.reload();
  await live.waitForFunction(path => document.querySelector('.intro-visual img')?.getAttribute('src') !== path, url);
  assert.equal((await fetch(origin + url)).status, 200, 'historical image remains addressable after rollback');
  await capture(live, 'rolled-back-image-390.png', 'previous-image-restored', 'Restore earlier content version');
  await writeFile(new URL('browser-log.json', evidence), JSON.stringify(log, null, 2));
  console.log('Media CMS browser: upload, immutable serving, draft preview, publish, mobile render, and rollback passed.');
} finally {
  if (browser) await browser.close();
  app.kill();
  await new Promise(resolve => { if (app.exitCode != null) resolve(); else { app.once('exit', resolve); setTimeout(resolve, 3000); } });
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
