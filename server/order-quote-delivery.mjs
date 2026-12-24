import { createHash, randomUUID } from 'node:crypto';
import { HttpError, bad } from './api-utils.mjs';
import { decryptDeliveryMaterial, expireDueQuotes, quoteLocalTestMode } from './order-quotes.mjs';

const workerLock = 'casa_quote_delivery_worker';
const maxBatch = 20;
const operationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const privateSecretPattern = /(?:#(?:decision|status)=|\b[a-f0-9]{64}\b)/i;
const digest = value => createHash('sha256').update(value).digest('hex');
function normalizedDestination(kind, channel, value) {
  return kind === 'NEW_PHONE' || (kind === 'ORIGINAL_CHANNEL' && channel === 'ORIGINAL_PHONE')
    ? String(value || '').replace(/\D/g, '') : String(value || '').trim().toLowerCase();
}
function manualRecipient(order, task, access, method, input) {
  if (access) {
    const kind = access.destination_kind;
    const channel = kind === 'ORIGINAL_CHANNEL' ? access.verified_channel : kind;
    const destination = normalizedDestination(kind, channel, input?.destinationValue);
    const original = normalizedDestination('ORIGINAL_CHANNEL', channel,
      channel === 'ORIGINAL_PHONE' ? order.customer_phone : order.customer_email);
    const hash = digest(`casa-access-destination-v1\0${kind}\0${destination}`);
    if (!destination || (kind === 'ORIGINAL_CHANNEL' && destination !== original) || hash !== access.destination_hash)
      throw new HttpError(409, 'DESTINATION_MISMATCH', 'Use the exact approved destination for this recovery task.');
    return { kind, channel, hash };
  }
  if (method === 'IN_PERSON') {
    if (input?.destinationValue) throw bad('An in-person handoff cannot be recorded as a phone or email delivery.');
    return { kind: 'IN_PERSON', channel: 'IN_PERSON',
      hash: digest(`casa-in-person-recipient-v1\0${order.id}:${task.quote_id}`) };
  }
  const channel = method === 'EMAIL_REPLY' ? 'ORIGINAL_EMAIL' : 'ORIGINAL_PHONE';
  const original = normalizedDestination('ORIGINAL_CHANNEL', channel,
    channel === 'ORIGINAL_PHONE' ? order.customer_phone : order.customer_email);
  const destination = normalizedDestination('ORIGINAL_CHANNEL', channel, input?.destinationValue);
  if (!original || destination !== original)
    throw new HttpError(409, 'DESTINATION_MISMATCH', 'Confirm the original phone or email recipient for this handoff.');
  return { kind: 'ORIGINAL_CHANNEL', channel,
    hash: digest(`casa-access-destination-v1\0ORIGINAL_CHANNEL\0${original}`) };
}
const allowedManualMethods = new Set(['CALLBACK', 'EMAIL_REPLY', 'IN_PERSON', 'WHATSAPP']);
const activeOffer = row => row?.quote_state === 'OFFERED' && Number(row?.quote_valid) === 1 &&
  Number(row?.current_quote_id) === Number(row?.quote_id) &&
  ['REQUESTED', 'CONFIRMED'].includes(row?.order_status);

function localEmailEnabled() {
  return quoteLocalTestMode() && process.env.CASA_QUOTE_LOCAL_EMAIL_WORKER === '1';
}
function gatewayUrl() {
  const url = new URL(process.env.CASA_QUOTE_LOCAL_EMAIL_GATEWAY_URL || 'http://127.0.0.1:2525/api/email/send');
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
      process.env.NODE_ENV !== 'test') throw new Error('Quote test gateway must be local loopback HTTP.');
  return url.toString();
}
async function taskState(connection, taskId, locked = false) {
  const suffix = locked ? ' FOR UPDATE' : '';
  const [[row]] = await connection.execute(`SELECT t.*,q.state AS quote_state,
    q.expires_at>UTC_TIMESTAMP() AS quote_valid,q.decision_token_hash,
    o.reference,o.status AS order_status,o.customer_email,
    (SELECT id FROM order_quote_versions WHERE order_id=o.id ORDER BY version DESC LIMIT 1) AS current_quote_id
    FROM order_quote_delivery_tasks t JOIN order_quote_versions q ON q.id=t.quote_id
    JOIN orders o ON o.id=t.order_id WHERE t.id=?${suffix}`, [taskId]);
  return row;
}
async function skipTask(connection, task, reason) {
  await connection.execute(`UPDATE order_quote_delivery_tasks SET state='SKIPPED',last_error_code=?,
    key_id=NULL,encrypted_decision_secret=NULL,secret_expires_at=NULL,claim_token=NULL,
    claim_expires_at=NULL,resolved_at=UTC_TIMESTAMP() WHERE id=? AND delivery_generation=?`,
  [reason, task.id, task.delivery_generation]);
}
async function failTask(connection, task, code, state = 'FAILED') {
  await connection.execute(`UPDATE order_quote_delivery_tasks SET state=?,last_error_code=?,
    claim_token=NULL,claim_expires_at=NULL,operator_deadline_at=CASE WHEN ?='UNKNOWN'
      THEN LEAST(secret_expires_at,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE)) ELSE operator_deadline_at END
    WHERE id=? AND delivery_generation=? AND claim_token=?`,
  [state, code, state, task.id, task.delivery_generation, task.claim_token]);
}
async function defaultGatewaySend(mail) {
  const response = await fetch(gatewayUrl(), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(mail), signal: AbortSignal.timeout(5000),
  });
  // A non-2xx response does not prove the gateway rejected the message before
  // handoff. Treat it as uncertain so staff must review duplicate-send risk.
  if (!response.ok) return { kind: 'UNKNOWN', code: `GATEWAY_${response.status}` };
  try {
    const result = await response.json();
    if (result?.success === true && typeof result.messageId === 'string' && result.messageId.trim())
      return { kind: 'ACCEPTED', messageId: result.messageId.slice(0, 180) };
  } catch { /* A successful HTTP response without an ack is an uncertain send. */ }
  return { kind: 'UNKNOWN', code: 'INVALID_ACK' };
}

