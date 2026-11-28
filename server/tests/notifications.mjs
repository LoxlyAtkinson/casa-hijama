import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import mysql from 'mysql2/promise';
import { passwordHash } from '../api-utils.mjs';
import { processOutboxOnce } from '../notifications.mjs';
import { createBooking } from '../public-api.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1','localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const dbPort = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_mail_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const admin = await mysql.createConnection({ host, port: dbPort, user: 'root', password });
await admin.query(`CREATE DATABASE \`${database}\``);
const appPort = Number(process.env.TEST_APP_PORT || 4188);
const base = `http://127.0.0.1:${appPort}`;
let mode = 'accept';
const received = [];
const fake = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const mail = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  received.push(mail);
  if (mode === 'reject') { res.writeHead(503).end(JSON.stringify({ error: 'rejected' })); return; }
  if (mode === 'timeout') { setTimeout(() => { if (!res.writableEnded) res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ success: true, messageId: randomUUID() })); }, 6500); return; }
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ success: true, messageId: randomUUID() }));
});
await new Promise(resolve => fake.listen(0, '127.0.0.1', resolve));
process.env.CASA_EMAIL_GATEWAY_URL = `http://127.0.0.1:${fake.address().port}/api/email/send`;
process.env.NODE_ENV = 'test';
process.env.CASA_EMAIL_ENABLED = 'true';
process.env.CASA_EMAIL_TEST_RECIPIENTS = 'visitor@example.test';
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(dbPort), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CASA_EMAIL_ENABLED: 'true', CASA_EMAIL_POLL_MS: '3600000',
    CMS_BOOTSTRAP_EMAIL: 'mailtest@casahijama.local', CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('MailTest12345!') },
  stdio: 'ignore',
});
const db = mysql.createPool({ host, port: dbPort, user: 'root', password, database, dateStrings: true, connectionLimit: 5 });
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
function dateAfter(days) {
  const d = new Date(Date.now() + days * 86400000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const date = dateAfter(4);
const request = (time, therapistId = 1) => ({ requestId: randomUUID(), name: 'Controlled Guest', phone: '0712345678',
  email: 'visitor@example.test', serviceId: 1, therapistId, date, time, people: 1, consent: true });
async function count(table) { const [[row]] = await db.query(`SELECT COUNT(*) AS n FROM ${table}`); return Number(row.n); }
try {
  let ready = false;
  for (let n = 0; n < 80; n++) {
    try { const response = await fetch(base + '/api/health'); if (response.ok && (await response.json()).data.database === 'ready') { ready = true; break; } } catch { /* Startup. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Local test server did not start');
  const login = await call('/api/admin/login', 'POST', { email: 'mailtest@casahijama.local', password: 'MailTest12345!' });
  cookie = login.response.headers.get('set-cookie').split(';')[0];
  csrf = login.result.csrfToken;
  for (let attempt = 0; attempt < 40; attempt++) {
    if ((await call('/api/admin/notifications', 'GET', undefined, 200, true)).result.lastRunAt) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const hours = Object.fromEntries(Array.from({ length: 7 }, (_, day) => [day, [['09:00', '18:00']]]));
  await call('/api/admin/settings', 'PATCH', { opening_hours: hours, booking_enabled: true }, 200, true);
  await call('/api/booking/request', 'POST', { ...request('09:00'), email: '' }, 400);
  await call('/api/booking/request', 'POST', { ...request('09:00'), email: 'bad' }, 400);
  assert.equal(await count('bookings'), 0);
  assert.equal(await count('notification_outbox'), 0);

  const payload = request('09:00');
  const first = (await call('/api/booking/request', 'POST', payload, 201)).result;
  assert.equal((await call('/api/booking/request', 'POST', payload, 201)).result.reference, first.reference);
  assert.equal(await count('notification_outbox'), 1);
  const bookings = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings;
  const firstId = bookings.find(row => row.reference === first.reference).id;
  await call(`/api/admin/bookings/${firstId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  await call(`/api/admin/bookings/${firstId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  assert.equal(await count('notification_outbox'), 5); // Request + two confirmations + two reminders.
  const [reminders] = await db.execute("SELECT due_at FROM notification_outbox WHERE booking_id=? AND event_type='REMINDER'", [firstId]);
  assert.equal(reminders.length, 2);
  const expectedDue = Date.parse(`${date}T09:00:00+02:00`) - 86400000;
  assert.equal(Date.parse(`${reminders[0].due_at.replace(' ', 'T')}Z`), expectedDue);
  await Promise.all([processOutboxOnce(db), processOutboxOnce(db)]);
  assert.equal(received.filter(mail => mail.subject.includes(first.reference)).length, 3);
  assert(received.some(mail => mail.to[0] === 'casahijama.cpt@gmail.com' && mail.subject.includes('request')));
  assert(received.some(mail => mail.to[0] === 'visitor@example.test' && mail.subject.includes('confirmed')));
  assert(received.every(mail => mail.replyTo === 'casahijama.cpt@gmail.com'));
  assert(received.every(mail => !mail.text.includes('0712345678')));

  const second = (await call('/api/booking/request', 'POST', request('12:00'), 201)).result;
  const secondId = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings.find(row => row.reference === second.reference).id;
  await call(`/api/admin/bookings/${secondId}`, 'PATCH', { status: 'CANCELLED' }, 200, true);
  await processOutboxOnce(db);
  assert.equal(received.filter(mail => mail.subject.includes(second.reference)).length, 1);
  assert(received.find(mail => mail.subject.includes(second.reference)).text.includes('historical request notice'));

  const third = (await call('/api/booking/request', 'POST', request('15:00'), 201)).result;
  const thirdId = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings.find(row => row.reference === third.reference).id;
  await call(`/api/admin/bookings/${thirdId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  await call(`/api/admin/bookings/${thirdId}`, 'PATCH', { status: 'CANCELLED' }, 200, true);
  await processOutboxOnce(db);
  assert.equal(received.filter(mail => mail.subject.includes(third.reference)).length, 1);
  const [thirdRows] = await db.execute('SELECT event_type,status FROM notification_outbox WHERE booking_id=?', [thirdId]);
  assert(thirdRows.filter(row => row.event_type !== 'REQUEST').every(row => row.status === 'SKIPPED'));

  const fourth = (await call('/api/booking/request', 'POST', { ...request('10:00', 2), date: dateAfter(5) }, 201)).result;
  const fourthId = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings.find(row => row.reference === fourth.reference).id;
  await call(`/api/admin/bookings/${fourthId}/schedule`, 'PATCH', { serviceId: 1, therapistId: 2, date: dateAfter(5), time: '14:00' }, 200, true);
  await processOutboxOnce(db);
  assert.equal(received.filter(mail => mail.subject.includes(fourth.reference)).length, 1);

  mode = 'reject';
  const fifth = (await call('/api/booking/request', 'POST', { ...request('15:30', 2), date: dateAfter(6) }, 201)).result;
  await processOutboxOnce(db);
  const [fifthJobs] = await db.execute('SELECT id,status,attempts FROM notification_outbox WHERE booking_id=(SELECT id FROM bookings WHERE reference=?)', [fifth.reference]);
  assert.equal(fifthJobs[0].status, 'FAILED');
  await db.execute('UPDATE notification_outbox SET next_attempt_at=UTC_TIMESTAMP() WHERE id=?', [fifthJobs[0].id]);
  mode = 'accept';
  await processOutboxOnce(db);
  const [[retried]] = await db.execute('SELECT status,attempts FROM notification_outbox WHERE id=?', [fifthJobs[0].id]);
  assert.equal(retried.status, 'ACCEPTED');
  assert.equal(retried.attempts, 2);
  await db.execute("UPDATE notification_outbox SET status='FAILED',next_attempt_at=UTC_TIMESTAMP() WHERE id=?", [fifthJobs[0].id]);
  const failedReissue = (await call(`/api/admin/notifications/${fifthJobs[0].id}/reissue`, 'POST', {
    requestId: randomUUID(),
  }, 201, true)).result;
  const [[supersededFailed]] = await db.execute('SELECT status FROM notification_outbox WHERE id=?', [fifthJobs[0].id]);
  assert.equal(supersededFailed.status, 'SKIPPED');
  await processOutboxOnce(db);
  const [[manualRetry]] = await db.execute('SELECT status FROM notification_outbox WHERE id=?', [failedReissue.id]);
  assert.equal(manualRetry.status, 'ACCEPTED');

  mode = 'timeout';
  const sixth = (await call('/api/booking/request', 'POST', { ...request('09:00'), date: dateAfter(7) }, 201)).result;
  await processOutboxOnce(db);
  const [[uncertain]] = await db.execute('SELECT id,status FROM notification_outbox WHERE booking_id=(SELECT id FROM bookings WHERE reference=?)', [sixth.reference]);
  assert.equal(uncertain.status, 'UNKNOWN');
  const status = (await call('/api/admin/notifications', 'GET', undefined, 200, true)).result;
  assert.equal(status.enabled, true);
  assert(status.jobs.some(row => row.id === uncertain.id && row.status === 'UNKNOWN'));
  await call(`/api/admin/notifications/${uncertain.id}/reissue`, 'POST', { requestId: randomUUID() }, 400, true);
  const reissueId = randomUUID();
  const reissue = (await call(`/api/admin/notifications/${uncertain.id}/reissue`, 'POST', { requestId: reissueId, acknowledgeDuplicateRisk: true }, 201, true)).result;
  assert.equal((await call(`/api/admin/notifications/${uncertain.id}/reissue`, 'POST', { requestId: reissueId, acknowledgeDuplicateRisk: true }, 201, true)).result.id, reissue.id);
  mode = 'accept';
  await processOutboxOnce(db);
  const [[reissued]] = await db.execute('SELECT status FROM notification_outbox WHERE id=?', [reissue.id]);
  assert.equal(reissued.status, 'ACCEPTED');

  // Cancel after a confirmation job is claimed but before its gateway handoff.
  // The schedule lock and send-time state check must suppress it.
  const seventh = (await call('/api/booking/request', 'POST', { ...request('09:00'), date: dateAfter(8) }, 201)).result;
  const seventhId = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings.find(row => row.reference === seventh.reference).id;
  await call(`/api/admin/bookings/${seventhId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  let cancelledAtClaim = false;
  await processOutboxOnce(db, { beforeHandoff: async job => {
    if (!cancelledAtClaim && job.booking_id === seventhId && job.event_type === 'CONFIRM') {
      cancelledAtClaim = true;
      await call(`/api/admin/bookings/${seventhId}`, 'PATCH', { status: 'CANCELLED' }, 200, true);
    }
  } });
  assert(cancelledAtClaim);
  assert.equal(received.filter(mail => mail.subject.includes(seventh.reference)).length, 1);

  // A reviewed duration edit creates a new version for a confirmed booking,
  // invalidates its old reminder and queues current confirmation/reminder mail.
  const review = (await call('/api/admin/services/1', 'PATCH', { durationMinutes: 90 }, 409, true)).result.error;
  assert.equal(review.code, 'REVIEW_REQUIRED');
  await call('/api/admin/services/1', 'PATCH', {
    durationMinutes: 90, reviewedBookingIds: review.details.affectedBookings.map(row => row.id),
  }, 200, true);
  const [versioned] = await db.execute("SELECT schedule_version,status FROM notification_outbox WHERE booking_id=? AND event_type='REMINDER' ORDER BY id", [firstId]);
  assert(versioned.some(row => row.status === 'SKIPPED'));
  assert(versioned.some(row => row.status === 'PENDING' && Number(row.schedule_version) > Number(versioned[0].schedule_version)));
  await processOutboxOnce(db);
  assert.equal(received.filter(mail => mail.subject.includes(first.reference) && mail.subject.includes('confirmed')).length, 4);

  // A delayed reminder must not go out after the appointment start, even if
  // its due timestamp is already in the past.
  await db.execute('UPDATE bookings SET booking_date=DATE_SUB(CURDATE(), INTERVAL 1 DAY) WHERE id=?', [firstId]);
  await db.execute("UPDATE notification_outbox SET due_at=UTC_TIMESTAMP(),next_attempt_at=UTC_TIMESTAMP() WHERE booking_id=? AND event_type='REMINDER' AND status='PENDING'", [firstId]);
  await processOutboxOnce(db);
  const [pastReminders] = await db.execute("SELECT status FROM notification_outbox WHERE booking_id=? AND event_type='REMINDER' ORDER BY id", [firstId]);
  assert(pastReminders.every(row => row.status === 'SKIPPED'));

  // An orphaned claim after process loss is ambiguous and never auto-retried.
  const eighth = (await call('/api/booking/request', 'POST', { ...request('09:00'), date: dateAfter(9) }, 201)).result;
  const eighthId = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings.find(row => row.reference === eighth.reference).id;
  await db.execute("UPDATE notification_outbox SET status='CLAIMED',claim_token=?,claim_expires_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE booking_id=? AND event_type='REQUEST'", [randomUUID(), eighthId]);
  await processOutboxOnce(db);
  const [[orphan]] = await db.execute("SELECT status FROM notification_outbox WHERE booking_id=? AND event_type='REQUEST'", [eighthId]);
  assert.equal(orphan.status, 'UNKNOWN');
  const ninth = (await call('/api/booking/request', 'POST', { ...request('09:00'), date: dateAfter(10) }, 201)).result;
  const ninthId = (await call('/api/admin/bookings', 'GET', undefined, 200, true)).result.bookings.find(row => row.reference === ninth.reference).id;
  await call(`/api/admin/bookings/${ninthId}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);
  await processOutboxOnce(db);
  await db.execute("UPDATE notification_outbox SET due_at=UTC_TIMESTAMP(),next_attempt_at=UTC_TIMESTAMP() WHERE booking_id=? AND event_type='REMINDER'", [ninthId]);
  await processOutboxOnce(db);
  assert.equal(received.filter(mail => mail.subject.includes(ninth.reference) && mail.subject.includes('reminder')).length, 2);

  // Live requests close if the durable worker stops reporting healthy scans.
  await db.execute("UPDATE notification_worker_state SET last_run_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE id=1");
  assert.equal((await call('/api/booking/options')).result.enabled, false);
  await assert.rejects(() => createBooking(db, { ...request('09:00'), date: dateAfter(11) }), error => error.status === 503 && error.code === 'EMAIL_NOT_READY');
  await call('/api/admin/settings', 'PATCH', { booking_enabled: false }, 200, true);
  assert.equal((await call('/api/admin/settings', 'PATCH', { booking_enabled: true }, 409, true)).result.error.code, 'EMAIL_NOT_READY');
  await processOutboxOnce(db);
  await call('/api/admin/settings', 'PATCH', { booking_enabled: true }, 200, true);
  const testSendRequestId = randomUUID();
  await call('/api/admin/notifications/test-send', 'POST', {
    requestId: randomUUID(), recipient: 'outside@example.test', acknowledgeExternalSend: true,
  }, 403, true);
  const countBeforeTestSend = received.length;
  const controlled = (await call('/api/admin/notifications/test-send', 'POST', {
    requestId: testSendRequestId, recipient: 'visitor@example.test', acknowledgeExternalSend: true,
  }, 201, true)).result;
  assert.equal(controlled.status, 'ACCEPTED');
  assert(received.at(-1).subject.includes(`test #${controlled.id}`));
  assert(received.at(-1).text.includes(`Test ID: ${controlled.id}`));
  assert.equal((await call('/api/admin/notifications/test-send', 'POST', {
    requestId: testSendRequestId, recipient: 'visitor@example.test', acknowledgeExternalSend: true,
  }, 201, true)).result.repeated, true);
  assert.equal((await call('/api/admin/notifications/test-send', 'POST', {
    requestId: randomUUID(), recipient: 'visitor@example.test', acknowledgeExternalSend: true,
  }, 409, true)).result.error.code, 'ACTIVE_TEST_EXISTS');
  assert.equal(received.length, countBeforeTestSend + 1);
  assert(received.at(-1).text.includes('No appointment has been created'));
  const receiptCode = /code within 30 minutes: ([A-F0-9]{12})/.exec(received.at(-1).text)?.[1];
  assert(receiptCode, 'The approved inbox email contains a one-time receipt code');
  const receiptPath = `/api/admin/notifications/test-sends/${controlled.id}/verify`;
  await call(receiptPath, 'POST', { code: receiptCode }, 401);
  await call(receiptPath, 'POST', { code: '000000000000' }, 400, true);
  const proof = (await call(receiptPath, 'POST', { code: receiptCode }, 200, true)).result;
  assert.equal(proof.verified, true);
  assert.equal(proof.repeated, false);
  assert.equal((await call(receiptPath, 'POST', { code: receiptCode }, 200, true)).result.repeated, true);
  const [[storedProof]] = await db.execute('SELECT receipt_code_hash,receipt_attempts,receipt_verified_at FROM notification_test_sends WHERE id=?', [controlled.id]);
  assert.equal(storedProof.receipt_code_hash, null);
  assert.equal(Number(storedProof.receipt_attempts), 1);
  assert(storedProof.receipt_verified_at);
  const proofStatus = (await call('/api/admin/notifications', 'GET', undefined, 200, true)).result;
  assert(proofStatus.testSends.some(row => row.id === controlled.id && row.receiptVerifiedAt));
  assert(!JSON.stringify(proofStatus).includes(receiptCode));
  const expiring = (await call('/api/admin/notifications/test-send', 'POST', {
    requestId: randomUUID(), recipient: 'visitor@example.test', acknowledgeExternalSend: true,
  }, 201, true)).result;
  await db.execute('UPDATE notification_test_sends SET receipt_expires_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 SECOND) WHERE id=?', [expiring.id]);
  assert.equal((await call(`/api/admin/notifications/test-sends/${expiring.id}/verify`, 'POST', {
    code: /code within 30 minutes: ([A-F0-9]{12})/.exec(received.at(-1).text)[1],
  }, 409, true)).result.error.code, 'RECEIPT_EXPIRED');
  const staffTest = (await call('/api/admin/notifications/test-send', 'POST', {
    requestId: randomUUID(), recipient: 'casahijama.cpt@gmail.com', acknowledgeExternalSend: true,
  }, 201, true)).result;
  assert.equal(staffTest.status, 'ACCEPTED');
  for (let n = 0; n < 3; n++) {
    const extra = (await call('/api/admin/notifications/test-send', 'POST', {
      requestId: randomUUID(), recipient: 'visitor@example.test', acknowledgeExternalSend: true,
    }, 201, true)).result;
    await db.execute('UPDATE notification_test_sends SET receipt_expires_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 SECOND) WHERE id=?', [extra.id]);
  }
  assert.equal((await call('/api/admin/notifications/test-send', 'POST', {
    requestId: randomUUID(), recipient: 'visitor@example.test', acknowledgeExternalSend: true,
  }, 429, true)).result.error.code, 'EMAIL_TEST_LIMIT');
  const enquiryRequestId = randomUUID();
  const enquiryPayload = { requestId: enquiryRequestId, name: 'Enquiry Guest', email: 'visitor@example.test',
    phone: '0712345678', category: 'bookings', message: 'Preferred date and private details', consent: true };
  const enquiry = (await call('/api/enquiries', 'POST', enquiryPayload, 201)).result;
  assert.equal((await call('/api/enquiries', 'POST', enquiryPayload, 201)).result.reference, enquiry.reference);
  const [enquiryJobs] = await db.execute("SELECT id,status FROM notification_outbox WHERE enquiry_id=? AND event_type='ENQUIRY'", [enquiry.id]);
  assert.equal(enquiryJobs.length, 1, 'Idempotent booking enquiry must enqueue one staff notice');
  await processOutboxOnce(db);
  assert(received.some(mail => mail.to[0] === 'casahijama.cpt@gmail.com' && mail.subject.includes(enquiry.reference)));
  assert(received.some(mail => mail.subject.includes(enquiry.reference) && !mail.text.includes('private details') && !mail.text.includes('0712345678')));
  assert((await call('/api/admin/notifications', 'GET', undefined, 200, true)).result.jobs.some(job => job.enquiryId === enquiry.id && job.event === 'ENQUIRY'));
  mode = 'reject';
  const failedEnquiry = (await call('/api/enquiries', 'POST', { ...enquiryPayload, requestId: randomUUID() }, 201)).result;
  await processOutboxOnce(db);
  const [[failedJob]] = await db.execute("SELECT id,status FROM notification_outbox WHERE enquiry_id=? AND event_type='ENQUIRY'", [failedEnquiry.id]);
  assert.equal(failedJob.status, 'FAILED');
  const reissuedEnquiry = (await call(`/api/admin/notifications/${failedJob.id}/reissue`, 'POST', { requestId: randomUUID() }, 201, true)).result;
  mode = 'accept';
  await processOutboxOnce(db);
  const [[reissuedJob]] = await db.execute('SELECT status FROM notification_outbox WHERE id=?', [reissuedEnquiry.id]);
  assert.equal(reissuedJob.status, 'ACCEPTED');
  console.log('Casa notifications integration: request, confirmation, reminders, cancellation, versioning, worker race/restart, retry, unknown/reissue passed');
} finally {
  child.kill();
  await db.end();
  await new Promise(resolve => fake.close(resolve));
  await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await admin.end();
}
