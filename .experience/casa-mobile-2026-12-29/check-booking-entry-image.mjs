import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const origin = process.env.CASA_IMAGE_TEST_ORIGIN || 'https://www.casahijema.com';
const browser = await chromium.launch({ headless: true });
for (const width of [320,390]) for (const path of ['/', '/?booking=open']) {
  const page = await browser.newPage({ viewport: { width, height: 700 }, reducedMotion: 'reduce' });
  await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
  await page.locator('.intro-visual img').waitFor();
  await page.waitForTimeout(300);
  const initial = await page.evaluate(() => {
    const image = document.querySelector('.intro-visual img');
    return { scrollY, introTop: Math.round(image.getBoundingClientRect().top), src: image.getAttribute('src'), dataSrc: image.getAttribute('data-src'), naturalWidth: image.naturalWidth, requested: performance.getEntriesByType('resource').some(x => x.name.includes('treatment-wet.webp')) };
  });
  console.log(JSON.stringify({ width, path, initial }));
  assert.equal(initial.src, null, `${width} ${path}: intro image loaded before visitor scrolled`);
  await page.locator('#about').evaluate(element => element.scrollIntoView());
  await page.waitForFunction(() => document.querySelector('.intro-visual img')?.naturalWidth > 0);
  const after = await page.locator('.intro-visual img').evaluate(image => ({ src: image.getAttribute('src'), naturalWidth: image.naturalWidth }));
  if (width === 390 && path === '/') await page.screenshot({ path: '.experience/casa-mobile-2026-12-29/intro-after-scroll-390.png' });
  console.log(JSON.stringify({ width, path, initial, after }));
  await page.close();
}
await browser.close();
