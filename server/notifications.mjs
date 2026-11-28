import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { HttpError, bad, email, requestId } from './api-utils.mjs';
import { recordAdminAudit } from './operations.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';

const staffAddress = 'casahijama.cpt@gmail.com';
const gatewayDefault = 'http://127.0.0.1:2525/api/email/send';
const workerLock = 'casa_notification_worker';

function utcSql(date) { return new Date(date).toISOString().slice(0, 19).replace('T', ' '); }
function instant(date, minute) {
  return Date.parse(`${date}T${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00+02:00`);
}
function snapshot(row) {
  return { reference: row.reference, bookingId: row.id, name: row.customer_name,
    service: row.service_name, date: row.booking_date,
    time: `${String(Math.floor(row.start_minute / 60)).padStart(2, '0')}:${String(row.start_minute % 60).padStart(2, '0')}` };
}
async function insertJob(connection, row, event, role, recipient, version, dueAt, content, suffix = '') {
  const key = `${row.id}:${event}:${role}:${event === 'REQUEST' ? 'original' : version}${suffix}`;
  await connection.execute(`INSERT INTO notification_outbox
    (booking_id,logical_key,event_type,recipient_role,recipient_email,schedule_version,snapshot_json,due_at,next_attempt_at)
    VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id`,
  [row.id, key, event, role, recipient, version, JSON.stringify(content), utcSql(dueAt), utcSql(dueAt)]);
}

export async function enqueueRequestNotice(connection, row) {
  await insertJob(connection, row, 'REQUEST', 'STAFF', staffAddress, Number(row.notification_version) || 1,
    Date.now(), { ...snapshot(row), submittedAt: new Date().toISOString() });
}

export async function enqueueEnquiryNotice(connection, row) {
  const due = utcSql(Date.now());
  await connection.execute(`INSERT INTO notification_outbox
    (booking_id,enquiry_id,logical_key,event_type,recipient_role,recipient_email,schedule_version,snapshot_json,due_at,next_attempt_at)
    VALUES (NULL,?,?,?,?,?,?,?, ?,?) ON DUPLICATE KEY UPDATE id=id`,
  [row.id, `enquiry:${row.id}:staff`, 'ENQUIRY', 'STAFF', staffAddress, 1,
    JSON.stringify({ reference: row.reference, name: row.customer_name, category: row.category, submittedAt: new Date().toISOString() }), due, due]);
}

export async function invalidateStateBoundNotices(connection, bookingId) {
  await connection.execute(`UPDATE notification_outbox SET status='SKIPPED', last_error_code='SCHEDULE_CHANGED'
    WHERE booking_id=? AND event_type IN ('CONFIRM','REMINDER') AND status IN ('PENDING','FAILED','CLAIMED')`, [bookingId]);
}

export async function enqueueConfirmationNotices(connection, row) {
  const version = Number(row.notification_version);
  const at = instant(row.booking_date, row.start_minute);
  if (at <= Date.now()) return;
  const content = snapshot(row);
  const reminderDue = Math.max(Date.now(), at - 24 * 60 * 60 * 1000);
  for (const [role, recipient] of [['STAFF', staffAddress], ['CUSTOMER', row.customer_email]]) {
    if (!recipient) continue;
    await insertJob(connection, row, 'CONFIRM', role, recipient, version, Date.now(), content);
    await insertJob(connection, row, 'REMINDER', role, recipient, version, reminderDue, content);
  }
}

