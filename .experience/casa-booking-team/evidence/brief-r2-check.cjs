const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  for (const [width, height, scheme, reduced] of [[1440, 900, 'light', false], [1440, 900, 'dark', false], [390, 844, 'light', false], [390, 844, 'dark', false], [390, 844, 'light', true]]) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:4180/#book', { waitUntil: 'networkidle' });
    const ring = page.locator('.team-orbit-ring');
    const initial = await ring.evaluate(e => ({ name: getComputedStyle(e).animationName, play: getComputedStyle(e).animationPlayState }));
    if (!reduced) {
      await page.locator('.team-orbit').hover({ position: { x: 100, y: 100 } });
      initial.hover = await ring.evaluate(e => getComputedStyle(e).animationPlayState);
      await page.mouse.move(0, 0);
      await page.locator('.team-orbit-card').first().focus();
      initial.focus = await ring.evaluate(e => getComputedStyle(e).animationPlayState);
    }
    const text = await page.locator('#book').innerText();
    const inputs = await page.locator('#book input, #book select, #book button').evaluateAll(els => els.map(e => ({ tag: e.tagName, type: e.type, text: (e.innerText || e.value || '').trim().slice(0, 60), disabled: e.disabled, aria: e.getAttribute('aria-label') })).slice(0, 55));
    rows.push({ width, scheme, reduced, url: page.url(), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), portraitCount: await page.locator('.team-orbit-card').count(), orbit: initial, bookingText: text.slice(0, 2400), controls: width === 390 && scheme === 'light' && !reduced ? inputs : undefined, errors });
    await context.close();
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  const page = await context.newPage();
  const api = [];
  page.on('response', response => { if (response.url().includes('/api/')) api.push({ url: response.url(), status: response.status() }); });
  await page.goto('http://127.0.0.1:4180/#book', { waitUntil: 'networkidle' });
  await page.locator('#book select').first().selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Sunday, 29 November' }).click();
  await page.waitForTimeout(600);
  const selectedText = await page.locator('#book').innerText();
  const selectedControls = await page.locator('#book button').evaluateAll(els => els.filter(e => /^(\d{1,2}:\d{2})$/.test(e.innerText.trim())).map(e => ({ text: e.innerText.trim(), pressed: e.getAttribute('aria-pressed') })));
  if (selectedControls.length) await page.getByRole('button', { name: selectedControls[0].text, exact: true }).click();
  const selectedTimeText = await page.locator('#book').innerText();
  await page.getByRole('button', { name: 'Next month' }).click();
  const monthText = await page.locator('#book').innerText();
  rows.push({ flow: 'select-treatment-date-time-next-month', selectedText: selectedText.slice(0, 1900), selectedControls: selectedControls.slice(0, 5), selectedTimeText: selectedTimeText.slice(0, 1900), month: monthText.match(/(?:November|December|January) 2026/)?.[0], api });
  await context.close();
  await browser.close();
  console.log(JSON.stringify(rows, null, 2));
})().catch(e => { console.error(e); process.exitCode = 1; });