/** Sweep runs even when quote email is gated. It never decrypts or sends. */
export async function sweepQuoteDeliveryMaterial(db) {
  const [expired] = await db.execute(`UPDATE order_quote_delivery_tasks SET
    key_id=NULL,encrypted_decision_secret=NULL,secret_expires_at=NULL,
    state=CASE WHEN state='EMAIL_QUEUED' THEN 'MATERIAL_EXPIRED' ELSE state END,
    last_error_code=CASE WHEN state='EMAIL_QUEUED' THEN 'LINK_REISSUE_REQUIRED' ELSE last_error_code END
    WHERE encrypted_decision_secret IS NOT NULL AND
      (secret_expires_at<=UTC_TIMESTAMP() OR (operator_deadline_at IS NOT NULL AND operator_deadline_at<=UTC_TIMESTAMP()))`);
  const [claims] = await db.execute(`UPDATE order_quote_delivery_tasks SET state='UNKNOWN',
    last_error_code='CLAIM_EXPIRED',claim_token=NULL,claim_expires_at=NULL,
    operator_deadline_at=LEAST(secret_expires_at,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE))
    WHERE state='EMAIL_CLAIMED' AND claim_expires_at<=UTC_TIMESTAMP()`);
  return { scrubbed: expired.affectedRows, abandonedClaims: claims.affectedRows };
}

