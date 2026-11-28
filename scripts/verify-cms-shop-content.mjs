import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
const password = process.env.TEST_DB_PASSWORD;
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Use disposable loopback MySQL with TEST_DB_PASSWORD.');
const database = `casa_shop_content_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 6784);
const base = `http://127.0.0.1:${appPort}`;
const cwd = fileURLToPath(new URL('..', import.meta.url));
const evidenceDir = resolve(cwd, '.experience/casa-cms-shop-content/evidence');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
const sourceFiles = ['shared/content-fields.mjs', 'src/expanded-content.js', 'src/content-editor.js', 'src/shop.js', 'src/shop.css', 'src/main.js', 'src/order-payment.js', 'src/order-payment.css', 'server/content-cms.mjs', 'server/media-cms.mjs'];
async function hashSource() { const hash = createHash('sha256'); for (const file of sourceFiles) hash.update(file).update(await readFile(resolve(cwd, file))); return hash.digest('hex'); }
async function hashBuild() { return createHash('sha256').update(await readFile(resolve(cwd, 'dist/index.html'))).digest('hex'); }
const sourceSha256 = await hashSource();
const buildSha256 = await hashBuild();
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const server = spawn(process.execPath, ['server.mjs'], { cwd, env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
  DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: 'owner@example.test', CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('OwnerSecret123!'), CASA_EMAIL_ENABLED: 'false' }, stdio: 'ignore' });
let browser;
let phase = 'startup';
const log = [];
const errors = [];
await mkdir(evidenceDir, { recursive: true });
async function capture(page, route, state, action, expected, actual, file) {
  const viewport = page.viewportSize();
  await page.screenshot({ path: resolve(evidenceDir, file), fullPage: false });
  log.push({ route, state, viewport, sourceRevision: revision, sourceSha256, buildSha256, timestamp: new Date().toISOString(), action, expected, actual, result: 'PASS', screenshot: file });
}
async function fits(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true, 'Page must fit the viewport');
}

