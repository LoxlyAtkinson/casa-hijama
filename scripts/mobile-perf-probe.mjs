import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
for (const width of [320, 390]) for (const route of process.env.HOME_ONLY ? ['/'] : ['/', '/admin']) {
  for (let run = 0; run < 3; run++) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    if (process.env.THROTTLE) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: 200000, uploadThroughput: 200000 });
    }
    await page.route('**/*', async route => {
      await new Promise(resolve => setTimeout(resolve, 150));
      await route.continue();
    });
    await page.addInitScript(() => {
      window.__lcp = 0;
      new PerformanceObserver(list => { for (const e of list.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    });
    const started = Date.now();
    await page.goto('http://127.0.0.1:4179' + route, { waitUntil: 'networkidle' });
    const loaded = Date.now() - started;
    const result = await page.evaluate(() => ({
      lcp: window.__lcp,
      transfer: performance.getEntriesByType('resource').reduce((n, e) => n + e.transferSize, 0),
      requests: performance.getEntriesByType('resource').map(e => ({ name: new URL(e.name).pathname, bytes: e.transferSize, duration: Math.round(e.duration) })),
      text: document.body.innerText.slice(0, 100),
    }));
    const target = route === '/' ? page.locator('.hero-actions a').first() : page.locator('input').first();
    const actionStart = Date.now();
    if (route === '/') await target.click();
    else await target.waitFor({ state: 'visible' });
    const action = Date.now() - actionStart;
    console.log(JSON.stringify({ width, route, run, loaded, action, ...result }));
    await context.close();
  }
}
await browser.close();