function mailFor(job) {
  const content = JSON.parse(job.snapshot_json);
  const cms = `https://casahijema.com/admin`; // Staff sign-in is required.
  if (job.event_type === 'ENQUIRY') return {
    to: [job.recipient_email],
    subject: `Casa Hijama preferred-time enquiry ${content.reference}`,
    text: `A preferred-time booking enquiry was sent to Casa Hijama.\nReference: ${content.reference}\nSubmitted: ${content.submittedAt}\nVisitor: ${content.name}\n\nNo appointment slot is held. Sign in at ${cms} to read the current enquiry and contact the visitor.`,
    replyTo: staffAddress,
  };
  const when = `${content.date} at ${content.time} (Africa/Johannesburg)`;
  let subject;
  let text;
  if (job.event_type === 'REQUEST') {
    subject = `Casa Hijama appointment request ${content.reference}`;
    text = `A booking request was submitted to Casa Hijama.\nReference: ${content.reference}\nSubmitted: ${content.submittedAt}\nOriginal requested time: ${when}\nTreatment: ${content.service}\nVisitor: ${content.name}\n\nThis is a historical request notice. Its status or time may have changed. Sign in at ${cms} and check the current booking before contacting the visitor.`;
  } else if (job.event_type === 'CONFIRM') {
    subject = `Casa Hijama appointment confirmed ${content.reference}`;
    text = job.recipient_role === 'STAFF'
      ? `Appointment confirmed.\nReference: ${content.reference}\nVisitor: ${content.name}\nTreatment: ${content.service}\nTime: ${when}\n\nCheck the current booking at ${cms}.`
      : `Your Casa Hijama appointment has been confirmed.\nReference: ${content.reference}\nTreatment: ${content.service}\nTime: ${when}\n\nIf these details need changing, please contact Casa Hijama. This email is not medical advice.`;
  } else {
    subject = `Casa Hijama appointment reminder ${content.reference}`;
    text = job.recipient_role === 'STAFF'
      ? `Appointment reminder.\nReference: ${content.reference}\nVisitor: ${content.name}\nTime: ${when}\n\nCheck the current booking at ${cms}.`
      : `A reminder of your confirmed Casa Hijama appointment.\nReference: ${content.reference}\nTime: ${when}\n\nPlease contact Casa Hijama if your plans have changed.`;
  }
  return { to: [job.recipient_email], subject, text, replyTo: staffAddress };
}

function gatewayUrl() {
  const configured = process.env.CASA_EMAIL_GATEWAY_URL;
  if (!configured) return gatewayDefault;
  const url = new URL(configured);
  if (process.env.NODE_ENV === 'production' || url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) {
    throw new Error('Invalid local email gateway configuration');
  }
  return configured;
}

async function mark(connection, id, status, code = null, messageId = null, delaySeconds = 0) {
  await connection.execute(`UPDATE notification_outbox SET status=?,last_error_code=?,gateway_message_id=?,
    claim_token=NULL,claim_expires_at=NULL,next_attempt_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND)
    WHERE id=? AND status='CLAIMED'`, [status, code, messageId, delaySeconds, id]);
}

async function sendClaimed(db, job) {
  const connection = await db.getConnection();
  let locked = false;
  try {
    try { await acquireScheduleLock(connection); }
    catch (error) {
      await mark(connection, job.id, 'FAILED', error.code === 'SCHEDULE_BUSY' ? 'SCHEDULE_BUSY' : 'PRE_SEND_ERROR', null, 60);
      return;
    }
    locked = true;
    const [[currentJob]] = await connection.execute('SELECT * FROM notification_outbox WHERE id=?', [job.id]);
    if (!currentJob || currentJob.status !== 'CLAIMED' || currentJob.claim_token !== job.claim_token) return;
    let obsolete = false;
    if (job.event_type === 'ENQUIRY') {
      const [[enquiry]] = await connection.execute('SELECT id FROM enquiries WHERE id=?', [job.enquiry_id]);
      obsolete = !enquiry;
    } else {
      const [[booking]] = await connection.execute('SELECT status,notification_version,customer_email,booking_date,start_minute FROM bookings WHERE id=?', [job.booking_id]);
      const start = booking ? instant(booking.booking_date, booking.start_minute) : 0;
      obsolete = !booking || (job.event_type !== 'REQUEST' && (
        booking.status !== 'CONFIRMED' || Number(booking.notification_version) !== Number(job.schedule_version)
        || (job.recipient_role === 'CUSTOMER' && booking.customer_email !== job.recipient_email)
        || start <= Date.now()
      ));
    }
    if (obsolete) {
      await mark(connection, job.id, 'SKIPPED', 'OBSOLETE');
      return;
    }
    try {
      const response = await fetch(gatewayUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mailFor(job)), signal: AbortSignal.timeout(5000) });
      if (!response.ok) {
        await mark(connection, job.id, job.attempts >= 5 ? 'FAILED' : 'FAILED', `GATEWAY_${response.status}`, null, Math.min(3600, 60 * 2 ** Math.min(job.attempts, 5)));
        return;
      }
      let result;
      try { result = await response.json(); } catch { await mark(connection, job.id, 'UNKNOWN', 'INVALID_ACK'); return; }
      if (result?.success !== true || typeof result.messageId !== 'string') {
        await mark(connection, job.id, 'UNKNOWN', 'INVALID_ACK');
        return;
      }
      await mark(connection, job.id, 'ACCEPTED', null, result.messageId.slice(0, 180));
    } catch (error) {
      const preSendFailure = error?.cause?.code === 'ECONNREFUSED';
      await mark(connection, job.id, preSendFailure ? 'FAILED' : 'UNKNOWN', preSendFailure ? 'GATEWAY_UNREACHABLE' : 'AMBIGUOUS_SEND', null,
        preSendFailure ? Math.min(3600, 60 * 2 ** Math.min(job.attempts, 5)) : 0);
    }
  } finally {
    if (locked) await releaseScheduleLock(connection);
    connection.release();
  }
}

