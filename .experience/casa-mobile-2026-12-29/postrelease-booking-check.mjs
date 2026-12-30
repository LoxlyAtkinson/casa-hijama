import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true });
for (const width of [320, 390]) {
  const page = await browser.newPage({ viewport: { width, height: 700 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  try {
    await page.goto('https://www.casahijema.com/?booking=open', { waitUntil: 'domcontentloaded' });
    await page.getByRole('combobox', { name: 'Treatment *' }).selectOption('1');
    await page.getByRole('button', { name: 'Next month' }).click();
    await page.getByRole('button', { name: 'Wednesday, 13 January' }).click();
    const slot = page.getByRole('button', { name: /08:00–09:15, available/ });
    await slot.waitFor();
    const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, dialogWidth: Math.round(document.querySelector('.booking-dialog')?.getBoundingClientRect().width || 0) }));
    assert.ok(layout.scrollWidth <= width, `${width}: page overflow`);
    assert.ok(layout.dialogWidth <= width, `${width}: dialog overflow`);
    console.log(JSON.stringify({ width, exactSlot: true, ...layout }));
  } finally { await Promise.race([page.close(), new Promise(resolve => setTimeout(resolve, 2000))]); }
}
await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 2000))]);
process.exit(0);