async function claimOne(db, taskId) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const row = await taskState(connection, taskId, true);
    if (!row || row.state !== 'EMAIL_QUEUED') { await connection.rollback(); return null; }
    if (!activeOffer(row) || row.destination_kind !== 'ORIGINAL_CHANNEL' ||
        !row.recipient_email || row.recipient_email !== row.customer_email) {
      await skipTask(connection, row, 'STALE_OFFER_OR_DESTINATION');
      await connection.commit();
      return null;
    }
    if (!row.key_id || !row.encrypted_decision_secret || !row.secret_expires_at) {
      await connection.execute(`UPDATE order_quote_delivery_tasks SET state='FAILED',
        last_error_code='KEY_OR_MATERIAL_UNAVAILABLE',resolved_at=UTC_TIMESTAMP() WHERE id=?`, [row.id]);
      await connection.commit();
      return null;
    }
    const token = randomUUID();
    await connection.execute(`UPDATE order_quote_delivery_tasks SET state='EMAIL_CLAIMED',claim_token=?,
      claim_expires_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE),attempts=attempts+1
      WHERE id=? AND state='EMAIL_QUEUED' AND delivery_generation=?`, [token, row.id, row.delivery_generation]);
    await connection.commit();
    return { id: row.id, generation: row.delivery_generation, token };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

async function handoffClaim(db, claim, gatewaySend, afterGateway) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const row = await taskState(connection, claim.id, true);
    if (!row || row.delivery_generation !== claim.generation || row.claim_token !== claim.token ||
        row.state !== 'EMAIL_CLAIMED') { await connection.rollback(); return 'STALE'; }
    if (!activeOffer(row) || row.destination_kind !== 'ORIGINAL_CHANNEL' ||
        !row.recipient_email || row.recipient_email !== row.customer_email) {
      await skipTask(connection, row, 'STALE_BEFORE_GATEWAY');
      await connection.commit();
      return 'SKIPPED';
    }
    let secret;
    try { secret = decryptDeliveryMaterial(row); }
    catch (error) {
      await failTask(connection, row, error?.code || 'DECRYPT_FAILED');
      await connection.commit();
      return 'FAILED';
    }
    // The order/quote/task locks remain held through the local gateway call. Reissue,
    // withdrawal and decision cannot overtake this final state and destination check.
    const publicUrl = new URL(process.env.CASA_PUBLIC_URL || '');
    if (!['127.0.0.1', 'localhost'].includes(publicUrl.hostname))
      throw new Error('Synthetic quote email requires a loopback public URL.');
    const link = new URL(`/order-status?reference=${encodeURIComponent(row.reference)}#decision=${secret}`, publicUrl);
    let outcome;
    try {
      outcome = await gatewaySend({ to: [row.recipient_email],
        subject: `Casa Hijama test quote ${row.reference} version ${row.version}`,
        text: `Synthetic test quote only. Review version ${row.version}: ${link.toString()}\nThis is not a real offer.` });
    } catch (error) {
      outcome = { kind: error?.cause?.code === 'ECONNREFUSED' ? 'FAILED' : 'UNKNOWN',
        code: error?.cause?.code === 'ECONNREFUSED' ? 'GATEWAY_UNREACHABLE' : 'AMBIGUOUS_SEND' };
    }
    if (afterGateway) await afterGateway({ taskId: row.id, generation: row.delivery_generation, outcome });
    const acknowledged = outcome?.kind === 'ACCEPTED' && typeof outcome.messageId === 'string' && outcome.messageId.trim();
    if (acknowledged) {
      await connection.execute(`UPDATE order_quote_delivery_tasks SET state='ACCEPTED_BY_GATEWAY',
        gateway_message_id=?,last_error_code=NULL,claim_token=NULL,claim_expires_at=NULL,
        key_id=NULL,encrypted_decision_secret=NULL,secret_expires_at=NULL,resolved_at=UTC_TIMESTAMP()
        WHERE id=? AND delivery_generation=? AND claim_token=?`,
      [outcome.messageId, row.id, row.delivery_generation, row.claim_token]);
    } else await failTask(connection, row, outcome?.code || 'GATEWAY_OUTCOME_UNCERTAIN',
      outcome?.kind === 'FAILED' ? 'FAILED' : 'UNKNOWN');
    await connection.commit();
    return acknowledged ? 'ACCEPTED' : outcome?.kind === 'FAILED' ? 'FAILED' : 'UNKNOWN';
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

