const { chromium } = require('playwright');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const results = [];
  const out = __dirname;
  for (const [width, height, scheme] of [[1440, 900, 'light'], [1440, 900, 'dark'], [390, 844, 'light'], [390, 844, 'dark']]) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:4180/', { waitUntil: 'domcontentloaded' });
    const section = page.locator('.team-section');
    await section.evaluate(element => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - (innerWidth < 800 ? 68 : 82)));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, `team-r2-${width}-${scheme}-intro.png`) });
    await page.locator('.team-orbit').scrollIntoViewIfNeeded();
    const ring = page.locator('.team-orbit-ring');
    const state = () => ring.evaluate(element => getComputedStyle(element).animationPlayState);
    const running = await state();
    const orbit = page.locator('.team-orbit');
    await orbit.hover({ position: { x: width === 390 ? 160 : 280, y: 200 } });
    const hovered = await state();
    await page.screenshot({ path: path.join(out, `team-r2-${width}-${scheme}.png`) });
    if (width === 390) await section.screenshot({ path: path.join(out, `team-r2-${width}-${scheme}-section.png`) });
    await page.mouse.move(0, 0);
    await page.locator('.team-orbit-card').first().focus();
    const focused = await state();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const count = await page.locator('.team-orbit-card').count();
    const legend = await page.locator('.team-moment-list li').evaluateAll(items => items.map(item => ({ text: item.textContent.trim(), fontSize: getComputedStyle(item).fontSize, visible: item.getBoundingClientRect().width > 0 })));
    const phaseClearance = width === 390 ? await page.evaluate(() => {
      const ring = document.querySelector('.team-orbit-ring');
      const cards = [...document.querySelectorAll('.team-orbit-card')];
      const orbit = document.querySelector('.team-orbit').getBoundingClientRect();
      const legend = document.querySelector('.team-moment-list').getBoundingClientRect();
      const captionsHidden = cards.every(card => getComputedStyle(card.querySelector('figcaption')).display === 'none');
      const outsideOrbit = legend.top >= orbit.bottom;
      const phases = [0, 19.5, 39, 58.5].map(seconds => {
        ring.style.animationDelay = `-${seconds}s`;
        cards.forEach(card => card.style.animationDelay = `-${seconds}s`);
        return { seconds, captionsHidden, outsideOrbit };
      });
      return phases;
    }) : [];
    results.push({ width, scheme, count, running, hovered, focused, overflow, legend, phaseClearance, errors });
    await context.close();
  }
  const reduced = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await reduced.goto('http://127.0.0.1:4180/', { waitUntil: 'domcontentloaded' });
  await reduced.locator('.team-section').scrollIntoViewIfNeeded();
  results.push({ width: 390, reducedMotion: true, animation: await reduced.locator('.team-orbit-ring').evaluate(element => getComputedStyle(element).animationName) });
  await reduced.screenshot({ path: path.join(out, 'team-r2-390-reduced.png') });
  await reduced.locator('.team-section').screenshot({ path: path.join(out, 'team-r2-390-reduced-section.png') });
  const cms = await browser.newPage({ viewport: { width: 800, height: 700 } });
  await cms.route('**/api/site-content', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { team_title: 'A human hello|at every step.', team_body: 'Updated from the staff workspace.', team_caption_1: 'Your question' } }) }));
  await cms.goto('http://127.0.0.1:4180/', { waitUntil: 'networkidle' });
  await cms.waitForFunction(() => document.querySelector('[data-site-content="team_title"]')?.textContent?.includes('at every step.'), null, { timeout: 10000 }).catch(() => {});
  const cmsTitle = await cms.locator('[data-site-content="team_title"]').innerText();
  const cmsCaption = await cms.locator('[data-site-content="team_caption_1"]').innerText();
  const cmsLegend = await cms.locator('[data-team-legend="1"]').innerText();
  results.push({ cmsTitle, cmsCaption, cmsLegend, cmsBinding: cmsTitle.includes('at every step.') && cmsCaption === 'Your question' && cmsLegend === 'Your question' });
  await cms.close();
  await browser.close();
  console.log(JSON.stringify(results, null, 2));
  if (results.some(row => row.errors?.length || row.overflow || (row.count != null && (row.count !== 5 || row.running !== 'running' || row.hovered !== 'paused' || row.focused !== 'paused')) || (row.reducedMotion && row.animation !== 'none') || (row.cmsBinding === false))) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