export async function processOutboxOnce(db, { beforeHandoff } = {}) {
  const connection = await db.getConnection();
  let locked = false;
  try {
    const [[leader]] = await connection.query('SELECT GET_LOCK(?, 0) AS acquired', [workerLock]);
    if (Number(leader.acquired) !== 1) return { busy: true };
    locked = true;
    await connection.query(`UPDATE notification_outbox SET status='UNKNOWN',last_error_code='CLAIM_EXPIRED',claim_token=NULL
      WHERE status='CLAIMED' AND claim_expires_at < UTC_TIMESTAMP()`);
    const [rows] = await connection.query(`SELECT * FROM notification_outbox
      WHERE status IN ('PENDING','FAILED') AND due_at <= UTC_TIMESTAMP() AND next_attempt_at <= UTC_TIMESTAMP()
        AND attempts < 5 ORDER BY due_at,id LIMIT 20`);
    for (const row of rows) {
      const claim = randomUUID();
      const [updated] = await connection.execute(`UPDATE notification_outbox SET status='CLAIMED',claim_token=?,
        claim_expires_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE),attempts=attempts+1
        WHERE id=? AND status IN ('PENDING','FAILED')`, [claim, row.id]);
      if (!updated.affectedRows) continue;
      if (beforeHandoff) await beforeHandoff(row);
      await sendClaimed(db, { ...row, claim_token: claim, attempts: row.attempts + 1 });
    }
    await connection.query(`INSERT INTO notification_worker_state (id,last_run_at,last_error_code) VALUES (1,UTC_TIMESTAMP(),NULL)
      ON DUPLICATE KEY UPDATE last_run_at=UTC_TIMESTAMP(),last_error_code=NULL`);
    return { processed: rows.length };
  } catch (error) {
    try { await connection.execute(`INSERT INTO notification_worker_state (id,last_run_at,last_error_code)
      VALUES (1,UTC_TIMESTAMP(),?) ON DUPLICATE KEY UPDATE last_run_at=UTC_TIMESTAMP(),last_error_code=?`,
    [String(error?.code || error?.name || 'UNKNOWN').slice(0, 80), String(error?.code || error?.name || 'UNKNOWN').slice(0, 80)]); } catch { /* Database may be unavailable. */ }
    throw error;
  } finally {
    if (locked) await connection.query('SELECT RELEASE_LOCK(?)', [workerLock]);
    connection.release();
  }
}

export function startOutboxWorker(readyDb) {
  if (process.env.CASA_EMAIL_ENABLED !== 'true') return null;
  let running = false;
  const poll = async () => {
    if (running) return;
    running = true;
    try { const db = await readyDb(); if (db) await processOutboxOnce(db); }
    catch (error) { console.error('Casa email worker:', error?.code || error?.name || 'unknown'); }
    finally { running = false; }
  };
  void poll();
  const timer = setInterval(poll, Math.max(1000, Number(process.env.CASA_EMAIL_POLL_MS) || 60000));
  timer.unref();
  return () => clearInterval(timer);
}

