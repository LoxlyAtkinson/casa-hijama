import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { passwordHash } from '../api-utils.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_roles_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const appPort = Number(process.env.TEST_APP_PORT || 4191);
const base = `http://127.0.0.1:${appPort}`;
const superEmail = 'super@example.test';
const superPass = 'SuperSecret123!';
const staffEmail = 'staff@example.test';
const staffPass = 'ClientSecret123!';
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: superEmail, CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash(superPass) },
  stdio: 'ignore',
});

async function call(path, method = 'GET', data, expected = 200, session) {
  const headers = { Accept: 'application/json' };
  if (data !== undefined) { headers['Content-Type'] = 'application/json'; headers.Origin = base; }
  if (session) { headers.Cookie = session.cookie; if (session.csrf) headers['X-CSRF-Token'] = session.csrf; }
  const response = await fetch(base + path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
  const payload = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(payload)}`);
  return { response, data: payload.data, error: payload.error };
}

async function login(email, password, expectedRole, status = 200) {
  const result = await call('/api/admin/login', 'POST', { email, password, expectedRole }, status);
  if (status !== 200) return result;
  return { cookie: result.response.headers.get('set-cookie').split(';')[0], csrf: result.data.csrfToken, role: result.data.admin.role, mustChangePassword: result.data.admin.mustChangePassword };
}

try {
  let ready = false;
  for (let n = 0; n < 120; n++) {
    try { const response = await fetch(base + '/api/health'); if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; } } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Local test server did not start with database');
  await login(superEmail, superPass, 'STAFF', 401);
  const superSession = await login(superEmail, superPass, 'SUPER_ADMIN');
  assert.equal(superSession.role, 'SUPER_ADMIN');
  assert.equal((await call('/api/admin/me', 'GET', undefined, 200, superSession)).data.admin.role, 'SUPER_ADMIN');
  await call('/api/admin/settings', 'PATCH', { contact_email: 'hello@example.test' }, 200, superSession);
  assert.equal((await call('/api/site-content')).data.contact_email, 'hello@example.test');
  await call('/api/admin/settings', 'PATCH', { contact_email: 'not-an-email' }, 400, superSession);
  assert.equal((await call('/api/site-content')).data.contact_email, 'hello@example.test');
  await call('/api/admin/users', 'POST', { displayName: 'Client Staff', email: staffEmail, password: staffPass, role: 'STAFF', active: true }, 403, { cookie: superSession.cookie });
  const created = (await call('/api/admin/users', 'POST', { displayName: 'Client Staff', email: staffEmail, password: staffPass, role: 'STAFF', active: true }, 201, superSession)).data;
  const staffId = created.id;
  await login(staffEmail, staffPass, 'SUPER_ADMIN', 401);
  const staffSession = await login(staffEmail, staffPass, 'STAFF');
  assert.equal(staffSession.role, 'STAFF');
  assert.equal(staffSession.mustChangePassword, true);
  await call('/api/admin/dashboard', 'GET', undefined, 403, staffSession);
  await call('/api/admin/change-password', 'POST', { currentPassword: staffPass, newPassword: 'ClientChosenSecret123!' }, 200, staffSession);
  await call('/api/admin/me', 'GET', undefined, 401, staffSession);
  const readyStaffSession = await login(staffEmail, 'ClientChosenSecret123!', 'STAFF');
  assert.equal(readyStaffSession.mustChangePassword, false);
  await call('/api/admin/dashboard', 'GET', undefined, 200, readyStaffSession);
  await call('/api/admin/users', 'GET', undefined, 403, readyStaffSession);
  await call(`/api/admin/users/${staffId}`, 'PATCH', { active: false }, 403, readyStaffSession);
  const users = (await call('/api/admin/users', 'GET', undefined, 200, superSession)).data.users;
  assert.equal(users.length, 2);
  assert(users.every(user => !Object.hasOwn(user, 'password_hash')));
  const superId = users.find(user => user.role === 'SUPER_ADMIN').id;
  await call(`/api/admin/users/${superId}`, 'PATCH', { active: false }, 409, superSession);
  await call(`/api/admin/users/${staffId}`, 'PATCH', { password: 'ResetSecret123!' }, 200, superSession);
  await call('/api/admin/me', 'GET', undefined, 401, readyStaffSession);
  await login(staffEmail, 'ClientChosenSecret123!', 'STAFF', 401);
  const resetSession = await login(staffEmail, 'ResetSecret123!', 'STAFF');
  assert.equal(resetSession.mustChangePassword, true);
  await call('/api/admin/dashboard', 'GET', undefined, 403, resetSession);
  await call('/api/admin/change-password', 'POST', { currentPassword: 'wrong', newPassword: 'NewClientSecret123!' }, 401, resetSession);
  await call('/api/admin/change-password', 'POST', { currentPassword: 'ResetSecret123!', newPassword: 'NewClientSecret123!' }, 200, resetSession);
  await call('/api/admin/me', 'GET', undefined, 401, resetSession);
  const activeStaffSession = await login(staffEmail, 'NewClientSecret123!', 'STAFF');
  const enquiry = (await call('/api/enquiries', 'POST', { requestId: randomUUID(), name: 'Lead Tester', email: 'lead@example.test', category: 'products', consent: true }, 201)).data;
  assert((await call('/api/admin/enquiries', 'GET', undefined, 200, superSession)).data.enquiries.some(row => row.reference === enquiry.reference));
  await call(`/api/admin/enquiries/${enquiry.id}`, 'PATCH', { status: 'CONTACTED' }, 200, superSession);
  assert.equal((await call('/api/admin/enquiries', 'GET', undefined, 200, superSession)).data.enquiries.find(row => row.id === enquiry.id).status, 'CONTACTED');
  const bookingRequestId = randomUUID();
  const savedBookingMessage = 'Preferred booking enquiry · Massage · 2026-12-10 · Morning (09:00–12:00) · 2 people';
  const bookingEnquiry = (await call('/api/enquiries', 'POST', { requestId: bookingRequestId, name: 'Booking Tester', email: 'booking@example.test', phone: '0712345678', category: 'bookings', message: savedBookingMessage, consent: true }, 201)).data;
  assert.match(bookingEnquiry.reference, /^CHE-\d+$/);
  const replayedBooking = (await call('/api/enquiries', 'POST', { requestId: bookingRequestId, name: 'Edited Tester', email: 'edited@example.test', category: 'bookings', message: 'Changed details', consent: true }, 201)).data;
  assert.equal(replayedBooking.id, bookingEnquiry.id);
  assert.equal(replayedBooking.savedMessage, savedBookingMessage);
  assert.equal(replayedBooking.savedContact.email, 'booking@example.test');
  assert((await call('/api/admin/enquiries', 'GET', undefined, 200, superSession)).data.enquiries.some(row => row.id === bookingEnquiry.id && row.category === 'bookings'));
  await call('/api/admin/audit', 'GET', undefined, 403, activeStaffSession);
  const audit = (await call('/api/admin/audit', 'GET', undefined, 200, superSession)).data.events;
  assert(audit.some(event => event.action === 'STAFF_CREATED' && event.subjectId === String(staffId)));
  assert(audit.some(event => event.action === 'STAFF_PASSWORD_RESET' && event.subjectId === String(staffId)));
  assert(audit.some(event => event.action === 'ENQUIRY_STATUS_CHANGED' && event.subjectId === String(enquiry.id)));
  await call('/api/admin/export', 'POST', { confirmSensitive: true }, 403, activeStaffSession);
  await call('/api/admin/export', 'POST', { confirmSensitive: false }, 400, superSession);
  console.log('Admin roles: separate login, CSRF, staff denial, reset/session revocation, own password and enquiries passed.');
} finally {
  child.kill();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
