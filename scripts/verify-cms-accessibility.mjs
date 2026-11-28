import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../server/api-utils.mjs';

const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
const password = process.env.TEST_DB_PASSWORD;
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Use disposable loopback MySQL with TEST_DB_PASSWORD.');
const database = `casa_a11y_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const appPort = Number(process.env.TEST_APP_PORT || 4499);
const base = `http://127.0.0.1:${appPort}`;
const cwd = fileURLToPath(new URL('..', import.meta.url));
const evidence = resolve(cwd, '.experience/casa-cms-accessibility/evidence');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
const adminSourceHash = createHash('sha256').update(await readFile(resolve(cwd, 'src/admin.js'))).digest('hex');
const buildHash = createHash('sha256').update(await readFile(resolve(cwd, 'dist/index.html'))).digest('hex');
const sourceFiles = ['src/admin.js', 'src/admin.css', 'src/booking.js', 'src/booking.css', 'src/content-editor.js', 'src/content-editor.css',
  'src/whatsapp-enquiry.js', 'src/whatsapp-enquiry.css', 'server/admin-api.mjs', 'server/booking-admin.mjs', 'server/notifications.mjs'];
const assetFiles = (await readdir(resolve(cwd, 'dist/assets'))).filter(name => /\.(js|css)$/.test(name)).map(name => `dist/assets/${name}`);
const sourceHashes = Object.fromEntries(await Promise.all([...sourceFiles, 'dist/index.html', ...assetFiles].map(async file =>
  [file, createHash('sha256').update(await readFile(resolve(cwd, file))).digest('hex')])));
const futureDate = (() => { const value = new Date(); value.setUTCDate(value.getUTCDate() + 8);
  while (value.getUTCDay() === 0) value.setUTCDate(value.getUTCDate() + 1); return value.toISOString().slice(0, 10); })();