export async function notificationReadiness(db) {
  if (process.env.CASA_EMAIL_ENABLED !== 'true') return { ready: false, reason: 'Email notifications are disabled.' };
  const [[state]] = await db.query(`SELECT last_run_at,last_error_code,
    TIMESTAMPDIFF(SECOND,last_run_at,UTC_TIMESTAMP()) AS age_seconds
    FROM notification_worker_state WHERE id=1`);
  if (!state?.last_run_at || state.last_error_code || Number(state.age_seconds) > 300) {
    return { ready: false, reason: 'The email notification worker has not completed a healthy run recently.' };
  }
  const [[due]] = await db.query(`SELECT TIMESTAMPDIFF(SECOND,MIN(due_at),UTC_TIMESTAMP()) AS age_seconds
    FROM notification_outbox WHERE status IN ('PENDING','FAILED') AND due_at < UTC_TIMESTAMP()`);
  if (Number(due.age_seconds || 0) > 300) return { ready: false, reason: 'Email notifications are running late. Resolve the queue before opening live booking.' };
  return { ready: true, reason: null };
}

export async function notificationStatus(db) {
  const [jobs] = await db.query(`SELECT id,booking_id,enquiry_id,event_type,recipient_role,recipient_email,schedule_version,status,
    due_at,next_attempt_at,attempts,gateway_message_id,last_error_code,created_at,updated_at
    FROM notification_outbox ORDER BY id DESC LIMIT 200`);
  const [[health]] = await db.query(`SELECT w.last_run_at,w.last_error_code,
    (SELECT TIMESTAMPDIFF(SECOND,MIN(due_at),UTC_TIMESTAMP()) FROM notification_outbox
     WHERE status IN ('PENDING','FAILED') AND due_at < UTC_TIMESTAMP()) AS oldest_due_age_seconds
    FROM notification_worker_state w WHERE w.id=1`);
  const [testSends] = await db.query(`SELECT id,recipient_email,status,gateway_message_id,last_error_code,
    receipt_expires_at,receipt_verified_at,receipt_attempts,created_at,updated_at
    FROM notification_test_sends ORDER BY id DESC LIMIT 20`);
  return { enabled: process.env.CASA_EMAIL_ENABLED === 'true', gateway: 'GoDaddy local transactional gateway',
    lastRunAt: health?.last_run_at ?? null, lastErrorCode: health?.last_error_code ?? null,
    oldestDueAgeSeconds: health?.oldest_due_age_seconds ?? null,
    late: Number(health?.oldest_due_age_seconds || 0) > 300,
    testSends: testSends.map(row => ({ id: row.id, recipientEmail: row.recipient_email, status: row.status,
      gatewayMessageId: row.gateway_message_id, lastErrorCode: row.last_error_code,
      receiptExpiresAt: row.receipt_expires_at, receiptVerifiedAt: row.receipt_verified_at,
      receiptAttempts: row.receipt_attempts, createdAt: row.created_at, updatedAt: row.updated_at })),
    jobs: jobs.map(row => ({ id: row.id, bookingId: row.booking_id, enquiryId: row.enquiry_id, event: row.event_type, recipientRole: row.recipient_role,
      recipientEmail: row.recipient_email, scheduleVersion: row.schedule_version, status: row.status,
      dueAt: row.due_at, nextAttemptAt: row.next_attempt_at, attempts: row.attempts,
      gatewayMessageId: row.gateway_message_id, lastErrorCode: row.last_error_code, createdAt: row.created_at, updatedAt: row.updated_at })) };
}

