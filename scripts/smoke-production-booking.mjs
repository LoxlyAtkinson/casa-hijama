import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origin = 'https://casahijema.com';
const evidence = new URL('../.experience/casa-booking-setup/evidence/production/', import.meta.url);
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    const response = await page.goto(`${origin}/?booking=open`, { waitUntil: 'domcontentloaded' });
    assert.equal(response?.status(), 200);
    await page.locator('#booking-dialog').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length > 1);
    assert.equal(await page.locator('#booking-form [name=date]').isDisabled(), true);
    assert.equal(await page.locator('#booking-form [name=email]').getAttribute('required'), '');
    await page.locator('#booking-form [name=treatment]').selectOption({ index: 1 });
    assert.equal(await page.locator('#booking-form [name=date]').isEnabled(), true);
    const options = await page.evaluate(async () => (await (await fetch('/api/booking/options')).json()).data);
    assert.equal(options.enabled, false, 'Production booking must remain off until Casa saves its own hours and enables it.');
    await page.locator('.booking-dialog-main').evaluate(element => { element.scrollTop = 0; });
    await page.screenshot({ path: fileURLToPath(new URL(`booking-${width}.png`, evidence)) });
    await page.close();
  }
  const admin = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const response = await admin.goto(`${origin}/super-admin`, { waitUntil: 'domcontentloaded' });
  assert.equal(response?.status(), 200);
  await admin.locator('.admin-login-wrap').waitFor({ state: 'visible' });
  await admin.screenshot({ path: fileURLToPath(new URL('admin-login-390.png', evidence)) });
  await admin.close();
  process.stdout.write('Production read-only booking and admin entry smoke passed at 1440/390.\n');
} finally {
  await browser.close();
}
