import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { passwordHash } from '../api-utils.mjs';

// Use only an isolated local MySQL instance with a user allowed to create databases.
const rootPassword = process.env.TEST_DB_PASSWORD;
if (!rootPassword || process.env.TEST_DB_HOST && !['127.0.0.1', 'localhost'].includes(process.env.TEST_DB_HOST)) {
  throw new Error('Set TEST_DB_PASSWORD for an isolated local MySQL instance.');
}
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
const dbName = `casa_schedule_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const admin = await mysql.createConnection({ host, port, user: 'root', password: rootPassword });
await admin.query(`CREATE DATABASE \`${dbName}\``);
const appPort = Number(process.env.TEST_APP_PORT || 4188);
const base = `http://127.0.0.1:${appPort}`;
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../..', import.meta.url),
  env: {
    ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: dbName,
    DB_USER: 'root', DB_PASSWORD: rootPassword, CMS_BOOTSTRAP_EMAIL: 'schedule@casahijama.local',
    CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('TestSchedule123!'),
  },
  stdio: 'ignore',
});
let cookie = '';
let csrf = '';
async function call(path, method = 'GET', payload, expected = 200, auth = false) {
  const headers = { Accept: 'application/json' };
  if (payload !== undefined) { headers['Content-Type'] = 'application/json'; headers.Origin = base; }
  if (auth) { headers.Cookie = cookie; headers['X-CSRF-Token'] = csrf; }
  const response = await fetch(base + path, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  return { response, result: result.data ?? result };
}
function futureDate(days = 4) {
  const date = new Date(Date.now() + days * 86400000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    try { const response = await fetch(base + '/api/health'); if (response.ok) { ready = true; break; } } catch { /* Startup. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Local test server did not start');
  const login = await call('/api/admin/login', 'POST', { email: 'schedule@casahijama.local', password: 'TestSchedule123!' });
  cookie = login.response.headers.get('set-cookie').split(';')[0];
  csrf = login.result.csrfToken;
  const services = (await call('/api/admin/services', 'GET', undefined, 200, true)).result.services;
  assert(services.every(item => item.bufferMinutes === 60), 'Fresh service default must be 60 minutes');
  const unsetOptions = (await call('/api/booking/options')).result;
  assert.deepEqual(unsetOptions.weeklyOffDays, [], 'Unconfigured live hours must not disable the preferred-date fallback');
  assert.deepEqual(unsetOptions.closedDates, []);
  const hours = Object.fromEntries(Array.from({ length: 7 }, (_, day) => [day, [['09:00', '18:00']]]));
  await call('/api/admin/settings', 'PATCH', { opening_hours: hours, booking_enabled: true }, 200, true);
  const date = futureDate();
  const request = time => ({ requestId: randomUUID(), name: 'Schedule Test', phone: '0712345678',
    serviceId: 1, therapistId: 1, date, time, people: 1, consent: true });
  const first = (await call('/api/booking/request', 'POST', request('09:00'), 201)).result;
  const beforeAvailability = (await call(`/api/booking/availability?date=${date}&serviceId=2&therapistId=1`)).result;
  assert(beforeAvailability.slots.some(slot => slot.time === '11:00' && !slot.available));
  const rows = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings;
  const firstId = rows.find(row => row.reference === first.reference).id;
  const db = await mysql.createConnection({ host, port, user: 'root', password: rootPassword, database: dbName });
  try {
    const before = await db.execute('SELECT end_minute FROM bookings WHERE id=?', [firstId]);
    assert.equal(before[0][0].end_minute, 675);
    const reduced = (await call('/api/admin/services/1', 'PATCH', { bufferMinutes: 30 }, 200, true)).result;
    assert.equal(reduced.adjustedFutureBookings, 1);
    assert.equal(reduced.bufferMinutes, 30);
    const afterAvailability = (await call(`/api/booking/availability?date=${date}&serviceId=2&therapistId=1`)).result;
    assert(afterAvailability.slots.some(slot => slot.time === '11:00' && slot.available));
    const shortened = await db.execute('SELECT end_minute FROM bookings WHERE id=?', [firstId]);
    assert.equal(shortened[0][0].end_minute, 645);
    const holds = await db.execute('SELECT COUNT(*) AS n FROM booking_slots WHERE booking_id=?', [firstId]);
    assert.equal(holds[0][0].n, 7);
    const second = (await call('/api/booking/request', 'POST', request('11:30'), 201)).result;
    const laterRows = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings;
    const secondId = laterRows.find(row => row.reference === second.reference).id;
    await call('/api/admin/services/1', 'PATCH', { bufferMinutes: 90 }, 409, true);
    const unchangedService = (await call('/api/admin/services', 'GET', undefined, 200, true)).result.services.find(item => item.id === 1);
    assert.equal(unchangedService.bufferMinutes, 30);
    const afterConflict = await db.execute('SELECT end_minute FROM bookings WHERE id=?', [firstId]);
    assert.equal(afterConflict[0][0].end_minute, 645);
    const moved = (await call(`/api/admin/bookings/${firstId}/schedule`, 'PATCH', { serviceId: 1, therapistId: 1, date, time: '14:00' }, 200, true)).result;
    assert.equal(moved.status, 'REQUESTED');
    assert.equal(moved.needsClientConfirmation, true);
    await call(`/api/admin/bookings/${firstId}/schedule`, 'PATCH', { serviceId: 1, therapistId: 1, date, time: '11:30' }, 409, true);
    const current = await db.execute('SELECT start_minute, status FROM bookings WHERE id=?', [firstId]);
    assert.equal(current[0][0].start_minute, 840);
    assert.equal(current[0][0].status, 'REQUESTED');
    const other = await db.execute('SELECT start_minute FROM bookings WHERE id=?', [secondId]);
    assert.equal(other[0][0].start_minute, 690);
    await call(`/api/admin/bookings/${firstId}/schedule`, 'PATCH', { serviceId: 1, therapistId: 1, date, time: '19:00' }, 400, true);
    const released = (await call(`/api/booking/availability?date=${date}&serviceId=1&therapistId=1`)).result;
    assert(released.slots.some(slot => slot.time === '09:00' && slot.available));

    // A 45-minute session with a 30-minute gap holds 09:00–10:15, so the
    // first available 30-minute-grid start is 10:30 for this therapist.
    await call('/api/admin/services/3', 'PATCH', { durationMinutes: 45, bufferMinutes: 30 }, 200, true);
    const request45 = time => ({ requestId: randomUUID(), name: 'Forty-five Minute Guest', phone: '0712345678',
      serviceId: 3, therapistId: 2, date, time, people: 1, consent: true });
    const saved45 = (await call('/api/booking/request', 'POST', request45('09:00'), 201)).result;
    const booking45 = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings.find(row => row.reference === saved45.reference);
    assert(booking45);
    const availability30 = (await call(`/api/booking/availability?date=${date}&serviceId=3&therapistId=2`)).result;
    for (const time of ['09:00', '09:30', '10:00']) {
      assert(availability30.slots.some(slot => slot.time === time && !slot.available), `${time} must overlap a 45+30 hold`);
    }
    assert(availability30.slots.some(slot => slot.time === '10:30' && slot.available));
    await call('/api/booking/request', 'POST', request45('10:00'), 409);
    const count30 = await db.execute('SELECT COUNT(*) AS n FROM bookings WHERE service_id=3 AND therapist_id=2 AND booking_date=?', [date]);
    assert.equal(count30[0][0].n, 1);
    const held30 = await db.execute('SELECT start_minute, end_minute FROM bookings WHERE id=?', [booking45.id]);
    assert.deepEqual([held30[0][0].start_minute, held30[0][0].end_minute], [540, 615]);

    // Increasing only the gap extends the same saved booking to 10:45.
    // 10:30 must close, while 11:00 remains available.
    await call('/api/admin/services/3', 'PATCH', { bufferMinutes: 60 }, 200, true);
    const availability60 = (await call(`/api/booking/availability?date=${date}&serviceId=3&therapistId=2`)).result;
    for (const time of ['09:00', '09:30', '10:00', '10:30']) {
      assert(availability60.slots.some(slot => slot.time === time && !slot.available), `${time} must overlap a 45+60 hold`);
    }
    assert(availability60.slots.some(slot => slot.time === '11:00' && slot.available));
    await call('/api/booking/request', 'POST', request45('10:30'), 409);
    const count60 = await db.execute('SELECT COUNT(*) AS n FROM bookings WHERE service_id=3 AND therapist_id=2 AND booking_date=?', [date]);
    assert.equal(count60[0][0].n, 1);
    const held60 = await db.execute('SELECT start_minute, end_minute FROM bookings WHERE id=?', [booking45.id]);
    assert.deepEqual([held60[0][0].start_minute, held60[0][0].end_minute], [540, 645]);

    // One-off closures must hide public slots, reject crafted requests and
    // reschedules, and restore eligibility when removed.
    const closedDate = futureDate(5);
    await call('/api/admin/settings', 'PATCH', { closed_dates: [closedDate, closedDate] }, 200, true);
    const optionsClosed = (await call('/api/booking/options')).result;
    assert.deepEqual(optionsClosed.closedDates, [closedDate]);
    const closedSlots = (await call(`/api/booking/availability?date=${closedDate}&serviceId=3&therapistId=2`)).result;
    assert.equal(closedSlots.closed, true);
    assert.deepEqual(closedSlots.slots, []);
    await call('/api/booking/request', 'POST', { ...request45('09:00'), date: closedDate }, 400);
    await call(`/api/admin/bookings/${booking45.id}/schedule`, 'PATCH', { serviceId: 3, therapistId: 2, date: closedDate, time: '09:00' }, 400, true);
    await call('/api/admin/settings', 'PATCH', { closed_dates: [] }, 200, true);
    const reopened = (await call(`/api/booking/availability?date=${closedDate}&serviceId=3&therapistId=2`)).result;
    assert(reopened.slots.some(slot => slot.time === '09:00' && slot.available));
    const bookingOnReopened = (await call('/api/booking/request', 'POST', { ...request45('09:00'), date: closedDate }, 201)).result;
    const closureConflict = await call('/api/admin/settings', 'PATCH', { closed_dates: [closedDate] }, 409, true);
    assert.equal(closureConflict.result.error.code, 'SCHEDULE_CONFLICT');
    assert.match(closureConflict.result.error.message, new RegExp(bookingOnReopened.reference));
    assert.deepEqual((await call('/api/admin/settings', 'GET', undefined, 200, true)).result.settings.closed_dates, []);

    // An off day is the weekday's empty opening-hours array. Existing future
    // appointments block that edit; an unbooked weekday can be closed.
    const bookedDay = new Date(`${closedDate}T00:00:00Z`).getUTCDay();
    const hoursClosingBookedDay = { ...hours, [bookedDay]: [] };
    const weeklyConflict = await call('/api/admin/settings', 'PATCH', { opening_hours: hoursClosingBookedDay }, 409, true);
    assert.equal(weeklyConflict.result.error.code, 'SCHEDULE_CONFLICT');
    const offDate = futureDate(6);
    const offDay = new Date(`${offDate}T00:00:00Z`).getUTCDay();
    await call('/api/admin/settings', 'PATCH', { opening_hours: { ...hours, [offDay]: [] } }, 200, true);
    assert((await call('/api/booking/options')).result.weeklyOffDays.includes(offDay));
    const offSlots = (await call(`/api/booking/availability?date=${offDate}&serviceId=3&therapistId=2`)).result;
    assert.equal(offSlots.closed, true);
    await call('/api/booking/request', 'POST', { ...request45('09:00'), date: offDate }, 400);
    await call(`/api/admin/bookings/${booking45.id}/schedule`, 'PATCH', { serviceId: 3, therapistId: 2, date: offDate, time: '09:00' }, 400, true);
    const unchanged45 = await db.execute("SELECT DATE_FORMAT(booking_date,'%Y-%m-%d') AS booking_date, start_minute FROM bookings WHERE id=?", [booking45.id]);
    assert.equal(unchanged45[0][0].booking_date, date);
    assert.equal(unchanged45[0][0].start_minute, 540);
  } finally { await db.end(); }
  console.log('Casa schedule integration: gaps, 45-minute occupancy, closures, off days and conflict rollback passed');
} finally {
  child.kill();
  await admin.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
  await admin.end();
}