export async function sendControlledTestEmail(db, input, adminId) {
  const unique = requestId(input.requestId);
  if (!unique) throw bad('A request ID is required.');
  if (input.acknowledgeExternalSend !== true) throw bad('Confirm that this test will send a real email to the selected controlled inbox.');
  const recipient = email(input.recipient, true);
  const allowed = new Set([staffAddress, ...(process.env.CASA_EMAIL_TEST_RECIPIENTS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean)]);
  if (!allowed.has(recipient)) throw new HttpError(403, 'RECIPIENT_NOT_ALLOWED', 'Choose an allowlisted controlled inbox.');
  const receiptCode = randomBytes(6).toString('hex').toUpperCase();
  const receiptHash = createHash('sha256').update(receiptCode).digest('hex');
  let id;
  const connection = await db.getConnection();
  // Serialise all controlled test sends so the durable hourly quota and
  // per-recipient active-code check cannot race across app workers.
  const lockName = 'casa_email_test_sends';
  let locked = false;
  try {
    const [[lock]] = await connection.query('SELECT GET_LOCK(?,5) AS acquired', [lockName]);
    if (Number(lock.acquired) !== 1) throw new HttpError(503, 'EMAIL_TEST_BUSY', 'Another test is starting. Try again shortly.');
    locked = true;
    const [[existing]] = await connection.execute('SELECT id,recipient_email,status,gateway_message_id,last_error_code FROM notification_test_sends WHERE request_id=?', [unique]);
    if (existing) {
      if (existing.recipient_email !== recipient) throw new HttpError(409, 'REQUEST_ID_REUSED', 'This request ID belongs to another recipient.');
      return { id: existing.id, recipientEmail: recipient, status: existing.status,
        gatewayMessageId: existing.gateway_message_id, lastErrorCode: existing.last_error_code, repeated: true };
    }
    const [[active]] = await connection.execute(`SELECT id FROM notification_test_sends
      WHERE recipient_email=? AND receipt_verified_at IS NULL AND receipt_expires_at > UTC_TIMESTAMP()
      ORDER BY id DESC LIMIT 1`, [recipient]);
    if (active) throw new HttpError(409, 'ACTIVE_TEST_EXISTS', `Test #${active.id} is still active for this inbox. Enter its code or wait for it to expire before sending another.`);
    const [[hour]] = await connection.execute(`SELECT COUNT(*) AS attempted FROM notification_test_sends
      WHERE created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)`);
    if (Number(hour.attempted) >= 6) throw new HttpError(429, 'EMAIL_TEST_LIMIT', 'Test email limit reached. Try again in about an hour.');
    const [created] = await connection.execute(`INSERT INTO notification_test_sends
      (request_id,admin_id,recipient_email,receipt_code_hash,receipt_expires_at)
      VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE))`, [unique, adminId, recipient, receiptHash]);
    id = created.insertId;
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    const [[existing]] = await db.execute('SELECT id,recipient_email,status,gateway_message_id,last_error_code FROM notification_test_sends WHERE request_id=?', [unique]);
    if (!existing || existing.recipient_email !== recipient) throw new HttpError(409, 'REQUEST_ID_REUSED', 'This request ID belongs to another recipient.');
    return { id: existing.id, recipientEmail: recipient, status: existing.status,
      gatewayMessageId: existing.gateway_message_id, lastErrorCode: existing.last_error_code, repeated: true };
  } finally {
    if (locked) await connection.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    connection.release();
  }
  let status;
  let code = null;
  let messageId = null;
  try {
    const response = await fetch(gatewayUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: [recipient], subject: `Casa Hijama email delivery test #${id}`,
        text: `This is a controlled delivery test from Casa Hijama. No appointment has been created.\nTest ID: ${id}\n\nTo verify this inbox in the Casa CMS, enter this one-time code within 30 minutes: ${receiptCode}\n\nDo not forward the code. You may reply separately to confirm the reply-to address works.`,
        replyTo: staffAddress }), signal: AbortSignal.timeout(5000) });
    if (!response.ok) { status = 'FAILED'; code = `GATEWAY_${response.status}`; }
    else {
      let result;
      try { result = await response.json(); } catch { /* Ambiguous acknowledgement. */ }
      if (result?.success === true && typeof result.messageId === 'string') {
        status = 'ACCEPTED'; messageId = result.messageId.slice(0, 180);
      } else { status = 'UNKNOWN'; code = 'INVALID_ACK'; }
    }
  } catch (error) {
    const preSend = error?.cause?.code === 'ECONNREFUSED';
    status = preSend ? 'FAILED' : 'UNKNOWN';
    code = preSend ? 'GATEWAY_UNREACHABLE' : 'AMBIGUOUS_SEND';
  }
  await db.execute('UPDATE notification_test_sends SET status=?,gateway_message_id=?,last_error_code=? WHERE id=?', [status, messageId, code, id]);
  return { id, recipientEmail: recipient, status, gatewayMessageId: messageId, lastErrorCode: code, repeated: false };
}