/** No email send is possible unless the synthetic local quote and loopback gates pass. */
export async function processQuoteDeliveryOnce(db, { gatewaySend = defaultGatewaySend, beforeHandoff, afterGateway } = {}) {
  const expiry = await expireDueQuotes(db);
  const sweep = await sweepQuoteDeliveryMaterial(db);
  if (!localEmailEnabled()) return { ...expiry, ...sweep, processed: 0, gated: true };
  const connection = await db.getConnection();
  try {
    const [[leader]] = await connection.query('SELECT GET_LOCK(?,0) AS acquired', [workerLock]);
    if (Number(leader.acquired) !== 1) return { ...expiry, ...sweep, processed: 0, busy: true };
    const [rows] = await connection.query(`SELECT id FROM order_quote_delivery_tasks
      WHERE state='EMAIL_QUEUED' ORDER BY id LIMIT ${maxBatch}`);
    let processed = 0;
    for (const row of rows) {
      const claim = await claimOne(db, row.id);
      if (!claim) continue;
      if (beforeHandoff) await beforeHandoff(claim);
      await handoffClaim(db, claim, gatewaySend, afterGateway);
      processed += 1;
    }
    return { ...expiry, ...sweep, processed };
  } finally {
    try { await connection.query('SELECT RELEASE_LOCK(?)', [workerLock]); } finally { connection.release(); }
  }
}

export function startQuoteDeliveryWorker(readyDb) {
  let running = false;
  const poll = async () => {
    if (running) return;
    running = true;
    try { const db = await readyDb(); if (db) await processQuoteDeliveryOnce(db); }
    catch (error) { console.error('Casa quote delivery worker:', error?.code || error?.name || 'unknown'); }
    finally { running = false; }
  };
  void poll();
  const timer = setInterval(poll, Math.max(1000, Number(process.env.CASA_QUOTE_DELIVERY_POLL_MS) || 60000));
  timer.unref();
  return () => clearInterval(timer);
}

