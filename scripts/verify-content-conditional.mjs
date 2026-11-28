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
const database = `casa_content_ui_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4495);
const origin = `http://127.0.0.1:${appPort}`;
const email = 'content-ui@example.test';
const adminPassword = 'ContentUiSecret123!';
let root;
for (let attempt = 0; attempt < 3; attempt++) {
  try { root = await mysql.createConnection({ host, port, user: 'root', password, connectTimeout: 15000 }); break; }
  catch (error) {
    if (attempt === 2) throw error;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}
await root.query(`CREATE DATABASE \`${database}\``);
const db = mysql.createPool({ host, port, database, user: 'root', password, connectionLimit: 3 });
const app = spawn(process.execPath, ['server.mjs'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: email,
    CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash(adminPassword), CASA_EMAIL_ENABLED: 'false' },
  stdio: 'ignore',
});
const evidence = new URL('../.experience/casa-content-conditional/evidence/', import.meta.url);
await mkdir(evidence, { recursive: true });
const sourceHash = createHash('sha256').update(await readFile(new URL('../src/content-editor.js', import.meta.url))).digest('hex');
const expandedHash = createHash('sha256').update(await readFile(new URL('../src/expanded-content.js', import.meta.url))).digest('hex');
const buildSha256 = createHash('sha256').update(await readFile(new URL('../dist/index.html', import.meta.url))).digest('hex');
const log = [];
let browser;
const record = async (page, screenshot, state, action, actual) => {
  await page.screenshot({ path: fileURLToPath(new URL(screenshot, evidence)), fullPage: false });
  log.push({ route: new URL(page.url()).pathname, state, viewport: page.viewportSize(), timestamp: new Date().toISOString(),
    action, expected: state, actual, result: 'PASS', screenshot, sourceHash, expandedHash, buildSha256 });
};
const visibleCards = page => page.locator('.content-media-item:visible').count();
const upload = async (page, asset, alt) => {
  await page.locator('.content-media-upload input[type=file]').setInputFiles(fileURLToPath(new URL(asset, import.meta.url)));
  await page.locator('.content-media-upload [name=alt]').fill(alt);
  await page.locator('.content-media-upload button[type=submit]').click();
  await page.getByText('Image saved. Choose it in a page image field, then save your draft.').waitFor();
};
try {
  let ready = false;
  for (let n = 0; n < 180; n++) {
    try { const response = await fetch(origin + '/api/health'); if ((await response.json()).data.database === 'ready') { ready = true; break; } }
    catch { /* Startup. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Local CMS did not become ready');
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(origin + '/super-admin', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-admin-form=login] [name=email]').fill(email);
  await page.locator('[data-admin-form=login] [name=password]').fill(adminPassword);
  await page.locator('[data-admin-form=login] button[type=submit]').click();
  await page.locator('[data-admin-view=content]').click();
  await upload(page, '../public/assets/product-23.jpg', 'Amber Casa product bottle');
  await upload(page, '../public/assets/private-room.png', 'Casa private treatment room');
  assert.equal(await page.locator('.content-media-item').count(), 2);
  const treatmentUrl = await page.locator('[name=treatment_hero_image] option').last().getAttribute('value');
  assert.match(treatmentUrl, /^\/api\/media\/\d+\/[a-f0-9]{64}\.webp$/);
  const search = page.locator('.content-media-search input');
  await search.focus();
  await page.keyboard.type('Amber');
  assert.equal(await visibleCards(page), 1);
  assert.match(await page.locator('.content-media-item:visible').innerText(), /Amber Casa product bottle/);
  await record(page, 'search-one-1280.png', 'one-matching-image', 'Keyboard search for Amber', 'One Amber card shown, studio card hidden');
  await search.fill('no image matches');
  assert.equal(await visibleCards(page), 0);
  const noResults = page.locator('.content-media-empty');
  assert.equal(await noResults.isVisible(), true, 'Search should explain that no saved image matches');
  await record(page, 'search-empty-1280.png', 'no-matching-image', 'Search for absent image', await noResults.innerText());
  await search.fill('');
  await page.locator('[name=home_hero_title]').fill('Unsaved Casa title');
  assert.equal(await page.locator('.content-editor-unsaved').isVisible(), true);
  assert.equal(await page.locator('[data-content-publish]').isDisabled(), true);
  await upload(page, '../public/assets/product-23.jpg', 'Another Casa product view');
  assert.equal(await page.locator('[name=home_hero_title]').inputValue(), 'Unsaved Casa title');
  assert.equal(await page.locator('[data-content-publish]').isDisabled(), true);
  await record(page, 'unsaved-upload-1280.png', 'unsaved-text-retained-after-upload', 'Edit title then upload another image', 'Edited title remains in field and publish stays disabled');
  const unusedCard = page.locator('.content-media-item').last();
  const unusedUrl = await unusedCard.locator('img').getAttribute('src');
  const unusedId = Number(await unusedCard.locator('[data-media-delete]').getAttribute('data-media-delete'));
  assert.equal((await fetch(`${origin}/api/admin/media/${unusedId}`, { method: 'DELETE' })).status, 401);
  assert.equal(await page.evaluate(async id => (await fetch(`/api/admin/media/${id}`, { method: 'DELETE' })).status, unusedId), 403);
  await search.fill('Amber');
  await unusedCard.locator('[data-media-delete]').click();
  await page.getByText('Unused image deleted. Space is available for another upload.').waitFor();
  assert.equal(await search.inputValue(), 'Amber');
  assert.equal(await visibleCards(page), 0);
  assert.equal(await page.locator('[name=home_hero_title]').inputValue(), 'Unsaved Casa title');
  assert.equal(await page.locator('[data-content-publish]').isDisabled(), true);
  assert.equal((await fetch(origin + unusedUrl)).status, 404);
  const [[deletedAudit]] = await db.execute("SELECT id FROM admin_audit_events WHERE action='MEDIA_DELETED' AND subject_id=?", [String(unusedId)]);
  assert(deletedAudit, 'Deletion must write an audit event');
  await record(page, 'unused-deleted-1280.png', 'unused-image-deleted', 'Delete an unused image while searching', 'Image removed, search preserved, unsaved text retained, public URL 404 and audit recorded');
  await search.fill('');
  await page.locator('[name=treatment_hero_image]').selectOption(treatmentUrl);
  assert.equal(await page.locator('[name=treatment_hero_image_alt]').inputValue(), 'Casa private treatment room');
  await page.locator('.content-editor-form button[type=submit]').click();
  await page.getByText('Draft saved. Preview it before publishing.').waitFor();
  const preview = await context.newPage();
  await preview.goto(origin + '/cupping-therapy?cms-preview=1', { waitUntil: 'domcontentloaded' });
  const hero = preview.locator('.treatment-page-hero > img');
  await hero.scrollIntoViewIfNeeded();
  await preview.waitForFunction(path => document.querySelector('.treatment-page-hero > img')?.getAttribute('src') === path, treatmentUrl);
  assert.equal(await hero.getAttribute('alt'), 'Casa private treatment room');
  assert.equal(await hero.evaluate(image => image.complete && image.naturalWidth > 0), true);
  await record(preview, 'treatment-preview-1280.png', 'private-treatment-image', 'Open Treatment preview', `Draft image ${treatmentUrl} visible beside title`);
  const live = await context.newPage();
  await live.goto(origin + '/cupping-therapy', { waitUntil: 'domcontentloaded' });
  assert.notEqual(await live.locator('.treatment-page-hero > img').getAttribute('src'), treatmentUrl);
  const [publishResponse] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/admin/content/publish')),
    page.locator('[data-content-publish]').click(),
  ]);
  assert.equal(publishResponse.status(), 200, `Publish response: ${JSON.stringify(await publishResponse.json())}`);
  await page.getByText('Content published. The live website now uses this version.').waitFor();
  await live.reload();
  await live.waitForFunction(path => document.querySelector('.treatment-page-hero > img')?.getAttribute('src') === path, treatmentUrl);
  assert.equal(await live.locator('.treatment-page-hero > img').getAttribute('alt'), 'Casa private treatment room');
  await record(live, 'treatment-live-1280.png', 'published-treatment-image', 'Publish Treatment image', `Live image ${treatmentUrl} loaded`);
  await live.setViewportSize({ width: 390, height: 844 });
  await live.locator('.treatment-page-hero > img').scrollIntoViewIfNeeded();
  assert.equal(await live.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true);
  await record(live, 'treatment-live-390.png', 'published-treatment-image-mobile', 'View Treatment image on phone', 'Image and booking action fit 390px viewport');
  const referencedId = Number(treatmentUrl.split('/')[3]);
  await page.locator('[name=treatment_hero_image]').selectOption('/assets/studio.jpg');
  await page.locator(`[data-media-delete="${referencedId}"]`).click();
  await page.getByText(/used by saved content, an earlier version/i).waitFor();
  assert.equal((await fetch(origin + treatmentUrl)).status, 200);
  await page.locator('.content-media-feedback').scrollIntoViewIfNeeded();
  await record(page, 'referenced-delete-denied-1280.png', 'referenced-image-protected', 'Try deleting image referenced by published and historical Treatment content', 'Deletion refused with reason; published image remains available');
  await page.locator('.content-media-upload input[type=file]').setInputFiles({ name: 'unsafe.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>') });
  await page.locator('.content-media-upload [name=alt]').fill('Unsafe upload');
  await page.locator('.content-media-upload button[type=submit]').click();
  await page.getByText('Choose a JPG, PNG or WebP image under 10 MB.').waitFor();
  await page.locator('.content-media-feedback').scrollIntoViewIfNeeded();
  await record(page, 'upload-rejected-1280.png', 'invalid-image-rejected', 'Attempt SVG upload', 'Plain-language JPG/PNG/WebP error; draft stays available');
  const tinyBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    return canvas.toDataURL('image/webp').split(',')[1];
  });
  const tinyBytes = Buffer.from(tinyBase64, 'base64');
  const tinySha = createHash('sha256').update(tinyBytes).digest('hex');
  let [[usage]] = await db.query('SELECT COUNT(*) AS count FROM site_media');
  while (Number(usage.count) < 250) {
    const copies = Math.min(Number(usage.count), 250 - Number(usage.count));
    await db.query(`INSERT INTO site_media (name,alt_text,mime_type,width,height,bytes,sha256,data_base64,created_by)
      SELECT CONCAT(name,' copy'),alt_text,'image/webp',1,1,?,?,?,created_by FROM site_media LIMIT ${copies}`,
    [tinyBytes.length, tinySha, tinyBase64]);
    [[usage]] = await db.query('SELECT COUNT(*) AS count FROM site_media');
  }
  assert.equal(Number(usage.count), 250);
  const [[quotaFixture]] = await db.query('SELECT id FROM site_media ORDER BY id DESC LIMIT 1');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-admin-view=content]').click();
  assert.match(await page.locator('.content-media-panel > .content-editor-meta').innerText(), /250 saved images/);
  await page.locator('.content-media-upload input[type=file]').setInputFiles(fileURLToPath(new URL('../public/assets/studio.jpg', import.meta.url)));
  await page.locator('.content-media-upload [name=alt]').fill('Fourth studio image');
  await page.locator('.content-media-upload button[type=submit]').click();
  await page.getByText(/media library is full/i).waitFor();
  await page.locator('.content-media-feedback').scrollIntoViewIfNeeded();
  await record(page, 'upload-quota-1280.png', 'full-library-rejected', 'Attempt upload after filling isolated media table', '250 saved images shown; full-library feedback; no new image saved');
  await page.locator(`[data-media-delete="${quotaFixture.id}"]`).click();
  await page.getByText('Unused image deleted. Space is available for another upload.').waitFor();
  assert.match(await page.locator('.content-media-panel > .content-editor-meta').innerText(), /249 saved images/);
  await page.locator('.content-media-upload button[type=submit]').click();
  await page.getByText('Image saved. Choose it in a page image field, then save your draft.').waitFor();
  assert.match(await page.locator('.content-media-panel > .content-editor-meta').innerText(), /250 saved images/);
  await page.locator('.content-media-feedback').scrollIntoViewIfNeeded();
  await record(page, 'quota-recovered-1280.png', 'library-space-reclaimed', 'Delete one unused image then retry upload', 'Deletion freed a slot; replacement image saved; 250 count shown');
  await db.execute('UPDATE site_media SET data_base64=? WHERE id=?', ['corrupt', Number(treatmentUrl.split('/')[3])]);
  const freshContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const failedMediaPage = await freshContext.newPage();
  await failedMediaPage.goto(origin + '/cupping-therapy', { waitUntil: 'domcontentloaded' });
  await failedMediaPage.locator('.treatment-page-hero > img').scrollIntoViewIfNeeded();
  await failedMediaPage.waitForFunction(() => {
    const image = document.querySelector('.treatment-page-hero > img');
    return image?.complete && image.naturalWidth > 0 && !image.getAttribute('src').startsWith('/api/media/');
  });
  const fallback = await failedMediaPage.locator('.treatment-page-hero > img').evaluate(image => ({ src: image.getAttribute('src'), width: image.naturalWidth, alt: image.alt }));
  assert(fallback.width > 0 && !fallback.src.startsWith('/api/media/'), `Broken media should fall back to built-in image: ${JSON.stringify(fallback)}`);
  assert.equal(await failedMediaPage.locator('.treatment-page-hero .button').isVisible(), true);
  await record(failedMediaPage, 'treatment-fallback-390.png', 'missing-image-fallback', 'Load Treatment after stored image becomes unavailable', JSON.stringify(fallback));
  assert.deepEqual(pageErrors, []);
  await writeFile(new URL('browser-log.json', evidence), JSON.stringify(log, null, 2));
  console.log('Content conditional browser: search, unsaved retention, Treatment preview/live, invalid/quota upload, media fallback passed.');
} finally {
  if (browser) await browser.close();
  app.kill();
  await new Promise(resolve => { if (app.exitCode != null) resolve(); else { app.once('exit', resolve); setTimeout(resolve, 3000); } });
  await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
