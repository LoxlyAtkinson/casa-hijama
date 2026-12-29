const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, 'evidence');
const theme = process.env.CASA_TEST_THEME || 'light';
fs.mkdirSync(out, { recursive: true });
const checks = [
  ['home-intro', '/', '#about h2'],
  ['home-treatments', '/', '#treatments h2'],
  ['home-reviews', '/', '.testimonials h2'],
  ['home-products', '/', '.product-teaser h2'],
  ['shop-journey', '/products', '.shop-story h2'],
  ['shop-catalog', '/products', '.catalog-intro h2'],
];
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of (theme === 'dark' ? [[390, 844]] : [[390, 844], [1280, 800]])) {
      const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce' });
      for (const [name, route, heading] of checks) {
        await page.goto('http://127.0.0.1:4187' + route, { waitUntil: 'domcontentloaded' });
        const target = page.locator(heading);
        await target.scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        const state = await target.evaluate(el => ({
          text: el.textContent.replace(/\s+/g, ' ').trim(),
          visible: getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el).opacity) > .8,
          inView: el.getBoundingClientRect().top < innerHeight && el.getBoundingClientRect().bottom > 0,
          sectionEyebrows: el.closest('section')?.querySelectorAll('.eyebrow').length,
          theme: document.documentElement.dataset.theme,
          color: getComputedStyle(el).color,
          background: getComputedStyle(el.closest('section')).backgroundColor,
        }));
        if (!state.visible || !state.inView) throw new Error(`${name}-${width}: heading not visible ${JSON.stringify(state)}`);
        await page.screenshot({ path: path.join(out, `${name}-${width}-${theme}.png`), animations: 'disabled' });
        console.log(JSON.stringify({ name, width, theme, ...state }));
      }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