try {
  let ready = false;
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      ready = response.ok && (await response.json()).data.database === 'ready';
      if (ready) break;
    } catch { /* Waiting for local server. */ }
    await new Promise(done => setTimeout(done, 250));
  }
  assert(ready, 'Isolated Shop content server did not start');
  const db = await mysql.createConnection({ host, port, database, user: 'root', password });
  try {
    await db.execute("INSERT INTO admin_users (email,password_hash,display_name,role,active,must_change_password) VALUES (?,?,?,'STAFF',1,0)",
      ['shop-staff@example.test', passwordHash('ShopStaffSecret123!'), 'Shop Staff']);
  } finally { await db.end(); }

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
  const admin = await context.newPage();
  admin.on('pageerror', error => errors.push(error.message));
  admin.on('dialog', dialog => dialog.accept());
  phase = 'staff editor';
  await admin.goto(`${base}/admin`, { waitUntil: 'domcontentloaded' });
  await admin.locator('[data-admin-form=login] [name=email]').fill('shop-staff@example.test');
  await admin.locator('[data-admin-form=login] [name=password]').fill('ShopStaffSecret123!');
  await admin.locator('[data-admin-form=login] button[type=submit]').click();
  await admin.locator('[data-admin-view=content]').first().waitFor({ state: 'visible' });
  await admin.locator('.admin-page-heading h1').getByText('Today at Casa.').waitFor();
  await admin.locator('[data-admin-view=content]').first().click();
  const form = admin.locator('.content-editor-form');
  try { await form.locator('[name=shop_hero_lead]').waitFor({ timeout: 10000 }); }
  catch (error) { throw new Error(`Shop editor did not render: ${(await admin.locator('#admin-root').innerText()).slice(0, 1000)}; page errors: ${errors.join('; ')}`, { cause: error }); }
  assert.equal(await form.locator('[name=shop_hero_lead]').inputValue(), 'Wellbeing,');
  assert.equal(await form.locator('[name=shop_intro]').count(), 1);
  const shopFieldset = form.locator('fieldset').filter({ has: admin.locator('[name=shop_hero_lead]') });
  assert.equal(await shopFieldset.locator('[name=shop_intro]').count(), 1, 'Existing Shop intro should be grouped with the new fields');
  await admin.setViewportSize({ width: 390, height: 844 });
  await form.locator('[name=shop_hero_lead]').scrollIntoViewIfNeeded();
  await fits(admin);
  await capture(admin, '/admin', 'shop-fields-phone', 'Open Shop content fields as Staff', 'One Shop fieldset with editable hero and approved image', await shopFieldset.locator('legend').innerText(), 'shop-fields-390.png');
  await admin.setViewportSize({ width: 1280, height: 850 });
  await form.locator('[name=shop_hero_lead]').scrollIntoViewIfNeeded();
  await fits(admin);
  await capture(admin, '/admin', 'shop-fields-desktop', 'Open Shop content fields at desktop width', 'Shop controls and approved image picker are visible', await shopFieldset.locator('legend').innerText(), 'shop-fields-1280.png');
  await form.locator('[name=shop_hero_eyebrow]').fill('THE CASA COLLECTION');
  await form.locator('[name=shop_hero_lead]').fill('Your ritual,');
  await form.locator('[name=shop_hero_emphasis]').fill('your way.');
  await form.locator('[name=shop_hero_body]').fill('Considered oils, botanicals and home rituals, chosen with the Casa team.');
  await form.locator('[name=shop_hero_image]').selectOption('/assets/studio.jpg');
  await form.locator('[name=shop_hero_image_alt]').fill('Cupping vessels and eucalyptus in the Casa studio');
  await form.locator('[name=shop_hero_link]').fill('Explore the edit');
  await form.locator('[name=shop_story_lead]').fill('Discover what feels');
  await form.locator('[name=shop_story_emphasis]').fill('right at home.');
  for (const [index, title, body] of [[1, 'Browse', 'Explore the Casa collection.' ], [2, 'Consider', 'Read each product and save your choices.'], [3, 'Connect', 'Send your request to our team.']]) {
    await form.locator(`[name=shop_story_step_${index}_title]`).fill(title);
    await form.locator(`[name=shop_story_step_${index}_body]`).fill(body);
  }
  await form.locator('[name=shop_catalog_lead]').fill('Choose what');
  await form.locator('[name=shop_catalog_emphasis]').fill('speaks to you.');
  const save = form.locator('button[type=submit]');
  await save.focus();
  await admin.keyboard.press('Enter');
  await admin.getByText('Draft saved. Preview it before publishing.').waitFor();

  const publicContext = await browser.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
  assert.deepEqual(await publicContext.cookies(), [], 'Public browser must begin without Staff session cookies');
  const live = await publicContext.newPage();
  live.on('pageerror', error => errors.push(error.message));
  phase = 'draft isolation';
  await live.goto(`${base}/products`, { waitUntil: 'domcontentloaded' });
  await live.locator('.catalog-hero h1 em').getByText('beyond the studio.').waitFor();
  assert.match(await live.locator('.catalog-hero-art img').getAttribute('src'), /catalog-hero\.png$/);
  const publicBefore = (await (await fetch(`${base}/api/site-content`)).json()).data;
  assert.equal(publicBefore.shop_hero_lead, 'Wellbeing,');

  const preview = await context.newPage();
  preview.on('pageerror', error => errors.push(error.message));
  await preview.goto(`${base}/products?cms-preview=1`, { waitUntil: 'domcontentloaded' });
  await preview.locator('.catalog-hero h1 em').getByText('your way.').waitFor();
  assert.match(await preview.locator('.content-preview-banner').innerText(), /PRIVATE DRAFT PREVIEW/);
  assert.equal(await preview.locator('.catalog-hero .wrap > p').innerText(), 'Considered oils, botanicals and home rituals, chosen with the Casa team.');
  assert.match(await preview.locator('.catalog-hero-art img').getAttribute('src'), /studio\.jpg$/);
  assert.equal(await preview.locator('.catalog-hero-art img').getAttribute('alt'), 'Cupping vessels and eucalyptus in the Casa studio');
  assert.equal((await preview.locator('.shop-hero-link').innerText()).replace(/\s+/g, ' ').trim(), 'Explore the edit ↓');
  await fits(preview);
  await capture(preview, '/products?cms-preview=1', 'shop-hero-draft-desktop', 'Open saved Shop draft preview', 'Private hero copy and approved image replace only the preview', await preview.locator('.catalog-hero h1').innerText(), 'shop-hero-draft-1280.png');
  await preview.locator('.shop-story h2').scrollIntoViewIfNeeded();
  assert.equal(await preview.locator('.shop-story ol li:nth-child(3) p').innerText(), 'Send your request to our team.');
  await capture(preview, '/products?cms-preview=1', 'shop-journey-draft-desktop', 'Scroll to three-step journey', 'Edited heading and all three step descriptions remain ordered', await preview.locator('.shop-story').innerText(), 'shop-journey-draft-1280.png');
  await preview.locator('.catalog-intro h2').scrollIntoViewIfNeeded();
  assert.equal(await preview.locator('.catalog-intro h2 em').innerText(), 'speaks to you.');
  await capture(preview, '/products?cms-preview=1', 'shop-catalogue-draft-desktop', 'Scroll from spotlight into catalogue', 'Edited heading leads into existing product search and safety note', await preview.locator('.catalog-intro').innerText(), 'shop-catalogue-draft-1280.png');
  await preview.setViewportSize({ width: 390, height: 844 });
  await preview.evaluate(() => scrollTo(0, 0));
  await fits(preview);
  await capture(preview, '/products?cms-preview=1', 'shop-hero-draft-phone', 'Open Shop draft at phone width', 'Hero copy, image and draft banner fit without overflow', await preview.locator('.catalog-hero h1').innerText(), 'shop-hero-draft-390.png');
  await preview.locator('.shop-story h2').scrollIntoViewIfNeeded();
  await capture(preview, '/products?cms-preview=1', 'shop-journey-draft-phone', 'Read journey on phone', 'Three-step sequence and next Shop section remain coherent', await preview.locator('.shop-story').innerText(), 'shop-journey-draft-390.png');
  await preview.evaluate(() => { const story = document.querySelector('.shop-story'); scrollTo(0, scrollY + story.getBoundingClientRect().bottom - innerHeight * .56); });
  assert.equal(await preview.locator('.shop-spotlight #shop-spotlight-title').count(), 1);
  await fits(preview);
  await capture(preview, '/products?cms-preview=1', 'shop-journey-spotlight-transition-phone', 'Scroll from third journey step into the featured product', 'The ordered journey ends cleanly above the next section', await preview.locator('.shop-spotlight h2').innerText(), 'shop-journey-spotlight-390.png');
  await preview.locator('.catalog-intro h2').scrollIntoViewIfNeeded();
  await fits(preview);
  await capture(preview, '/products?cms-preview=1', 'shop-catalogue-draft-phone', 'Read catalogue introduction on phone', 'Edited catalogue heading, search and safety note remain readable', await preview.locator('.catalog-intro').innerText(), 'shop-catalogue-draft-390.png');

  phase = 'publish';
  const publish = admin.locator('[data-content-publish]');
  await publish.focus();
  await admin.keyboard.press('Enter');
  await admin.getByText('Content published. The live website now uses this version.').waitFor();
  await live.reload({ waitUntil: 'domcontentloaded' });
  await live.locator('.catalog-hero h1 em').getByText('your way.').waitFor();
  assert.deepEqual(await publicContext.cookies(), [], 'Published visitor must still have no Staff session cookies');
  assert.match(await live.locator('.catalog-hero-art img').getAttribute('src'), /studio\.jpg$/);
  assert.equal(await live.locator('.catalog-hero-art img').getAttribute('alt'), 'Cupping vessels and eucalyptus in the Casa studio');
  assert.equal((await (await fetch(`${base}/api/site-content`)).json()).data.shop_hero_lead, 'Your ritual,');
  await capture(live, '/products', 'shop-published-unsigned-desktop', 'Publish saved Shop draft by keyboard, then visit from cookie-free context', 'Unsigned visitor sees new hero and approved image', await live.locator('.catalog-hero h1').innerText(), 'shop-published-1280.png');

  phase = 'public content API failure';
  const apiFailure = await publicContext.newPage();
  apiFailure.on('pageerror', error => errors.push(error.message));
  await apiFailure.setViewportSize({ width: 390, height: 844 });
  await apiFailure.route('**/api/site-content', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"SITE_CONTENT_UNAVAILABLE"}' }));
  const failedContentResponse = apiFailure.waitForResponse(response => response.url().endsWith('/api/site-content') && response.status() === 503);
  await apiFailure.goto(`${base}/products`, { waitUntil: 'domcontentloaded' });
  await apiFailure.locator('.catalog-hero h1 em').getByText('beyond the studio.').waitFor();
  await failedContentResponse;
  assert.equal(await apiFailure.locator('.catalog-hero .wrap > p').innerText(), 'Sunnah-inspired oils, herbs, ZamZam water and holistic essentials to support your daily ritual. Explore the collection, then ask our team about availability via WhatsApp.');
  assert.equal((await (await fetch(`${base}/api/site-content`)).json()).data.shop_hero_lead, 'Your ritual,', 'Actual published version must differ from fallback');
  await fits(apiFailure);
  await capture(apiFailure, '/products', 'shop-content-api-failure-phone', 'Load Shop while custom content is published but the public content API returns 503', 'Source Shop copy and shopping controls remain usable despite missing current content', await apiFailure.locator('.catalog-hero h1').innerText(), 'shop-api-failure-390.png');

  phase = 'rollback';
  const restore = admin.locator('[data-content-rollback]').first();
  await restore.focus();
  await admin.keyboard.press('Enter');
  await admin.getByText(/restored and published/).waitFor();
  await live.reload({ waitUntil: 'domcontentloaded' });
  await live.locator('.catalog-hero h1 em').getByText('beyond the studio.').waitFor();
  assert.match(await live.locator('.catalog-hero-art img').getAttribute('src'), /catalog-hero\.png$/);
  assert.equal(await live.locator('.catalog-hero-art img').getAttribute('alt'), 'Amber wellness jars and botanicals on pale stone');
  assert.equal((await (await fetch(`${base}/api/site-content`)).json()).data.shop_hero_lead, 'Wellbeing,');
  await capture(live, '/products', 'shop-restored-desktop', 'Restore initial published version by keyboard', 'Unsigned visitor sees prior Shop copy and image', await live.locator('.catalog-hero h1').innerText(), 'shop-restored-1280.png');

  phase = 'unsigned preview recovery';
  await publicContext.setDefaultTimeout(10000);
  const unsigned = await publicContext.newPage();
  await unsigned.setViewportSize({ width: 390, height: 844 });
  unsigned.on('pageerror', error => errors.push(error.message));
  await unsigned.goto(`${base}/products?cms-preview=1`, { waitUntil: 'domcontentloaded' });
  await unsigned.locator('.content-preview-banner--error').waitFor();
  await unsigned.locator('.catalog-hero h1 em').getByText('beyond the studio.').waitFor();
  await fits(unsigned);
  await capture(unsigned, '/products?cms-preview=1', 'shop-unsigned-preview-phone', 'Open preview link without signing in', 'Published copy and preview-unavailable guidance appear', await unsigned.locator('.content-preview-banner').innerText(), 'shop-unsigned-preview-390.png');

  phase = 'uploaded hero media failure';
  const webpBase64 = await admin.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 16; const pen = canvas.getContext('2d'); pen.fillStyle = '#638078'; pen.fillRect(0, 0, 16, 16); return canvas.toDataURL('image/webp').split(',')[1]; });
  const upload = admin.locator('.content-media-upload');
  await upload.locator('[name=image]').setInputFiles({ name: 'shop-media-fallback.webp', mimeType: 'image/webp', buffer: Buffer.from(webpBase64, 'base64') });
  await upload.locator('[name=alt]').fill('Test studio media swatch');
  await upload.locator('button[type=submit]').click();
  await admin.getByText('Image saved. Choose it in a page image field, then save your draft.').waitFor();
  const mediaOption = admin.locator('.content-editor-form [name=shop_hero_image] option').filter({ hasText: 'shop-media-fallback.webp' });
  const mediaUrl = await mediaOption.getAttribute('value');
  assert.match(mediaUrl, /^\/api\/media\/[1-9]\d*\/[a-f0-9]{64}\.webp$/);
  await admin.locator('.content-editor-form [name=shop_hero_image]').selectOption(mediaUrl);
  await admin.locator('.content-editor-form button[type=submit]').focus();
  await admin.keyboard.press('Enter');
  await admin.getByText('Draft saved. Preview it before publishing.').waitFor();
  await admin.locator('[data-content-publish]').focus();
  await admin.keyboard.press('Enter');
  await admin.getByText('Content published. The live website now uses this version.').waitFor();
  assert.equal((await (await fetch(`${base}/api/site-content`)).json()).data.shop_hero_image, mediaUrl, 'Uploaded image must be the actual published source before simulating its failure');
  const mediaFailureContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  assert.deepEqual(await mediaFailureContext.cookies(), []);
  await mediaFailureContext.route('**/api/media/**', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'Image unavailable' }));
  const mediaFailure = await mediaFailureContext.newPage();
  mediaFailure.on('pageerror', error => errors.push(error.message));
  const failedMediaResponse = mediaFailure.waitForResponse(response => response.url().includes('/api/media/') && response.status() === 404);
  await mediaFailure.goto(`${base}/products`, { waitUntil: 'domcontentloaded' });
  await failedMediaResponse;
  await mediaFailure.waitForFunction(() => document.querySelector('.catalog-hero-art img')?.getAttribute('src') === '/assets/catalog-hero.png');
  assert.equal(await mediaFailure.locator('.catalog-hero-art img').getAttribute('alt'), 'Amber wellness jars and botanicals on pale stone');
  await fits(mediaFailure);
  await capture(mediaFailure, '/products', 'shop-uploaded-media-failure-phone', 'Load a published uploaded Shop image when its media request returns 404', 'Approved built-in image and accurate alt text replace the missing upload', await mediaFailure.locator('.catalog-hero-art img').getAttribute('src'), 'shop-media-failure-390.png');
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('; ')}`);
  assert.equal(await hashSource(), sourceSha256, 'Relevant source changed during browser capture; rebuild and recapture');
  assert.equal(await hashBuild(), buildSha256, 'Production bundle changed during browser capture; recapture against a stable build');
  await writeFile(resolve(evidenceDir, 'browser-log.json'), JSON.stringify(log, null, 2));
  console.log(`Shop content CMS PASS: ${log.length} draft, preview, publish, restore and fallback browser observations.`);
} catch (error) {
  await writeFile(resolve(evidenceDir, 'failure.json'), JSON.stringify({ phase, message: error.message, stack: error.stack, log }, null, 2));
  throw error;
} finally {
  if (browser) await browser.close();
  server.kill();
  await root.query(`DROP DATABASE \`${database}\``);
  await root.end();
}