const futureWeekday = new Date(`${futureDate}T00:00:00Z`).getUTCDay();
const email = 'accessibility-owner@example.test';
const secret = 'AccessibilityOwner123!';
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const app = spawn(process.execPath, ['server.mjs'], { cwd, env: { ...process.env,
  PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password,
  CMS_BOOTSTRAP_EMAIL: email, CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash(secret), CASA_EMAIL_ENABLED: 'false',
}, stdio: 'ignore' });
let browser;
let db;
let phase = 'startup';
const observations = [];
const pageErrors = [];
await mkdir(evidence, { recursive: true });
async function capture(page, state, action, expected, actual, filename) {
  const viewport = page.viewportSize();
  await page.screenshot({ path: resolve(evidence, filename), fullPage: false });
  observations.push({ route: new URL(page.url()).pathname, state, viewport, sourceRevision: revision,
    adminSourceSha256: adminSourceHash, buildSha256: buildHash, sourceHashes,
    timestamp: new Date().toISOString(), action, expected, actual, result: 'PASS', screenshot: filename });
}
async function checkLayout(page, label) {
  const geometry = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth, focus: document.activeElement?.outerHTML?.slice(0, 200) || '' }));
  assert(geometry.scrollWidth <= geometry.width + 1, `${label} page overflow: ${JSON.stringify(geometry)}`);
  return geometry;
}
async function checkContained(page, selector, label) {
  const geometry = await page.locator(selector).evaluate(el => {
    const box = el.getBoundingClientRect();
    const controls = [...el.querySelectorAll('input,select,textarea,button,a')].filter(node => node.getClientRects().length).map(node => {
      const rect = node.getBoundingClientRect();
      return { name: node.getAttribute('name') || node.textContent?.trim().slice(0, 30), left: rect.left, right: rect.right };
    });
    return { left: box.left, right: box.right, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth,
      escapedControls: controls.filter(control => control.left < -1 || control.right > innerWidth + 1) };
  });
  assert(geometry.left >= -1 && geometry.right <= page.viewportSize().width + 1 && geometry.scrollWidth <= geometry.clientWidth + 1
    && geometry.escapedControls.length === 0, `${label} lower container clips: ${JSON.stringify(geometry)}`);
  return geometry;
}
async function assertFocusVisible(page, locator, label) {
  await page.keyboard.press('Tab');
  await locator.focus();
  const style = await locator.evaluate(el => { const s = getComputedStyle(el); return { outlineWidth: s.outlineWidth, outlineStyle: s.outlineStyle, boxShadow: s.boxShadow }; });
  assert(Number.parseFloat(style.outlineWidth) >= 2 && style.outlineStyle !== 'none' || style.boxShadow !== 'none', `${label} lacks visible focus: ${JSON.stringify(style)}`);
  return style;
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 160; attempt += 1) {
    try { const response = await fetch(`${base}/api/health`); if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; } }
    catch { /* App starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Isolated CMS server did not become ready.');
  db = await mysql.createConnection({ host, port, user: 'root', password, database });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => localStorage.setItem('casa-theme', 'light'));
  const admin = await context.newPage();
  admin.on('pageerror', error => pageErrors.push(`admin: ${error.message}`));
  phase = 'admin entry';
  await admin.goto(`${base}/super-admin`, { waitUntil: 'domcontentloaded' });
  await admin.locator('[data-admin-form=login] input[name=email]').fill(email);
  await admin.locator('[data-admin-form=login] input[name=password]').fill(secret);
  await admin.locator('[data-admin-form=login] button[type=submit]').press('Enter');
  await admin.locator('.admin-shell').waitFor();
  await capture(admin, 'admin-overview', 'Sign in with Enter', 'Admin overview and keyboard navigation appear',
    `Overview shown; ${await admin.locator('.admin-nav-item').count()} navigation controls`, 'admin-overview-1280.png');
  for (const [view, heading] of [['availability', /Booking setup/i], ['bookings', /Upcoming care/i], ['content', /Content studio/i], ['notifications', /Notifications/i]]) {
    phase = `admin ${view}`;
    const nav = admin.locator(`.admin-sidebar nav [data-admin-view=${view}]`);
    const focusStyle = await assertFocusVisible(admin, nav, `${view} navigation`);
    await nav.press('Enter');
    await admin.locator('.admin-page-heading h1').getByText(heading).waitFor();
    const activeAfterNavigation = await admin.evaluate(() => ({ tag: document.activeElement?.tagName, view: document.activeElement?.getAttribute('data-admin-view'),
      heading: document.activeElement?.classList?.contains('admin-page-heading') || document.activeElement?.closest?.('.admin-page-heading') != null }));
    assert(activeAfterNavigation.view === view || activeAfterNavigation.heading,
      `${view} navigation lost keyboard focus after rerender: ${JSON.stringify(activeAfterNavigation)}`);
    assert.equal(await nav.getAttribute('aria-current'), 'page');
    const desktop = await checkLayout(admin, `${view} desktop`);
    await capture(admin, `${view}-desktop-keyboard`, 'Focus section navigation and press Enter', 'Heading and current section appear with visible keyboard focus',
      `Heading ${await admin.locator('.admin-page-heading h1').innerText()}; focus=${JSON.stringify(focusStyle)}; width=${desktop.scrollWidth}`, `${view}-1280.png`);
    await admin.setViewportSize({ width: 390, height: 844 });
    const phone = await checkLayout(admin, `${view} phone`);
    await capture(admin, `${view}-phone`, 'Resize to 390 CSS px', 'Section remains readable without page overflow',
      `width=${phone.width}; scrollWidth=${phone.scrollWidth}`, `${view}-390.png`);
    const lowerSelector = { availability: '.admin-live-panel', bookings: '.admin-record-list .admin-record:first-child', content: '.content-media-panel', notifications: '.admin-email-test' }[view];
    await admin.locator(lowerSelector).scrollIntoViewIfNeeded();
    const lower = await checkContained(admin, lowerSelector, `${view} lower phone`);
    await capture(admin, `${view}-lower-phone`, 'Scroll to lower section controls at 390 CSS px',
      'Lower panel and interactive controls fit the viewport without clipping or internal overflow',
      `bounds=${lower.left.toFixed(0)}..${lower.right.toFixed(0)}; scroll=${lower.scrollWidth}/${lower.clientWidth}`, `${view}-lower-390.png`);
    if (view === 'availability') {
      const duration = admin.locator('form[data-admin-form=service]').first().locator('[name=durationMinutes]');
      await assertFocusVisible(admin, duration, 'Treatment duration');
      const original = await duration.inputValue();
      const changed = original === '45' ? '60' : '45';
      await duration.press('ControlOrMeta+A');
      await admin.keyboard.type(changed);
      const save = admin.locator('form[data-admin-form=service]').first().getByRole('button', { name: 'Save treatment' });
      await assertFocusVisible(admin, save, 'Save treatment');
      await admin.keyboard.press('Enter');
      await admin.locator('.admin-feedback').getByText(/Treatment saved/).waitFor();
      await capture(admin, 'availability-keyboard-save', 'Edit and save treatment length using keyboard',
        'Changed duration and save feedback appear', `Duration ${original}→${changed}; treatment saved feedback visible`, 'availability-keyboard-save-390.png');
      const weekly = admin.locator('form[data-admin-form=weekly-hours]');
      const row = weekly.locator(`.admin-setup-day[data-day-index="${futureWeekday}"]`);
      await row.locator(`[name="day-${futureWeekday}"]`).check();
      await row.locator('[data-window-start]').fill('09:00');
      await row.locator('[data-window-end]').fill('17:00');
      await weekly.getByRole('button', { name: /Save weekly hours/ }).press('Enter');
      await weekly.locator('.admin-section-state').getByText('Weekly hours saved').waitFor();
      await admin.reload({ waitUntil: 'domcontentloaded' });
      await admin.locator('.admin-sidebar nav [data-admin-view=availability]').press('Enter');
      await admin.locator('form[data-admin-form=service]').first().locator('[name=durationMinutes]').waitFor();
      assert.equal(await admin.locator('form[data-admin-form=service]').first().locator('[name=durationMinutes]').inputValue(), changed);
      assert(await admin.locator(`.admin-setup-day[data-day-index="${futureWeekday}"] [name="day-${futureWeekday}"]`).isChecked());
      await admin.locator('form[data-admin-form=service]').first().scrollIntoViewIfNeeded();
      await capture(admin, 'availability-persisted-phone', 'Reload Booking setup after changed treatment and hours save',
        'Changed duration and opening hours survive reload', `duration=${changed}; weekday ${futureWeekday} open`, 'availability-persisted-390.png');
      const [[serviceRow]] = await db.query('SELECT id,name,duration_minutes,buffer_minutes FROM services ORDER BY id LIMIT 1');
      const [[therapistRow]] = await db.query('SELECT id,name FROM therapists ORDER BY id LIMIT 1');
      assert(serviceRow && therapistRow);
      const [inserted] = await db.execute(`INSERT INTO bookings
        (request_id,reference,customer_name,customer_phone,customer_email,service_id,service_name,therapist_id,therapist_name,booking_date,start_minute,end_minute)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [randomUUID(), 'CHB-A11Y-0001', 'Keyboard Guest', '0712345678', 'keyboard-guest@example.test',
        serviceRow.id, serviceRow.name, therapistRow.id, therapistRow.name, futureDate, 540, 540 + Number(serviceRow.duration_minutes) + Number(serviceRow.buffer_minutes)]);
      for (let index = 36; index < 36 + (Number(serviceRow.duration_minutes) + Number(serviceRow.buffer_minutes)) / 15; index += 1)
        await db.execute('INSERT INTO booking_slots (therapist_id,booking_date,slot_index,booking_id) VALUES (?,?,?,?)', [therapistRow.id, futureDate, index, inserted.insertId]);
      await db.execute(`INSERT INTO notification_outbox
        (booking_id,logical_key,event_type,recipient_role,recipient_email,schedule_version,snapshot_json,status,due_at,next_attempt_at,last_error_code)
        VALUES (?,?,?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP(),?)`,
      [inserted.insertId, `a11y-failed:${inserted.insertId}`, 'REQUEST', 'STAFF', 'staff@example.test', 1,
        JSON.stringify({ reference: 'CHB-A11Y-0001', bookingId: inserted.insertId, name: 'Keyboard Guest',
          service: serviceRow.name, date: futureDate, time: '09:00', submittedAt: new Date().toISOString() }),
        'FAILED', 'FIXTURE_GATEWAY_REJECTED']);
      const [[notificationRow]] = await db.query('SELECT id FROM notification_outbox WHERE booking_id=?', [inserted.insertId]);
      globalThis.__a11yFixture = { bookingId: inserted.insertId, notificationId: notificationRow.id, duration: Number(serviceRow.duration_minutes) };
    }
    if (view === 'bookings') {
      const record = admin.locator('.admin-record').filter({ hasText: 'CHB-A11Y-0001' });
      const status = record.locator('form[data-admin-form=booking] [name=status]');
      await assertFocusVisible(admin, status, 'Appointment status');
      await status.press('Home'); await status.press('ArrowDown');
      assert.equal(await status.inputValue(), 'CONFIRMED');
      await record.locator('form[data-admin-form=booking] button[type=submit]').press('Enter');
      await record.locator('.admin-status').getByText('CONFIRMED').waitFor();
      await capture(admin, 'booking-confirmed-phone', 'Choose Confirm and submit appointment by keyboard',
        'Record status and feedback become Confirmed', 'CONFIRMED visible on synthetic appointment', 'booking-confirmed-390.png');
      const summary = record.locator('.admin-reschedule summary');
      await assertFocusVisible(admin, summary, 'Edit appointment summary');
      await summary.press('Enter');
      const time = record.locator('form[data-admin-form=booking-schedule] [name=time]');
      await assertFocusVisible(admin, time, 'New appointment time');
      await time.press('ControlOrMeta+A'); await admin.keyboard.type('11:00');
      if (await time.inputValue() !== '11:00') await time.fill('11:00');
      await record.locator('form[data-admin-form=booking-schedule] button[type=submit]').press('Enter');
      await record.locator('.admin-status').getByText('REQUESTED').waitFor();
      assert.match(await record.innerText(), /11:00/);
      await record.scrollIntoViewIfNeeded();
      await capture(admin, 'booking-rescheduled-phone', 'Open details and reschedule synthetic appointment to 11:00',
        'Record returns to Requested and shows new time', 'REQUESTED and 11:00 visible', 'booking-rescheduled-390.png');
    }
    if (view === 'content') {
      const search = admin.locator('.content-media-search input');
      await assertFocusVisible(admin, search, 'Media search');
      await admin.keyboard.type('no-such-image');
      await admin.locator('.content-media-empty:visible').waitFor();
      await capture(admin, 'content-keyboard-no-match', 'Type an unmatched image search by keyboard',
        'No-result message is visible', 'No saved images match this search', 'content-search-empty-390.png');
      await search.press('ControlOrMeta+A');
      await search.press('Backspace');
      assert(await admin.locator('.content-media-empty').isHidden(), 'Clearing search should recover image list.');
      const title = admin.locator('.content-editor-form [name=home_hero_title]');
      const originalTitle = await title.inputValue();
      await assertFocusVisible(admin, title, 'Home draft title');
      await title.press('ControlOrMeta+A'); await admin.keyboard.type('A quiet place for your care.');
      assert(await admin.locator('[data-content-publish]').isDisabled(), 'Unsaved draft must not be publishable.');
      await admin.locator('.content-editor-form button[type=submit]').press('Enter');
      await admin.getByText('Draft saved. Preview it before publishing.').waitFor();
      await admin.locator('.content-editor-actions').scrollIntoViewIfNeeded();
      await checkContained(admin, '.content-editor-actions', 'Draft actions phone');
      await capture(admin, 'content-draft-saved-phone', 'Save changed Home title by keyboard',
        'Draft saved feedback, preview and publish actions visible', 'Draft saved; preview available', 'content-draft-saved-390.png');
      const [preview] = await Promise.all([context.waitForEvent('page'), admin.getByRole('link', { name: /Preview Home/ }).press('Enter')]);
      await preview.locator('.hero-copy h1').getByText('A quiet place for your care.').waitFor();
      await preview.setViewportSize({ width: 390, height: 844 });
      await capture(preview, 'content-private-preview-phone', 'Open private Home preview with Enter',
        'Saved draft title is visible only in preview', 'A quiet place for your care. visible', 'content-preview-390.png');
      const livePage = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      await livePage.goto(base, { waitUntil: 'domcontentloaded' });
      assert.notEqual(await livePage.locator('.hero-copy h1').innerText(), 'A quiet place for your care.');
      admin.once('dialog', dialog => dialog.accept());
      await admin.locator('[data-content-publish]').press('Enter');
      await admin.getByText('Content published. The live website now uses this version.').waitFor();
      await livePage.reload({ waitUntil: 'domcontentloaded' });
      await livePage.locator('.hero-copy h1').getByText('A quiet place for your care.').waitFor();
      await capture(livePage, 'content-published-phone', 'Publish saved draft with Enter, then reload public Home',
        'Public Home shows new title only after publish', 'A quiet place for your care. visible live', 'content-published-390.png');
      await admin.locator('.content-version-list').scrollIntoViewIfNeeded();
      await checkContained(admin, '.content-version-list', 'Version history phone');
      await capture(admin, 'content-version-history-phone', 'Review earlier content version at 390 CSS px',
        'Current version and Restore action remain readable', 'Version history visible', 'content-versions-390.png');
      const restore = admin.locator('[data-content-rollback]').first();
      await assertFocusVisible(admin, restore, 'Restore earlier content version');
      admin.once('dialog', dialog => dialog.accept());
      await restore.press('Enter');
      await admin.getByText(/restored and published/).waitFor();
      await livePage.reload({ waitUntil: 'domcontentloaded' });
      if (originalTitle) await livePage.locator('.hero-copy h1').getByText(originalTitle).waitFor();
      else assert.notEqual(await livePage.locator('.hero-copy h1').innerText(), 'A quiet place for your care.');
      await capture(admin, 'content-version-restored-phone', 'Restore prior content version with Enter',
        'Earlier public title returns and editor confirms restore', 'Version restored and published', 'content-restored-390.png');
      await preview.close(); await livePage.close();
    }
    if (view === 'notifications') {
      const failedRecord = admin.locator('.admin-notification-record').filter({ hasText: `EMAIL JOB ${globalThis.__a11yFixture.notificationId} ` });
      await failedRecord.waitFor();
      await failedRecord.scrollIntoViewIfNeeded();
      await checkContained(admin, '.admin-notification-record:last-child', 'Failed notification phone');
      await capture(admin, 'notification-failed-phone', 'Review a synthetic failed request email',
        'Failed status, linked appointment and historical request reissue action visible', 'FAILED job shown with fixture-only recipient', 'notification-failed-390.png');
      const linked = failedRecord.getByRole('button', { name: /View linked appointment/ });
      await assertFocusVisible(admin, linked, 'Linked appointment review');
      await linked.press('Enter');
      await failedRecord.locator('.admin-notification-booking-detail').getByText(/CHB-A11Y-0001/).waitFor();
      await capture(admin, 'notification-linked-phone', 'Review linked appointment before reissue',
        'Current appointment details are visible', 'Linked synthetic booking reference visible', 'notification-linked-390.png');
      const reissue = failedRecord.getByRole('button', { name: /Reissue email/ });
      await assertFocusVisible(admin, reissue, 'Reissue failed email');
      await reissue.press('Enter');
      await admin.getByText('An audited email reissue was queued.', { exact: false }).waitFor();
      const [[oldJob]] = await db.query('SELECT status FROM notification_outbox WHERE id=?', [globalThis.__a11yFixture.notificationId]);
      const [[newJob]] = await db.query('SELECT status FROM notification_outbox WHERE logical_key LIKE ?', [`a11y-failed:${globalThis.__a11yFixture.bookingId}:reissue:%`]);
      assert.equal(oldJob.status, 'SKIPPED'); assert.equal(newJob.status, 'PENDING');
      await capture(admin, 'notification-reissued-phone', 'Press Enter to queue historical failed request email with worker off',
        'Audited queued feedback; original skipped, historical job pending and no external send',
        `old=${oldJob.status}; new=${newJob.status}`, 'notification-reissued-390.png');
      const form = admin.locator('form[data-admin-form=notification-test-send]');
      const recipient = form.locator('[name=recipient]');
      await assertFocusVisible(admin, recipient, 'Notification test recipient');
      await admin.keyboard.type('synthetic@example.test');
      const consent = form.locator('[name=acknowledgeExternalSend]');
      await assertFocusVisible(admin, consent, 'Notification consent');
      await admin.keyboard.press('Space');
      assert(await consent.isChecked());
      const send = form.getByRole('button', { name: /Send test email/ });
      await assertFocusVisible(admin, send, 'Notification test action');
      await admin.keyboard.press('Enter');
      await form.locator('.admin-section-feedback:visible').waitFor();
      await capture(admin, 'notifications-keyboard-error', 'Submit synthetic test recipient with Enter while gateway is off',
        'Safe inline error and recovery controls remain available; no message sent',
        await form.locator('.admin-section-feedback').innerText(), 'notifications-keyboard-error-390.png');
      await admin.locator('.admin-sidebar nav [data-admin-view=bookings]').press('Enter');
      await admin.locator('.admin-page-heading h1').getByText(/Upcoming care/).waitFor();
      const moved = admin.locator('.admin-record').filter({ hasText: 'CHB-A11Y-0001' });
      const cancelStatus = moved.locator('form[data-admin-form=booking] [name=status]');
      await assertFocusVisible(admin, cancelStatus, 'Cancel appointment status');
      await cancelStatus.press('End');
      assert.equal(await cancelStatus.inputValue(), 'CANCELLED');
      await moved.locator('form[data-admin-form=booking] button[type=submit]').press('Enter');
      await moved.locator('.admin-status').getByText('CANCELLED').waitFor();
      await moved.scrollIntoViewIfNeeded();
      await capture(admin, 'booking-cancelled-phone', 'Select Cancel and submit appointment by keyboard',
        'Record is cancelled and releases its slot', 'CANCELLED visible on synthetic appointment', 'booking-cancelled-390.png');
      await admin.locator('.admin-sidebar nav [data-admin-view=notifications]').press('Enter');
      await admin.locator('.admin-page-heading h1').getByText(/Notifications/).waitFor();
    }
    await admin.setViewportSize({ width: 1280, height: 800 });
  }
  phase = 'team accounts keyboard';
  const accountsNav = admin.locator('.admin-sidebar nav [data-admin-view=accounts]');
  await assertFocusVisible(admin, accountsNav, 'Team accounts navigation');
  await admin.keyboard.press('Enter');
  await admin.getByRole('heading', { name: 'People with access.' }).waitFor();
  const accountForm = admin.locator('form[data-admin-form=create-staff]');
  for (const [name, value] of [['displayName', 'Keyboard Staff'], ['email', 'keyboard-staff@example.test'], ['password', 'KeyboardStaffSecret123!']]) {
    const field = accountForm.locator(`[name=${name}]`);
    await assertFocusVisible(admin, field, `Account ${name}`);
    await admin.keyboard.type(value);
  }
  await assertFocusVisible(admin, accountForm.getByRole('button', { name: /Create staff account/ }), 'Create staff account');
  await admin.keyboard.press('Enter');
  await admin.getByText('Staff account created.', { exact: false }).waitFor();
  await capture(admin, 'accounts-keyboard-created-desktop', 'Create synthetic staff using keyboard at 1280 CSS px',
    'Saved feedback and staff account remain visible', 'Synthetic staff account created', 'accounts-keyboard-1280.png');
  await admin.setViewportSize({ width: 390, height: 844 });
  await accountForm.scrollIntoViewIfNeeded();
  await checkContained(admin, '.admin-accounts-layout', 'Team accounts phone');
  await capture(admin, 'accounts-keyboard-form-phone', 'Review the account form after keyboard creation at 390 CSS px',
    'Form stays readable without clipped controls', 'Account form controls fit the phone viewport', 'accounts-keyboard-form-390.png');
  await admin.locator('.admin-account-list').scrollIntoViewIfNeeded();
  await checkContained(admin, '.admin-account-list', 'Created staff account phone');
  await capture(admin, 'accounts-keyboard-created-phone', 'Scroll to created staff account at 390 CSS px',
    'Created account remains visible and editable', 'Keyboard Staff account card visible', 'accounts-keyboard-390.png');
  phase = 'admin dark mode and reduced motion';
  const notificationNav = admin.locator('.admin-sidebar nav [data-admin-view=notifications]');
  await notificationNav.press('Enter');
  await admin.locator('.admin-page-heading h1').getByText(/Notifications/).waitFor();
  await admin.setViewportSize({ width: 390, height: 844 });
  const theme = admin.locator('.admin-theme-toggle');
  await assertFocusVisible(admin, theme, 'Admin theme toggle');
  await admin.keyboard.press('Enter');
  assert.equal(await admin.evaluate(() => document.documentElement.dataset.theme), 'dark');
  const motion = await admin.evaluate(() => ({ preference: matchMedia('(prefers-reduced-motion: reduce)').matches,
    transition: getComputedStyle(document.querySelector('.admin-primary') || document.querySelector('.admin-nav-item')).transitionDuration }));
  assert(motion.preference, 'Reduced-motion media query was not active.');
  await checkLayout(admin, 'notifications dark phone');
  await capture(admin, 'notifications-dark-reduced-phone', 'Toggle dark mode with Enter under reduced motion',
    'Dark palette and usable notification controls', `theme=dark; motion=${JSON.stringify(motion)}`, 'notifications-dark-390.png');

  const publicPage = await context.newPage();
  await publicPage.addInitScript(() => localStorage.setItem('casa-theme', 'dark'));
  publicPage.on('pageerror', error => pageErrors.push(`public: ${error.message}`));
  phase = 'public booking';
  await publicPage.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  assert.equal(await publicPage.evaluate(() => document.documentElement.dataset.theme), 'dark', 'Public test should actually render dark mode.');
  await publicPage.setViewportSize({ width: 390, height: 844 });
  const bookingLink = publicPage.locator('a[href="/?booking=open"]:visible').first();
  await bookingLink.waitFor();
  await assertFocusVisible(publicPage, bookingLink, 'Booking opener');
  await publicPage.keyboard.press('Enter');
  await publicPage.locator('#booking-dialog[open]').waitFor();
  await publicPage.waitForFunction(() => document.querySelector('#booking-form [name=treatment]')?.options.length > 1);
  const gated = await publicPage.locator('#booking-form [data-booking-day]').first().isDisabled();
  assert(gated, 'Day choice should require treatment first.');
  const bookingMotion = await publicPage.evaluate(() => ({ preference: matchMedia('(prefers-reduced-motion: reduce)').matches,
    dayTransition: getComputedStyle(document.querySelector('.booking-day-choice')).transitionDuration,
    dialogAnimation: getComputedStyle(document.querySelector('.booking-dialog')).animationDuration,
    backdropFilter: getComputedStyle(document.querySelector('.booking-dialog'), '::backdrop').backdropFilter }));
  assert(bookingMotion.preference && bookingMotion.dayTransition === '0s' && bookingMotion.dialogAnimation === '0s'
    && bookingMotion.backdropFilter === 'none', `Booking motion not reduced: ${JSON.stringify(bookingMotion)}`);
  const bookingGeometry = await checkLayout(publicPage, 'booking dialog phone');
  await capture(publicPage, 'booking-open-dark-reduced-phone', 'Open booking with Enter before choosing treatment',
    'Dialog has focus, day choice gated, dark palette and no overflow',
    `day disabled=${gated}; theme=${await publicPage.evaluate(() => document.documentElement.dataset.theme)}; width=${bookingGeometry.scrollWidth}; motion=${JSON.stringify(bookingMotion)}`, 'booking-open-390.png');
  await publicPage.keyboard.press('Escape');
  assert.equal(await publicPage.locator('#booking-dialog').getAttribute('open'), null);
  assert(await bookingLink.evaluate(el => el === document.activeElement), 'Booking Escape should restore opener focus.');

  phase = 'public enquiry';
  const enquiry = publicPage.locator('.enquiry-fab');
  await assertFocusVisible(publicPage, enquiry, 'Enquiry opener');
  await publicPage.keyboard.press('Enter');
  await publicPage.locator('.enquiry-dialog[open]').waitFor();
  const enquiryMotion = await publicPage.evaluate(() => ({ preference: matchMedia('(prefers-reduced-motion: reduce)').matches,
    triggerTransition: getComputedStyle(document.querySelector('.enquiry-fab')).transitionDuration,
    dialogAnimation: getComputedStyle(document.querySelector('.enquiry-dialog')).animationDuration,
    backdropFilter: getComputedStyle(document.querySelector('.enquiry-dialog'), '::backdrop').backdropFilter }));
  assert(enquiryMotion.preference && enquiryMotion.triggerTransition === '0s' && enquiryMotion.dialogAnimation === '0s'
    && enquiryMotion.backdropFilter === 'none', `Enquiry motion not reduced: ${JSON.stringify(enquiryMotion)}`);
  await checkLayout(publicPage, 'enquiry dialog phone');
  await capture(publicPage, 'enquiry-open-dark-reduced-phone', 'Open enquiry with Enter',
    'Named modal and required contact/consent fields appear without overflow',
    `dialog=${await publicPage.locator('.enquiry-dialog').getAttribute('aria-labelledby')}; fields=${await publicPage.locator('.enquiry-form [required]').count()}; motion=${JSON.stringify(enquiryMotion)}`, 'enquiry-open-390.png');
  await publicPage.keyboard.press('Escape');
  assert.equal(await publicPage.locator('.enquiry-dialog').getAttribute('open'), null);
  assert(await enquiry.evaluate(el => el === document.activeElement), 'Enquiry Escape should restore opener focus.');
  assert.deepEqual(pageErrors, [], `JavaScript errors: ${pageErrors.join('; ')}`);
  await writeFile(resolve(evidence, 'browser-log.json'), JSON.stringify(observations, null, 2));
  const artifacts = Object.fromEntries(await Promise.all((await readdir(evidence)).filter(name => name.endsWith('.png') || name === 'browser-log.json')
    .map(async name => [name, createHash('sha256').update(await readFile(resolve(evidence, name))).digest('hex')])));
  await writeFile(resolve(evidence, 'artifact-hashes.json'), JSON.stringify({ sourceRevision: revision, sourceHashes, artifacts }, null, 2));
  console.log(`CMS accessibility slice passed: ${observations.length} browser observations, no page errors.`);
} catch (error) {
  await writeFile(resolve(evidence, 'failure.json'), JSON.stringify({ phase, error: String(error), stack: error?.stack, observations }, null, 2));
  throw error;
} finally {
  await browser?.close();
  app.kill();
  await db?.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
