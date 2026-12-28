import { randomUUID } from 'node:crypto';
import { HttpError, bad, requestId } from './api-utils.mjs';
import { recordAdminAudit } from './operations.mjs';
import { sendCasaMail, smtpConfiguration } from './email-transport.mjs';

const staffAddress = 'casahijama.cpt@gmail.com';
const gatewayDefault = 'http://127.0.0.1:2525/api/email/send';
const lockName = 'casa_order_notice_worker';
const sendEnabled = () => process.env.CASA_EMAIL_ENABLED === 'true' &&
  process.env.CASA_ORDER_NOTICE_ENABLED === 'true' &&
  process.env.CASA_ORDER_NOTICE_POLICY_APPROVED === 'true' && smtpConfiguration().ready;

export async function ensureOrderNoticeSchema(connection) {
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='notification_version'`);
  if (!columns.length) await connection.query('ALTER TABLE orders ADD COLUMN notification_version INT UNSIGNED NOT NULL DEFAULT 1');
  await connection.query(`CREATE TABLE IF NOT EXISTS order_notice_outbox (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    order_version INT UNSIGNED NOT NULL,
    event_type ENUM('COMPLETION') NOT NULL,
    logical_key VARCHAR(150) NOT NULL,
    recipient_email VARCHAR(254) NULL,
    snapshot_json TEXT NOT NULL,
    status ENUM('MANUAL_CONTACT','HELD','CLAIMED','FAILED','UNKNOWN','ACCEPTED','OBSOLETE') NOT NULL,
    due_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    next_attempt_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    claim_token CHAR(36) NULL,
    claim_expires_at TIMESTAMP NULL,
    gateway_message_id VARCHAR(180) NULL,
    last_error_code VARCHAR(80) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_order_notice_logical (logical_key),
    INDEX idx_order_notice_due (status,next_attempt_at,id),
    INDEX idx_order_notice_order (order_id,id),
    CONSTRAINT fk_order_notice_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT chk_order_notice_owner CHECK (event_type='COMPLETION')
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_notice_reissues (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    source_job_id BIGINT NOT NULL,
    new_job_id BIGINT NOT NULL,
    request_id CHAR(36) NOT NULL,
    actor_admin_id INT NOT NULL,
    duplicate_risk_acknowledged TINYINT(1) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_order_notice_reissue_request (request_id),
    UNIQUE KEY uq_order_notice_reissue_source (source_job_id),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (source_job_id) REFERENCES order_notice_outbox(id),
    FOREIGN KEY (new_job_id) REFERENCES order_notice_outbox(id),
    FOREIGN KEY (actor_admin_id) REFERENCES admin_users(id)
  ) ENGINE=InnoDB`);
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', ['015-order-completion-notices']);
}

// Call only while holding the order FOR UPDATE. This is the first lock in every
// order-notice mutation. Accepted sends are historical facts and stay accepted.
export async function advanceOrderNoticeVersion(connection, orderId, reason = 'ORDER_CHANGED') {
  await connection.execute('UPDATE orders SET notification_version=notification_version+1 WHERE id=?', [orderId]);
  await connection.execute(`UPDATE order_notice_outbox SET status='OBSOLETE',last_error_code=?,
    claim_token=NULL,claim_expires_at=NULL WHERE order_id=? AND status IN ('HELD','CLAIMED','FAILED','MANUAL_CONTACT')`,
  [reason, orderId]);
}

export async function enqueueOrderCompletionNotice(connection, orderId) {
  const [[order]] = await connection.execute(`SELECT id,reference,customer_email,fulfillment_method,notification_version,status
    FROM orders WHERE id=?`, [orderId]);
  const [[proof]] = await connection.execute(`SELECT source,UNIX_TIMESTAMP(recorded_at) AS recorded_epoch FROM order_fulfillment_records WHERE order_id=?`, [orderId]);
  const [[correction]] = await connection.execute('SELECT id FROM order_fulfillment_corrections WHERE order_id=? ORDER BY id DESC LIMIT 1', [orderId]);
  if (order?.status !== 'FULFILLED' || proof?.source !== 'AT_COMPLETION' || correction) {
    throw new HttpError(409, 'COMPLETION_CHANGED', 'The current completion proof does not support a buyer notice.');
  }
  const recipient = order.customer_email?.trim().toLowerCase() || null;
  const status = recipient ? 'HELD' : 'MANUAL_CONTACT';
  const snapshot = JSON.stringify({ reference: order.reference, method: order.fulfillment_method,
    recordedAt: new Date(Number(proof.recorded_epoch) * 1000).toISOString(), version: Number(order.notification_version) });
  await connection.execute(`INSERT INTO order_notice_outbox
    (order_id,order_version,event_type,logical_key,recipient_email,snapshot_json,status)
    VALUES (?,?,'COMPLETION',?,?,?,?)`,
  [orderId, order.notification_version, `order:${orderId}:completion:${order.notification_version}`,
    recipient, snapshot, status]);
  return status;
}

async function currentProof(connection, orderId) {
  const [[proof]] = await connection.execute('SELECT source,UNIX_TIMESTAMP(recorded_at) AS recorded_epoch FROM order_fulfillment_records WHERE order_id=?', [orderId]);
  const [[correction]] = await connection.execute('SELECT id FROM order_fulfillment_corrections WHERE order_id=? ORDER BY id DESC LIMIT 1', [orderId]);
  return proof?.source === 'AT_COMPLETION' && !correction ? proof : null;
}

function eligible(order, job, proof) {
  if (!order || !proof || order.status !== 'FULFILLED' || !order.customer_email ||
      Number(order.notification_version) !== Number(job.order_version) ||
      order.customer_email.trim().toLowerCase() !== job.recipient_email?.toLowerCase()) return false;
  let snapshot;
  try { snapshot = JSON.parse(job.snapshot_json); } catch { return false; }
  return snapshot.reference === order.reference && snapshot.method === order.fulfillment_method &&
    String(snapshot.recordedAt) === new Date(Number(proof.recorded_epoch) * 1000).toISOString() && Number(snapshot.version) === Number(order.notification_version);
}

function mailFor(job) {
  const snapshot = JSON.parse(job.snapshot_json);
  const event = snapshot.method === 'delivery' ? 'delivery' : 'collection';
  return { to: [job.recipient_email], subject: `Casa Hijama order ${snapshot.reference} completion`,
    text: `Casa Hijama recorded your order ${snapshot.reference} as completed by ${event} at ${snapshot.recordedAt} (UTC).\n\nIf this does not match what happened, please reply to Casa Hijama or contact us on WhatsApp. This message confirms our record, not receipt of this email.`,
    replyTo: staffAddress };
}

async function withDeadlockRetry(fn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await fn(); } catch (error) {
      if (!['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error.code) || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
}

async function claimOne(db, id) {
  return withDeadlockRetry(async () => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[owner]] = await connection.execute('SELECT order_id FROM order_notice_outbox WHERE id=?', [id]);
      if (!owner) { await connection.rollback(); return null; }
      const [[order]] = await connection.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [owner.order_id]);
      const [[job]] = await connection.execute('SELECT *,next_attempt_at<=CURRENT_TIMESTAMP() AS retry_ready FROM order_notice_outbox WHERE id=? FOR UPDATE', [id]);
      if (!job || !['HELD','FAILED'].includes(job.status) || Number(job.attempts) >= 5 ||
          !job.retry_ready) { await connection.rollback(); return null; }
      const proof = await currentProof(connection, owner.order_id);
      if (!eligible(order, job, proof)) {
        await connection.execute("UPDATE order_notice_outbox SET status='OBSOLETE',last_error_code='ORDER_CHANGED' WHERE id=?", [id]);
        await connection.commit(); return null;
      }
      const claim = randomUUID();
      await connection.execute(`UPDATE order_notice_outbox SET status='CLAIMED',claim_token=?,
        claim_expires_at=DATE_ADD(CURRENT_TIMESTAMP(), INTERVAL 5 MINUTE),attempts=attempts+1 WHERE id=?`, [claim, id]);
      await connection.commit(); return claim;
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });
}

async function handoff(db, id, claim, { beforeHandoff } = {}) {
    const connection = await db.getConnection();
    let sent = false;
    try {
      await connection.beginTransaction();
      const [[owner]] = await connection.execute('SELECT order_id FROM order_notice_outbox WHERE id=?', [id]);
      if (!owner) { await connection.rollback(); return; }
      const [[order]] = await connection.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [owner.order_id]);
      const [[job]] = await connection.execute('SELECT * FROM order_notice_outbox WHERE id=? FOR UPDATE', [id]);
      if (!job || job.status !== 'CLAIMED' || job.claim_token !== claim) { await connection.rollback(); return; }
      const proof = await currentProof(connection, owner.order_id);
      if (!eligible(order, job, proof)) {
        await connection.execute("UPDATE order_notice_outbox SET status='OBSOLETE',claim_token=NULL,claim_expires_at=NULL,last_error_code='ORDER_CHANGED' WHERE id=?", [id]);
        await connection.commit(); return;
      }
      if (!sendEnabled()) {
        await connection.execute("UPDATE order_notice_outbox SET status='HELD',claim_token=NULL,claim_expires_at=NULL,attempts=attempts-1 WHERE id=?", [id]);
        await connection.commit(); return;
      }
      if (beforeHandoff) await beforeHandoff(job);
      let status = 'UNKNOWN', code = 'AMBIGUOUS_SEND', messageId = null, retry = false;
      try {
        sent = true;
        const response = await sendCasaMail(mailFor(job), { gatewayUrl: () => process.env.CASA_EMAIL_GATEWAY_URL || gatewayDefault });
        if (response.ok) {
          let result;
          try { result = await response.json(); } catch { /* Uncertain acknowledgement. */ }
          if (result?.success === true && typeof result.messageId === 'string' && result.messageId) {
            status = 'ACCEPTED'; code = null; messageId = result.messageId.slice(0, 180);
          } else code = 'INVALID_ACK';
        } else code = `GATEWAY_${response.status}_UNVERIFIED`;
      } catch (error) {
        if (error?.preSend === true || error?.cause?.code === 'ECONNREFUSED') {
          status = 'FAILED'; code = error?.code?.startsWith('SMTP_') ? error.code : 'GATEWAY_UNREACHABLE'; retry = true;
        }
      }
      await connection.execute(`UPDATE order_notice_outbox SET status=?,last_error_code=?,gateway_message_id=?,
        claim_token=NULL,claim_expires_at=NULL,next_attempt_at=DATE_ADD(CURRENT_TIMESTAMP(), INTERVAL ? SECOND) WHERE id=?`,
      [status, code, messageId, retry ? Math.min(3600, 60 * 2 ** Math.min(Number(job.attempts),5)) : 0, id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      // A sent but uncommitted handoff is ambiguous. The claim expires into
      // UNKNOWN and cannot be retried automatically. Never replay this body.
      throw error;
    } finally { connection.release(); }
}

export async function processOrderNoticesOnce(db, options = {}) {
  if (!sendEnabled()) return { enabled: false, processed: 0 };
  const connection = await db.getConnection();
  let leader = false;
  try {
    const [[lock]] = await connection.query('SELECT GET_LOCK(?,0) AS acquired', [lockName]);
    if (Number(lock.acquired) !== 1) return { busy: true };
    leader = true;
    const [expired] = await connection.query(`SELECT id,order_id FROM order_notice_outbox WHERE status='CLAIMED'
      AND claim_expires_at < CURRENT_TIMESTAMP() ORDER BY id LIMIT 20`);
    for (const row of expired) await withDeadlockRetry(async () => {
      const transaction = await db.getConnection();
      try {
        await transaction.beginTransaction();
        await transaction.execute('SELECT id FROM orders WHERE id=? FOR UPDATE', [row.order_id]);
        const [[job]] = await transaction.execute('SELECT status,claim_expires_at FROM order_notice_outbox WHERE id=? FOR UPDATE', [row.id]);
        if (job?.status === 'CLAIMED') await transaction.execute(`UPDATE order_notice_outbox SET status='UNKNOWN',
          last_error_code='CLAIM_EXPIRED',claim_token=NULL,claim_expires_at=NULL WHERE id=? AND claim_expires_at<CURRENT_TIMESTAMP()`, [row.id]);
        await transaction.commit();
      } catch (error) { await transaction.rollback(); throw error; }
      finally { transaction.release(); }
    });
    const [jobs] = await connection.query(`SELECT id FROM order_notice_outbox WHERE status IN ('HELD','FAILED')
      AND due_at<=CURRENT_TIMESTAMP() AND next_attempt_at<=CURRENT_TIMESTAMP() AND attempts<5 ORDER BY due_at,id LIMIT 20`);
    let processed = 0;
    for (const job of jobs) {
      const token = await claimOne(db, job.id);
      if (token) { await handoff(db, job.id, token, options); processed++; }
    }
    return { processed };
  } finally {
    if (leader) await connection.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
    connection.release();
  }
}

export const orderNoticeIssueSql = `(j.status IN ('FAILED','UNKNOWN','MANUAL_CONTACT') AND NOT EXISTS
  (SELECT 1 FROM order_notice_reissues r WHERE r.source_job_id=j.id))`;

export async function markOrderNoticeHandled(db, id, actor) {
  return withDeadlockRetry(async () => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[owner]] = await connection.execute('SELECT order_id FROM order_notice_outbox WHERE id=?', [id]);
      if (!owner) throw new HttpError(404, 'NOT_FOUND', 'Order notice not found.');
      await connection.execute('SELECT id FROM orders WHERE id=? FOR UPDATE', [owner.order_id]);
      const [[job]] = await connection.execute('SELECT status,last_error_code FROM order_notice_outbox WHERE id=? FOR UPDATE', [id]);
      if (job.status === 'OBSOLETE' && job.last_error_code === 'STAFF_HANDLED') { await connection.rollback(); return { id, handled: true, repeated: true }; }
      if (!['FAILED','UNKNOWN','MANUAL_CONTACT'].includes(job.status)) throw new HttpError(409, 'NOTICE_STATE', 'This notice no longer needs review. Refresh to see its current status.');
      const [[reissue]] = await connection.execute('SELECT id FROM order_notice_reissues WHERE source_job_id=? LIMIT 1 FOR UPDATE', [id]);
      if (reissue) throw new HttpError(409, 'ALREADY_REISSUED', 'This message was already reissued as a new job. Refresh to see the new job before deciding.');
      await connection.execute(`UPDATE order_notice_outbox SET status='OBSOLETE',last_error_code='STAFF_HANDLED',
        claim_token=NULL,claim_expires_at=NULL WHERE id=?`, [id]);
      await recordAdminAudit(connection, { actor, action: 'ORDER_NOTICE_HANDLED', subjectType: 'ORDER', subjectId: owner.order_id,
        details: { fromStatus: job.status, toStatus: 'OBSOLETE', reason: 'Staff marked this order message as handled. No email was sent.' } });
      await connection.commit();
      return { id, handled: true, repeated: false };
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });
}

export async function orderNoticeStatus(db, offset = 0, issuesOnly = false) {
  const [fetched] = await db.execute(`SELECT j.id,j.order_id,j.order_version,j.event_type,j.status,j.attempts,j.last_error_code,
    j.created_at,j.updated_at,o.reference,o.status AS order_status,${orderNoticeIssueSql} AS needs_review FROM order_notice_outbox j
    JOIN orders o ON o.id=j.order_id ${issuesOnly ? `WHERE ${orderNoticeIssueSql}` : ''}
    ORDER BY j.id DESC LIMIT 201 OFFSET ?`, [offset]);
  return { enabled: sendEnabled(), nextOffset: fetched.length > 200 ? offset + 200 : null,
    jobs: fetched.slice(0, 200).map(row => ({ id: row.id, orderId: row.order_id,
    orderVersion: row.order_version, event: row.event_type, status: row.status, needsReview: Boolean(row.needs_review), attempts: row.attempts,
    lastErrorCode: row.last_error_code, reference: row.reference, orderStatus: row.order_status,
    createdAt: row.created_at, updatedAt: row.updated_at })) };
}

export async function reissueOrderNotice(db, id, input, actor) {
  const unique = requestId(input.requestId);
  if (!unique) throw bad('A request ID is required.');
  if (input.acknowledgeDuplicateRisk !== true) throw bad('Confirm that this email might already have arrived.');
  return withDeadlockRetry(async () => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[owner]] = await connection.execute('SELECT order_id FROM order_notice_outbox WHERE id=?', [id]);
      if (!owner) throw new HttpError(404, 'NOT_FOUND', 'Order notice not found.');
      const [[order]] = await connection.execute('SELECT * FROM orders WHERE id=? FOR UPDATE', [owner.order_id]);
      const [[job]] = await connection.execute('SELECT * FROM order_notice_outbox WHERE id=? FOR UPDATE', [id]);
      const [[prior]] = await connection.execute('SELECT new_job_id,source_job_id FROM order_notice_reissues WHERE request_id=?', [unique]);
      if (prior) {
        if (Number(prior.source_job_id) !== Number(id)) throw new HttpError(409, 'REQUEST_ID_REUSED', 'This request ID belongs to another notice.');
        await connection.rollback(); return { id: prior.new_job_id, repeated: true };
      }
      if (!['FAILED','UNKNOWN'].includes(job?.status)) throw new HttpError(409, 'NOTICE_STATE', 'Only a failed or uncertain current notice can be reissued.');
      if (!eligible(order, job, await currentProof(connection, owner.order_id))) throw new HttpError(409, 'NOTICE_OBSOLETE', 'This order changed. Do not resend the old completion notice.');
      const [created] = await connection.execute(`INSERT INTO order_notice_outbox
        (order_id,order_version,event_type,logical_key,recipient_email,snapshot_json,status)
        VALUES (?,?,'COMPLETION',?,?,?,'HELD')`,
      [job.order_id, job.order_version, `order:${job.order_id}:completion:${job.order_version}:reissue:${unique}`, job.recipient_email, job.snapshot_json]);
      await connection.execute(`INSERT INTO order_notice_reissues
        (order_id,source_job_id,new_job_id,request_id,actor_admin_id,duplicate_risk_acknowledged)
        VALUES (?,?,?,?,?,1)`, [job.order_id,id,created.insertId,unique,actor.id]);
      if (job.status === 'FAILED') await connection.execute("UPDATE order_notice_outbox SET status='OBSOLETE',last_error_code='MANUAL_REISSUE' WHERE id=?", [id]);
      await recordAdminAudit(connection, { actor, action: 'ORDER_NOTICE_REISSUED', subjectType: 'ORDER',
        subjectId: job.order_id, details: { reason: 'Staff accepted duplicate-delivery risk and reissued current order completion notice.' } });
      await connection.commit(); return { id: created.insertId, status: 'HELD', repeated: false };
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  });
}
