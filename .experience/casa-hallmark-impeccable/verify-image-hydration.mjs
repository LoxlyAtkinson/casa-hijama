import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { safePublicContent } from '../../server/content-cms.mjs';

const db = { query: async () => [[{
  snapshot_json: JSON.stringify({ home_intro_image: '/assets/treatment-wet.png' }),
  review_evidence_json: JSON.stringify({ home_intro_image: true }),
}]] };
const data = await safePublicContent(db);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, reducedMotion: 'reduce' });
  await page.route('**/api/site-content', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) }));
  await page.goto('http://127.0.0.1:4187/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1400);
  const result = await page.evaluate(() => ({
    intro: new URL(document.querySelector('.intro-visual img').src).pathname,
    assets: performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname),
  }));
  assert.equal(result.intro, '/assets/treatment-wet.webp');
  assert(!result.assets.includes('/assets/treatment-wet.png'));
  console.log(JSON.stringify({ intro: result.intro, loadedLegacyPNG: false }));
  await page.close();
} finally { await browser.close(); }