export async function recordQuoteManualHandoff(db, orderId, input, actor) {
  if (!['STAFF', 'SUPER_ADMIN'].includes(actor?.role)) throw new HttpError(403, 'FORBIDDEN', 'Staff access is required.');
  const operationId = String(input?.operationId || '');
  if (!operationPattern.test(operationId)) throw bad('A valid action ID is required.');
  const method = String(input?.method || '');
  const note = String(input?.note || '').trim();
  if (!allowedManualMethods.has(method) || !note || note.length > 450 ||
      privateSecretPattern.test(note) || input?.recipientConfirmed !== true)
    throw bad('Record the handoff method, buyer confirmation and a brief receipt note.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute('SELECT id,reference,status,customer_phone,customer_email FROM orders WHERE id=? FOR UPDATE', [orderId]);
    if (!order) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    const [[prior]] = await connection.execute('SELECT quote_id,action,reason,actor_id FROM order_quote_actions WHERE order_id=? AND operation_id=?', [orderId, operationId]);
    if (prior) {
      if (prior.action !== 'MANUAL_HANDOFF_RECORDED' || prior.reason !== `${method}: ${note}` ||
          Number(prior.actor_id) !== Number(actor.id))
        throw new HttpError(409, 'OPERATION_ID_REUSED', 'This handoff action ID belongs to different details.');
      const [[boundAccess]] = await connection.execute(`SELECT destination_kind,verified_channel,destination_hash
        FROM order_quote_access_reissues WHERE order_id=? AND handoff_operation_id=? LIMIT 1 FOR UPDATE`,
      [orderId, operationId]);
      const [[history]] = await connection.execute(`SELECT quote_id,destination_kind,destination_channel,
        destination_hash,method,actor_id FROM order_quote_delivery_handoffs
        WHERE order_id=? AND operation_id=? LIMIT 1 FOR UPDATE`, [orderId, operationId]);
      if (!history || Number(history.quote_id) !== Number(prior.quote_id) ||
          (boundAccess && input?.linkWasShared !== true))
        throw new HttpError(409, 'OPERATION_ID_REUSED', 'This handoff action ID belongs to different details.');
      let recipient;
      try { recipient = manualRecipient(order, { quote_id: history.quote_id }, boundAccess, method, input); }
      catch { throw new HttpError(409, 'OPERATION_ID_REUSED', 'This handoff action ID belongs to different details.'); }
      if (history.destination_kind !== recipient.kind || history.destination_channel !== recipient.channel ||
          history.destination_hash !== recipient.hash || history.method !== method ||
          Number(history.actor_id) !== Number(actor.id))
        throw new HttpError(409, 'OPERATION_ID_REUSED', 'This handoff action ID belongs to different details.');
      await connection.commit();
      return { replayed: true, status: 'MANUAL_HANDOFF_RECORDED', verifiedReceipt: false };
    }
    const [[access]] = await connection.execute(`SELECT * FROM order_quote_access_reissues
      WHERE order_id=? AND kind='DECISION' ORDER BY id DESC LIMIT 1 FOR UPDATE`, [orderId]);
    const [[task]] = await connection.execute(`SELECT t.*,q.state AS quote_state,q.decision_token_hash,
      q.expires_at>UTC_TIMESTAMP() AS quote_valid,
      (SELECT id FROM order_quote_versions WHERE order_id=? ORDER BY version DESC LIMIT 1) AS current_quote_id
      FROM order_quote_delivery_tasks t JOIN order_quote_versions q ON q.id=t.quote_id
      WHERE t.order_id=? ORDER BY t.version DESC LIMIT 1 FOR UPDATE`, [orderId, orderId]);
    if (!task || task.state !== 'MANUAL_ACTION_REQUIRED' || !activeOffer({ ...task, order_status: order.status }))
      throw new HttpError(409, 'HANDOFF_NOT_CURRENT', 'Only the current open manual task can be recorded.');
    const currentAccess = access && Number(access.quote_id) === Number(task.quote_id) ? access : null;
    if (currentAccess) {
      if (currentAccess.handoff_state !== 'MANUAL_ACTION_REQUIRED' ||
          currentAccess.capability_hash_at_issue !== task.decision_token_hash ||
          Number(currentAccess.delivery_generation_at_issue) !== Number(task.delivery_generation) ||
          currentAccess.destination_kind !== task.destination_kind)
        throw new HttpError(409, 'ACCESS_HANDOFF_NOT_CURRENT', 'Review the latest recovery task before recording this handoff.');
      if (currentAccess.destination_kind !== 'ORIGINAL_CHANNEL' && actor.role !== 'SUPER_ADMIN')
        throw new HttpError(403, 'NEW_DESTINATION_REVIEW_REQUIRED', 'A Super Admin must complete a changed-destination handoff.');
      const destination = normalizedDestination(currentAccess.destination_kind,
        currentAccess.verified_channel, input?.destinationValue);
      const original = normalizedDestination('ORIGINAL_CHANNEL', currentAccess.verified_channel,
        currentAccess.verified_channel === 'ORIGINAL_PHONE' ? order.customer_phone : order.customer_email);
      if (!destination || (currentAccess.destination_kind === 'ORIGINAL_CHANNEL' && destination !== original) ||
          digest(`casa-access-destination-v1\0${currentAccess.destination_kind}\0${destination}`) !== currentAccess.destination_hash)
        throw new HttpError(409, 'DESTINATION_MISMATCH', 'Use the exact approved destination for this recovery task.');
      if (input?.linkWasShared !== true) throw bad('Confirm that the current private link was shared with the approved recipient.');
    }
    const recipient = manualRecipient(order, task, currentAccess, method, input);
    await connection.execute(`UPDATE order_quote_delivery_tasks SET state='MANUAL_HANDOFF_RECORDED',
      manual_handoff_actor_id=?,manual_handoff_actor_email=?,manual_handoff_method=?,manual_handoff_note=?,
      resolved_at=UTC_TIMESTAMP(),key_id=NULL,encrypted_decision_secret=NULL,secret_expires_at=NULL
      WHERE id=? AND state='MANUAL_ACTION_REQUIRED'`, [actor.id, actor.email, method, note, task.id]);
    await connection.execute(`INSERT INTO order_quote_actions
      (order_id,quote_id,operation_id,action,reason,actor_id,actor_email)
      VALUES (?, ?, ?, 'MANUAL_HANDOFF_RECORDED', ?, ?, ?)`,
    [orderId, task.quote_id, operationId, `${method}: ${note}`, actor.id, actor.email]);
    if (currentAccess) await connection.execute(`UPDATE order_quote_access_reissues SET
      handoff_state='HANDOFF_RECORDED',handoff_operation_id=?,handoff_actor_id=?,handoff_actor_email=?,
      handoff_method=?,handoff_note=?,handoff_at=UTC_TIMESTAMP() WHERE id=?`,
    [operationId, actor.id, actor.email, method, note, currentAccess.id]);
    await connection.execute(`INSERT INTO order_quote_delivery_handoffs
      (order_id,quote_id,delivery_generation,operation_id,destination_kind,destination_channel,
        destination_hash,method,actor_id,actor_email)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [orderId, task.quote_id, task.delivery_generation, operationId,
      recipient.kind, recipient.channel, recipient.hash, method, actor.id, actor.email]);
    await connection.commit();
    return { status: 'MANUAL_HANDOFF_RECORDED', verifiedReceipt: false, gatewayAccepted: false };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function verifyQuoteEmailReceipt(db, orderId, input, actor) {
  if (actor?.role !== 'SUPER_ADMIN') throw new HttpError(403, 'FORBIDDEN', 'Super Admin review is required.');
  const operationId = String(input?.operationId || '');
  const messageId = String(input?.gatewayMessageId || '').trim();
  const note = String(input?.receiptEvidence || '').trim();
  const auditReason = `${messageId}: ${note}`;
  if (!operationPattern.test(operationId) || !messageId || !note || auditReason.length > 500 ||
      privateSecretPattern.test(messageId) || privateSecretPattern.test(note))
    throw bad('Record a unique action ID, matching gateway message and controlled inbox evidence.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute('SELECT id FROM orders WHERE id=? FOR UPDATE', [orderId]);
    if (!order) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
    const [[prior]] = await connection.execute('SELECT action,reason,actor_id FROM order_quote_actions WHERE order_id=? AND operation_id=?', [orderId, operationId]);
    if (prior) {
      if (prior.action !== 'RECEIPT_VERIFIED' || prior.reason !== auditReason ||
          Number(prior.actor_id) !== Number(actor.id))
        throw new HttpError(409, 'OPERATION_ID_REUSED', 'This receipt action ID belongs to different details.');
      await connection.commit();
      return { replayed: true, status: 'VERIFIED_RECEIPT', verifiedReceipt: true };
    }
    const [[task]] = await connection.execute(`SELECT id,quote_id,state,gateway_message_id FROM order_quote_delivery_tasks
      WHERE order_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE`, [orderId]);
    if (!task || task.state !== 'ACCEPTED_BY_GATEWAY' || task.gateway_message_id !== messageId)
      throw new HttpError(409, 'RECEIPT_NOT_MATCHED', 'A matching accepted gateway message is required.');
    await connection.execute(`UPDATE order_quote_delivery_tasks SET state='VERIFIED_RECEIPT',
      receipt_verified_at=UTC_TIMESTAMP(),resolved_at=UTC_TIMESTAMP() WHERE id=?`, [task.id]);
    await connection.execute(`INSERT INTO order_quote_actions
      (order_id,quote_id,operation_id,action,reason,actor_id,actor_email)
      VALUES (?, ?, ?, 'RECEIPT_VERIFIED', ?, ?, ?)`,
    [orderId, task.quote_id, operationId, auditReason, actor.id, actor.email]);
    await connection.commit();
    return { status: 'VERIFIED_RECEIPT', verifiedReceipt: true };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