export async function verifyInboxReceipt(db, id, input, actor) {
  const code = String(input?.code || '').trim().toUpperCase();
  if (!/^[A-F0-9]{12}$/.test(code)) throw bad('Enter the 12-character code from the test email.');
  const connection = await db.getConnection();
  let inTransaction = false;
  try {
    await connection.beginTransaction();
    inTransaction = true;
    const [[row]] = await connection.execute(`SELECT id,recipient_email,status,receipt_code_hash,receipt_verified_at,
      receipt_attempts,receipt_expires_at > UTC_TIMESTAMP() AS within_time
      FROM notification_test_sends WHERE id=? FOR UPDATE`, [id]);
    if (!row) throw new HttpError(404, 'NOT_FOUND', 'Test email not found.');
    if (row.receipt_verified_at) { await connection.rollback(); inTransaction = false; return { id, recipientEmail: row.recipient_email, verified: true, repeated: true }; }
    if (!row.receipt_code_hash || !row.within_time || Number(row.receipt_attempts) >= 5) {
      throw new HttpError(409, 'RECEIPT_EXPIRED', 'This code expired or reached its attempt limit. Send a new controlled test email.');
    }
    const supplied = Buffer.from(createHash('sha256').update(code).digest('hex'), 'hex');
    const expected = Buffer.from(row.receipt_code_hash, 'hex');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      await connection.execute('UPDATE notification_test_sends SET receipt_attempts=receipt_attempts+1 WHERE id=?', [id]);
      await connection.commit();
      inTransaction = false;
      throw new HttpError(400, 'INCORRECT_CODE', 'That code did not match the test email. Check the inbox and try again.');
    }
    await connection.execute(`UPDATE notification_test_sends SET receipt_verified_at=UTC_TIMESTAMP(),
      receipt_code_hash=NULL WHERE id=?`, [id]);
    await recordAdminAudit(connection, { actor, action: 'INBOX_RECEIPT_VERIFIED', subjectType: 'NOTIFICATION_TEST', subjectId: id });
    await connection.commit();
    inTransaction = false;
    return { id, recipientEmail: row.recipient_email, verified: true, repeated: false };
  } catch (error) { if (inTransaction) await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function reissueNotification(db, id, input, adminId) {
  const unique = requestId(input.requestId);
  if (!unique) throw bad('A request ID is required.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [previousReissue] = await connection.execute('SELECT new_job_id FROM notification_reissues WHERE request_id=?', [unique]);
    if (previousReissue.length) { await connection.rollback(); return { id: previousReissue[0].new_job_id, repeated: true }; }
    const [rows] = await connection.execute('SELECT * FROM notification_outbox WHERE id=? FOR UPDATE', [id]);
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Email job not found.');
    const job = rows[0];
    if (!['FAILED','UNKNOWN'].includes(job.status)) throw new HttpError(409, 'INVALID_STATE', 'Only failed or uncertain email jobs can be reissued.');
    if (job.status === 'UNKNOWN' && input.acknowledgeDuplicateRisk !== true) throw bad('Acknowledge that an uncertain email may already have been accepted.');
    if (!['REQUEST','ENQUIRY'].includes(job.event_type)) {
      const [[booking]] = await connection.execute('SELECT status,notification_version,customer_email,booking_date,start_minute FROM bookings WHERE id=?', [job.booking_id]);
      if (!booking || booking.status !== 'CONFIRMED' || Number(booking.notification_version) !== Number(job.schedule_version)
        || (job.recipient_role === 'CUSTOMER' && booking.customer_email !== job.recipient_email)
        || instant(booking.booking_date, booking.start_minute) <= Date.now()) {
        throw new HttpError(409, 'OBSOLETE_NOTICE', 'This appointment has changed. Review the current booking before sending another email.');
      }
    }
    if (job.status === 'FAILED') await connection.execute("UPDATE notification_outbox SET status='SKIPPED',last_error_code='MANUAL_REISSUE' WHERE id=?", [id]);
    const [created] = await connection.execute(`INSERT INTO notification_outbox
      (booking_id,enquiry_id,logical_key,event_type,recipient_role,recipient_email,schedule_version,snapshot_json,due_at,next_attempt_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [job.booking_id, job.enquiry_id, `${job.logical_key}:reissue:${unique}`, job.event_type,
      job.recipient_role, job.recipient_email, job.schedule_version, job.snapshot_json, utcSql(Date.now()), utcSql(Date.now())]);
    await connection.execute(`INSERT INTO notification_reissues
      (request_id,original_job_id,new_job_id,admin_id,acknowledged_duplicate_risk) VALUES (?,?,?,?,?)`,
    [unique, id, created.insertId, adminId, input.acknowledgeDuplicateRisk === true ? 1 : 0]);
    await connection.commit();
    return { id: created.insertId, repeated: false };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
