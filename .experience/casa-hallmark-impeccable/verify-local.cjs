const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const base = 'http://127.0.0.1:4187';
const out = path.join(__dirname, 'evidence');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[320, 700], [390, 844], [1280, 800]]) {
      for (const theme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce' });
        for (const route of ['/admin', '/super-admin', '/', '/products']) {
          const page = await context.newPage();
          const problems = [];
          page.on('pageerror', error => problems.push(error.message));
          await page.goto(base + route, { waitUntil: 'domcontentloaded' });
          await page.waitForTimeout(900);
          const suffix = `${route === '/' ? 'home' : route.slice(1)}-${width}-${theme}`;
          await page.screenshot({ path: path.join(out, suffix + '.png'), animations: 'disabled' });
          const info = await page.evaluate(() => {
            const input = document.querySelector('input[name=email]');
            const submit = document.querySelector('.admin-login-card button[type=submit]');
            return { title: document.querySelector('h1')?.textContent?.trim(),
              emailBottom: input?.getBoundingClientRect().bottom,
              submitBottom: submit?.getBoundingClientRect().bottom,
              overflow: document.documentElement.scrollWidth > innerWidth + 1,
              viewportHeight: innerHeight };
          });
          if (problems.length) throw new Error(`${suffix}: ${problems.join('; ')}`);
          if (info.overflow) throw new Error(`${suffix}: horizontal overflow`);
          if (route.includes('admin') && width === 320 && info.submitBottom > height) throw new Error(`${suffix}: submit at ${info.submitBottom}`);
          if (route === '/' && info.title !== 'Feel at home.') throw new Error(`${suffix}: hero ${info.title}`);
          if (route.includes('admin') && width === 320) {
            const first = await page.evaluate(() => document.activeElement?.getAttribute('name'));
            if (first !== 'email') throw new Error(`${suffix}: first focus ${first}`);
            await page.keyboard.press('Tab');
            const second = await page.evaluate(() => document.activeElement?.getAttribute('name'));
            if (second !== 'password') throw new Error(`${suffix}: second focus ${second}`);
          }
          console.log(JSON.stringify({ route, width, theme, ...info }));
          await page.close();
        }
        await context.close();
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
