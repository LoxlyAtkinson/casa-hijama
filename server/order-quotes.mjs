import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { bad, HttpError } from './api-utils.mjs';

const frozen = value => JSON.stringify(value);
const digest = value => createHash('sha256').update(value).digest('hex');
const secretHash = secret => digest(`casa-order-private-v1\0${secret}`);
const operationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statusSecretPattern = /^[a-f0-9]{64}$/i;
const decisionSecretPattern = /^[a-f0-9]{64}$/i;
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
function deliveryKeys() {
  const activeId = process.env.CASA_QUOTE_DELIVERY_KEY_ID || 'local-v1';
  let keys;
  try { keys = process.env.CASA_QUOTE_DELIVERY_KEYS ? JSON.parse(process.env.CASA_QUOTE_DELIVERY_KEYS)
    : process.env.CASA_QUOTE_DELIVERY_KEY ? { [activeId]: process.env.CASA_QUOTE_DELIVERY_KEY } : {}; }
  catch { throw new HttpError(503, 'QUOTE_DELIVERY_KEY_INVALID', 'Quote delivery key configuration is invalid.'); }
  if (!keys || typeof keys !== 'object' || Array.isArray(keys) ||
      Object.entries(keys).some(([id, key]) => !/^[A-Za-z0-9._-]{1,80}$/.test(id) || !/^[a-f0-9]{64}$/i.test(key)))
    throw new HttpError(503, 'QUOTE_DELIVERY_KEY_INVALID', 'Quote delivery key configuration is invalid.');
  return { activeId, keys };
}
function encryptedDeliverySecret(secret, orderId, quoteId, version) {
  const { activeId, keys } = deliveryKeys();
  const configured = keys[activeId];
  if (!configured) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(configured, 'hex'), iv);
  cipher.setAAD(Buffer.from(`casa-quote-delivery-v1:${orderId}:${quoteId}:${version}`));
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return { keyId: activeId, ciphertext: Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64') };
}
export function decryptDeliveryMaterial(task, now = new Date()) {
  const expiry = task?.secret_expires_at instanceof Date ? task.secret_expires_at.getTime()
    : Date.parse(`${String(task?.secret_expires_at).replace(' ', 'T')}Z`);
  if (!task?.encrypted_decision_secret || !task?.key_id || !task?.secret_expires_at ||
      !Number.isFinite(expiry) || expiry <= now.getTime())
    throw new HttpError(409, 'QUOTE_DELIVERY_MATERIAL_UNAVAILABLE', 'This quote link needs identity-verified reissue.');
  const { keys } = deliveryKeys();
  const key = keys[task.key_id];
  if (!key) throw new HttpError(503, 'QUOTE_DELIVERY_KEY_UNAVAILABLE', 'Quote delivery key is unavailable. Staff action is required.');
  try {
    const payload = Buffer.from(task.encrypted_decision_secret, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), payload.subarray(0, 12));
    decipher.setAAD(Buffer.from(`casa-quote-delivery-v1:${task.order_id}:${task.quote_id}:${task.version}`));
    decipher.setAuthTag(payload.subarray(12, 28));
    return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8');
  } catch { throw new HttpError(503, 'QUOTE_DELIVERY_DECRYPT_FAILED', 'Quote delivery could not be verified. Staff action is required.'); }
}

export async function ensureOrderQuoteSchema(connection) {
  const migration = '014-order-quotes-local';
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='quote_manual_link_clearance'`);
  if (!columns.length) await connection.query(`ALTER TABLE orders ADD COLUMN quote_manual_link_clearance TINYINT(1) NOT NULL DEFAULT 0`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_policy_versions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    policy_json LONGTEXT NOT NULL,
    actor_id BIGINT NOT NULL,
    actor_email VARCHAR(254) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_status_capabilities (
    order_id BIGINT PRIMARY KEY,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    revoked_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_drafts (
    order_id BIGINT PRIMARY KEY,
    draft_json LONGTEXT NOT NULL,
    policy_revision BIGINT NULL,
    actor_id BIGINT NOT NULL,
    actor_email VARCHAR(254) NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_versions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    version INT UNSIGNED NOT NULL,
    state VARCHAR(20) NOT NULL DEFAULT 'OFFERED',
    snapshot_json LONGTEXT NOT NULL,
    content_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    decision_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    issue_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    actor_id BIGINT NOT NULL,
    actor_email VARCHAR(254) NOT NULL,
    issue_reason VARCHAR(500) NULL,
    expires_at DATETIME NOT NULL,
    decided_at DATETIME NULL,
    withdrawn_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_order_quote_version (order_id,version),
    UNIQUE KEY uq_order_quote_issue (order_id,issue_operation_id),
    INDEX idx_order_quote_expiry (state,expires_at),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_decisions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    quote_id BIGINT NOT NULL,
    operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    decision VARCHAR(8) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_quote_decision (quote_id),
    UNIQUE KEY uq_quote_decision_operation (quote_id,operation_id),
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_actions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    quote_id BIGINT NULL,
    operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    action VARCHAR(32) NOT NULL,
    reason VARCHAR(500) NULL,
    actor_id BIGINT NULL,
    actor_email VARCHAR(254) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_quote_action_operation (order_id,operation_id),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE SET NULL
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_access_reissues (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    quote_id BIGINT NULL,
    kind VARCHAR(20) NOT NULL,
    operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    verified_channel VARCHAR(20) NOT NULL,
    verification_method VARCHAR(24) NOT NULL,
    verified_detail_type VARCHAR(24) NOT NULL,
    destination_kind VARCHAR(20) NOT NULL,
    destination_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    capability_hash_at_issue CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    delivery_generation_at_issue INT UNSIGNED NULL,
    approval_reason VARCHAR(500) NULL,
    actor_id BIGINT NOT NULL,
    actor_email VARCHAR(254) NOT NULL,
    reason VARCHAR(500) NOT NULL,
    handoff_state VARCHAR(32) NOT NULL DEFAULT 'MANUAL_ACTION_REQUIRED',
    handoff_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    handoff_actor_id BIGINT NULL,
    handoff_actor_email VARCHAR(254) NULL,
    handoff_method VARCHAR(24) NULL,
    handoff_note VARCHAR(500) NULL,
    handoff_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_order_quote_access_operation (order_id,operation_id),
    INDEX idx_order_quote_access_kind (order_id,kind,created_at),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE SET NULL
  ) ENGINE=InnoDB`);
  const [approvalColumns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_access_reissues' AND COLUMN_NAME='approval_reason'`);
  if (!approvalColumns.length) await connection.query('ALTER TABLE order_quote_access_reissues ADD COLUMN approval_reason VARCHAR(500) NULL');
  for (const [name, definition] of [
    ['capability_hash_at_issue', 'CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL'],
    ['delivery_generation_at_issue', 'INT UNSIGNED NULL'],
    ['handoff_operation_id', 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL'],
    ['handoff_actor_id', 'BIGINT NULL'], ['handoff_actor_email', 'VARCHAR(254) NULL'],
    ['handoff_method', 'VARCHAR(24) NULL'], ['handoff_note', 'VARCHAR(500) NULL'], ['handoff_at', 'DATETIME NULL'],
  ]) {
    const [found] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_access_reissues' AND COLUMN_NAME=?`, [name]);
    if (!found.length) await connection.query(`ALTER TABLE order_quote_access_reissues ADD COLUMN ${name} ${definition}`);
  }
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_delivery_tasks (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    quote_id BIGINT NOT NULL,
    version INT UNSIGNED NOT NULL,
    delivery_generation INT UNSIGNED NOT NULL DEFAULT 1,
    state VARCHAR(32) NOT NULL DEFAULT 'MANUAL_ACTION_REQUIRED',
    destination_kind VARCHAR(20) NOT NULL DEFAULT 'ORIGINAL_CHANNEL',
    recipient_email VARCHAR(254) NULL,
    key_id VARCHAR(80) NULL,
    encrypted_decision_secret TEXT NULL,
    secret_expires_at DATETIME NULL,
    claim_token CHAR(36) NULL,
    claim_expires_at DATETIME NULL,
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    gateway_message_id VARCHAR(180) NULL,
    last_error_code VARCHAR(80) NULL,
    operator_deadline_at DATETIME NULL,
    receipt_verified_at DATETIME NULL,
    manual_handoff_actor_id BIGINT NULL,
    manual_handoff_actor_email VARCHAR(254) NULL,
    manual_handoff_method VARCHAR(24) NULL,
    manual_handoff_note VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,
    UNIQUE KEY uq_quote_delivery_version (quote_id),
    INDEX idx_quote_delivery_queue (state,created_at),
    INDEX idx_quote_delivery_deadline (state,secret_expires_at),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_correction_tasks (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    quote_id BIGINT NOT NULL,
    version INT UNSIGNED NOT NULL,
    event_kind VARCHAR(20) NOT NULL,
    trigger_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    prior_delivery_state VARCHAR(32) NOT NULL,
    target_kind VARCHAR(20) NULL,
    target_channel VARCHAR(20) NULL,
    target_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    source_access_reissue_id BIGINT NULL,
    state VARCHAR(32) NOT NULL DEFAULT 'MANUAL_ACTION_REQUIRED',
    reason VARCHAR(500) NOT NULL,
    actor_id BIGINT NULL,
    actor_email VARCHAR(254) NULL,
    completion_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    completion_actor_id BIGINT NULL,
    completion_actor_email VARCHAR(254) NULL,
    completion_method VARCHAR(24) NULL,
    completion_note VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,
    UNIQUE KEY uq_quote_correction_recipient (quote_id,event_kind,target_hash),
    INDEX idx_quote_correction_queue (state,created_at),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_delivery_handoffs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    quote_id BIGINT NOT NULL,
    delivery_generation INT UNSIGNED NOT NULL,
    operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    destination_kind VARCHAR(20) NOT NULL,
    destination_channel VARCHAR(20) NOT NULL,
    destination_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    method VARCHAR(24) NOT NULL,
    actor_id BIGINT NOT NULL,
    actor_email VARCHAR(254) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_quote_handoff_generation (quote_id,delivery_generation),
    UNIQUE KEY uq_quote_handoff_operation (order_id,operation_id),
    INDEX idx_quote_handoff_order (order_id,id),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_quote_correction_target_reviews (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    quote_id BIGINT NOT NULL,
    correction_task_id BIGINT NOT NULL,
    operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    prior_target_kind VARCHAR(20) NULL,
    prior_target_channel VARCHAR(20) NULL,
    prior_target_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    prior_source_access_reissue_id BIGINT NULL,
    target_kind VARCHAR(20) NOT NULL,
    target_channel VARCHAR(20) NOT NULL,
    target_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    verification_channel VARCHAR(20) NOT NULL,
    verification_method VARCHAR(20) NOT NULL,
    actor_id BIGINT NOT NULL,
    actor_email VARCHAR(254) NOT NULL,
    reason VARCHAR(500) NOT NULL,
    approval_reason VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_quote_correction_review_task (correction_task_id),
    UNIQUE KEY uq_quote_correction_review_operation (order_id,operation_id),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE CASCADE,
    FOREIGN KEY (correction_task_id) REFERENCES order_quote_correction_tasks(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  const [handoffOperationColumns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_delivery_handoffs' AND COLUMN_NAME='operation_id'`);
  if (!handoffOperationColumns.length) await connection.query(`ALTER TABLE order_quote_delivery_handoffs
    ADD COLUMN operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL`);
  const [handoffOperationIndexes] = await connection.execute(`SELECT INDEX_NAME FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_delivery_handoffs' AND INDEX_NAME='uq_quote_handoff_operation'`);
  if (!handoffOperationIndexes.length) await connection.query(`CREATE UNIQUE INDEX uq_quote_handoff_operation
    ON order_quote_delivery_handoffs (order_id,operation_id)`);
  for (const [name, definition] of [
    ['completion_operation_id', 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL'],
    ['target_kind', 'VARCHAR(20) NULL'], ['target_channel', 'VARCHAR(20) NULL'],
    ['target_hash', 'CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL'],
    ['source_access_reissue_id', 'BIGINT NULL'],
    ['completion_actor_id', 'BIGINT NULL'], ['completion_actor_email', 'VARCHAR(254) NULL'],
    ['completion_method', 'VARCHAR(24) NULL'], ['completion_note', 'VARCHAR(500) NULL'],
  ]) {
    const [found] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_correction_tasks' AND COLUMN_NAME=?`, [name]);
    if (!found.length) await connection.query(`ALTER TABLE order_quote_correction_tasks ADD COLUMN ${name} ${definition}`);
  }
  const [oldCorrectionIndex] = await connection.execute(`SELECT INDEX_NAME FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_correction_tasks' AND INDEX_NAME='uq_quote_correction_event'`);
  // Historical single-recipient tasks did not record who received the offer. Keep
  // their audit rows, but require recipient review before an open task is closed.
  // A per-row sentinel makes the new recipient key deterministic on rerun.
  await connection.query(`UPDATE order_quote_correction_tasks
    SET target_kind=COALESCE(target_kind,'UNVERIFIED'),
        target_channel=COALESCE(target_channel,'UNKNOWN'),
        target_hash=SHA2(CONCAT('casa-legacy-correction-v1:',id),256),
        state=IF(state='MANUAL_ACTION_REQUIRED','TARGET_REVIEW_REQUIRED',state)
    WHERE target_hash IS NULL`);
  const [recipientCorrectionIndex] = await connection.execute(`SELECT INDEX_NAME FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_correction_tasks' AND INDEX_NAME='uq_quote_correction_recipient'`);
  if (!recipientCorrectionIndex.length) await connection.query(`CREATE UNIQUE INDEX uq_quote_correction_recipient
    ON order_quote_correction_tasks (quote_id,event_kind,target_hash)`);
  if (oldCorrectionIndex.length) await connection.query('ALTER TABLE order_quote_correction_tasks DROP INDEX uq_quote_correction_event');
  for (const [name, definition] of [
    ['delivery_generation', 'INT UNSIGNED NOT NULL DEFAULT 1'],
    ['destination_kind', "VARCHAR(20) NOT NULL DEFAULT 'ORIGINAL_CHANNEL'"], ['recipient_email', 'VARCHAR(254) NULL'],
    ['key_id', 'VARCHAR(80) NULL'], ['encrypted_decision_secret', 'TEXT NULL'], ['secret_expires_at', 'DATETIME NULL'],
    ['claim_token', 'CHAR(36) NULL'], ['claim_expires_at', 'DATETIME NULL'], ['attempts', 'INT UNSIGNED NOT NULL DEFAULT 0'],
    ['gateway_message_id', 'VARCHAR(180) NULL'], ['last_error_code', 'VARCHAR(80) NULL'],
    ['operator_deadline_at', 'DATETIME NULL'], ['receipt_verified_at', 'DATETIME NULL'],
    ['manual_handoff_actor_id', 'BIGINT NULL'], ['manual_handoff_actor_email', 'VARCHAR(254) NULL'],
    ['manual_handoff_method', 'VARCHAR(24) NULL'], ['manual_handoff_note', 'VARCHAR(500) NULL'],
  ]) {
    const [found] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_delivery_tasks' AND COLUMN_NAME=?`, [name]);
    if (!found.length) await connection.query(`ALTER TABLE order_quote_delivery_tasks ADD COLUMN ${name} ${definition}`);
  }
  const [deadlineIndexes] = await connection.execute(`SELECT INDEX_NAME FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='order_quote_delivery_tasks' AND INDEX_NAME='idx_quote_delivery_deadline'`);
  if (!deadlineIndexes.length) await connection.query('CREATE INDEX idx_quote_delivery_deadline ON order_quote_delivery_tasks (state,secret_expires_at)');
  await connection.query(`CREATE TABLE IF NOT EXISTS order_buyer_sessions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    quote_id BIGINT NULL,
    scope VARCHAR(20) NOT NULL,
    capability_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    csrf_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_buyer_session_token (token_hash),
    INDEX idx_buyer_session_order (order_id,expires_at),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (quote_id) REFERENCES order_quote_versions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [migration]);
}

const defaults = Object.freeze({ collectionEnabled: null, deliveryEnabled: null, deliveryAreas: [], deliveryFeeCents: null,
  taxMode: null, taxRateBasisPoints: null, taxDisplay: '', validityHours: null, allowZeroPrice: null,
  stockTracking: null, contactRoute: null, cancellationTerms: '' });
export function policyReadiness(values) {
  const missing = [];
  for (const field of ['collectionEnabled','deliveryEnabled','taxMode','taxDisplay','validityHours','allowZeroPrice','stockTracking','contactRoute','cancellationTerms']) {
    if (values[field] === null || values[field] === undefined || values[field] === '') missing.push(field);
  }
  if (values.deliveryEnabled === true && (!values.deliveryAreas?.length || values.deliveryFeeCents == null))
    missing.push('deliveryAreasAndFee');
  if (['included','excluded'].includes(values.taxMode) && values.taxRateBasisPoints == null) missing.push('taxRateBasisPoints');
  return { configured: missing.length === 0, missing };
}
export async function orderQuotePolicy(db) {
  const [[row]] = await db.execute(`SELECT id,policy_json,actor_email,
    UNIX_TIMESTAMP(created_at) AS created_at_epoch FROM order_quote_policy_versions ORDER BY id DESC LIMIT 1`);
  const values = row ? parse(row.policy_json) : { ...defaults };
  return { revision: row?.id ?? null, values, ...policyReadiness(values),
    updatedBy: row?.actor_email ?? null, updatedAt: quoteTimestamp(row, 'created_at') };
}
const boolOrNull = (value, name) => {
  if (![true, false, null].includes(value)) throw bad(`${name} must be Yes, No or unconfigured.`);
  return value;
};
const nullableCents = (value, name) => value == null ? null : Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000 ? value : (() => { throw bad(`Enter ${name} in whole cents.`); })();
export function validateQuotePolicy(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Enter the quote policy.');
  const areas = input.deliveryAreas ?? [];
  if (!Array.isArray(areas) || areas.length > 100 || areas.some(area => typeof area !== 'string' || !area.trim() || area.length > 100)) throw bad('Choose valid delivery areas.');
  const taxMode = input.taxMode ?? null;
  if (taxMode !== null && !['included','excluded','exempt'].includes(taxMode)) throw bad('Choose a valid tax mode.');
  const validityHours = input.validityHours == null ? null : Number(input.validityHours);
  if (validityHours !== null && (!Number.isSafeInteger(validityHours) || validityHours < 1 || validityHours > 720)) throw bad('Quote validity must be 1–720 hours.');
  const rate = input.taxRateBasisPoints == null ? null : Number(input.taxRateBasisPoints);
  if (rate !== null && (!Number.isSafeInteger(rate) || rate < 0 || rate > 10_000)) throw bad('Tax rate must be whole basis points.');
  const text = (value, label, limit) => {
    if (typeof value !== 'string' || value.length > limit) throw bad(`Enter valid ${label}.`);
    return value.trim();
  };
  const contactRoute = input.contactRoute ?? null;
  if (contactRoute !== null && !['email','manual'].includes(contactRoute)) throw bad('Choose a valid contact route.');
  return {
    collectionEnabled: boolOrNull(input.collectionEnabled ?? null, 'Collection'),
    deliveryEnabled: boolOrNull(input.deliveryEnabled ?? null, 'Delivery'),
    deliveryAreas: [...new Set(areas.map(area => area.trim()))],
    deliveryFeeCents: nullableCents(input.deliveryFeeCents, 'delivery fee'),
    taxMode, taxRateBasisPoints: rate,
    taxDisplay: text(input.taxDisplay ?? '', 'tax display text', 500),
    validityHours,
    allowZeroPrice: boolOrNull(input.allowZeroPrice ?? null, 'Zero-price items'),
    stockTracking: boolOrNull(input.stockTracking ?? null, 'Stock tracking'),
    contactRoute,
    cancellationTerms: text(input.cancellationTerms ?? '', 'cancellation terms', 2000),
  };
}
export async function saveOrderQuotePolicy(db, input, actor) {
  if (actor?.role !== 'SUPER_ADMIN') throw new HttpError(403, 'FORBIDDEN', 'Only a Super Admin can change quote policy.');
  const values = validateQuotePolicy(input);
  const [created] = await db.execute('INSERT INTO order_quote_policy_versions (policy_json,actor_id,actor_email) VALUES (?,?,?)',
    [frozen(values), actor.id, actor.email]);
  return { revision: created.insertId, values, ...policyReadiness(values), updatedBy: actor.email };
}

export const quoteLocalTestMode = () => process.env.ORDER_QUOTES_LOCAL_TEST_MODE === '1' &&
  process.env.NODE_ENV === 'test' && /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/.test(process.env.CASA_PUBLIC_URL || '');
export const quoteExists = async (connection, orderId) => {
  const [[row]] = await connection.execute('SELECT COUNT(*) AS n FROM order_quote_versions WHERE order_id=?', [orderId]);
  return Number(row.n) > 0;
};

function safeOperation(value) {
  if (typeof value !== 'string' || !operationPattern.test(value)) throw bad('A valid operation ID is required.');
  return value.toLowerCase();
}
function amount(value, label, nullable = false) {
  if (value == null && nullable) return null;
  if (!Number.isSafeInteger(value) || value < 0 || value > 100_000_000) throw bad(`Enter ${label} in whole cents.`);
  return value;
}
const safeText = (value, label, limit, required = false) => {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) throw bad(`Enter valid ${label}.`);
  return value.trim();
};
const quoteTimestamp = (row, column) => row?.[`${column}_epoch`] == null ? null
  : new Date(Number(row[`${column}_epoch`]) * 1000).toISOString();
function quoteUtcDateTime(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const plain = String(value);
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/.test(plain))
    throw new Error('Invalid quote UTC database timestamp.');
  return `${plain.replace(' ', 'T')}Z`;
}
function quoteChanges(previous, current, previousVersion, previousExpiry = null, currentExpiry = null) {
  if (!previous) return null;
  const changes = [];
  const oldItems = new Map((previous.items || []).map((item, index) => [String(item.orderItemId ?? `item-${index}`), item]));
  const newItems = new Map((current.items || []).map((item, index) => [String(item.orderItemId ?? `item-${index}`), item]));
  for (const key of new Set([...oldItems.keys(), ...newItems.keys()])) {
    const before = oldItems.get(key), after = newItems.get(key);
    if (before?.productName !== after?.productName || before?.quantity !== after?.quantity ||
        before?.unitPriceCents !== after?.unitPriceCents)
      changes.push({ kind: 'item', label: after?.productName || before?.productName || 'Product',
        previous: before ? { quantity: Number(before.quantity), unitPriceCents: Number(before.unitPriceCents) } : null,
        current: after ? { quantity: Number(after.quantity), unitPriceCents: Number(after.unitPriceCents) } : null });
  }
  for (const [field, label] of [['itemSubtotalCents','Items'],['deliveryCents','Delivery'],
    ['taxCents','Tax'],['totalCents','Final total']])
    if (previous[field] !== current[field]) changes.push({ kind: 'money', label,
      previousCents: Number(previous[field]), currentCents: Number(current[field]) });
  for (const [field, label] of [['fulfillmentMethod','Fulfilment method'],['deliveryArea','Delivery area'],
    ['deliveryAddress','Delivery address'],['terms','Terms'],['quoteNote','Offer note'],
    ['taxMode','Tax treatment'],['taxDisplay','Tax wording'],
    ['policyRevision','Policy revision']]) {
    const before = String(previous[field] || ''), after = String(current[field] || '');
    if (before !== after) changes.push({ kind: 'text', label, previous: before, current: after });
  }
  if (previous.policySnapshot?.taxRateBasisPoints !== current.policySnapshot?.taxRateBasisPoints)
    changes.push({ kind: 'text', label: 'Tax rate',
      previous: String(previous.policySnapshot?.taxRateBasisPoints ?? ''),
      current: String(current.policySnapshot?.taxRateBasisPoints ?? '') });
  if (previousExpiry && currentExpiry && previousExpiry !== currentExpiry)
    changes.push({ kind: 'text', label: 'Offer deadline', previous: previousExpiry, current: currentExpiry });
  return { previousVersion: Number(previousVersion), changes };
}
const quoteModel = (row, previousRow = null) => row ? {
  id: row.id, version: Number(row.version), status: row.effective_state || row.state,
  snapshot: parse(row.snapshot_json), contentHash: row.content_hash,
  expiresAt: quoteUtcDateTime(row.expires_at), createdAt: quoteTimestamp(row, 'created_at'),
  decidedAt: quoteUtcDateTime(row.decided_at), withdrawnAt: quoteUtcDateTime(row.withdrawn_at),
  issuedBy: row.actor_email, issueReason: row.issue_reason,
  changesFromPrevious: previousRow ? quoteChanges(parse(previousRow.snapshot_json), parse(row.snapshot_json),
    previousRow.version, quoteUtcDateTime(previousRow.expires_at), quoteUtcDateTime(row.expires_at)) : null,
} : null;
async function orderAndItems(connection, orderId, lock = false) {
  const [[order]] = await connection.execute(`SELECT * FROM orders WHERE id=? ${lock ? 'FOR UPDATE' : ''}`, [orderId]);
  if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  const [items] = await connection.execute(`SELECT i.id AS order_item_id,i.product_id,i.product_name,i.quantity,
    i.unit_price_cents,p.price_cents AS current_unit_price_cents,p.stock_quantity,p.stock_status,p.active
    FROM order_items i LEFT JOIN products p ON p.id=i.product_id WHERE i.order_id=? ORDER BY i.id ${lock ? 'FOR UPDATE' : ''}`, [orderId]);
  return { order, items };
}
async function quoteRows(connection, orderId) {
  const [rows] = await connection.execute(`SELECT q.*,
    UNIX_TIMESTAMP(q.created_at) AS created_at_epoch,
    CASE WHEN q.state='OFFERED' AND q.expires_at<=UTC_TIMESTAMP() THEN 'EXPIRED' ELSE q.state END AS effective_state
    FROM order_quote_versions q WHERE q.order_id=? ORDER BY q.version DESC`, [orderId]);
  return rows;
}
async function expireLatestQuote(connection, orderId) {
  const [[row]] = await connection.execute(`SELECT id,version FROM order_quote_versions
    WHERE order_id=? AND state='OFFERED' AND expires_at<=UTC_TIMESTAMP()
      AND version=(SELECT MAX(version) FROM order_quote_versions WHERE order_id=?)
    ORDER BY version DESC LIMIT 1 FOR UPDATE`, [orderId, orderId]);
  if (!row) return false;
  const expiryOperation = randomUUID();
  await recordCorrectionTask(connection, orderId, row, 'EXPIRED', expiryOperation, 'Offer validity elapsed', null);
  await connection.execute("UPDATE order_quote_versions SET state='EXPIRED' WHERE id=?", [row.id]);
  await connection.execute(`UPDATE order_quote_delivery_tasks
    SET state='EXPIRY_NOTICE_REQUIRED',key_id=NULL,encrypted_decision_secret=NULL,secret_expires_at=NULL
    WHERE quote_id=? AND state IN ('MANUAL_ACTION_REQUIRED','EMAIL_QUEUED')`, [row.id]);
  await connection.execute(`INSERT INTO order_quote_actions (order_id,quote_id,operation_id,action,reason)
    VALUES (?,?,?,'EXPIRED','Validity elapsed')`, [orderId, row.id, expiryOperation]);
  return true;
}
export async function expireDueQuotes(db, limit = 20) {
  const batch = Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
  const [due] = await db.query(`SELECT q.order_id FROM order_quote_versions q
    WHERE q.state='OFFERED' AND q.expires_at<=UTC_TIMESTAMP()
      AND q.version=(SELECT MAX(v.version) FROM order_quote_versions v WHERE v.order_id=q.order_id)
    ORDER BY q.expires_at,q.id LIMIT ${batch}`);
  let expired = 0;
  for (const row of due) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[order]] = await connection.execute('SELECT id FROM orders WHERE id=? FOR UPDATE', [row.order_id]);
      if (order && await expireLatestQuote(connection, row.order_id)) expired += 1;
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }
  return { expired };
}
async function recordCorrectionTask(connection, orderId, quote, eventKind, operationId, reason, actor) {
  const [[task]] = await connection.execute('SELECT state,destination_kind,delivery_generation,recipient_email FROM order_quote_delivery_tasks WHERE quote_id=? FOR UPDATE', [quote.id]);
  if (!task) return;
  const [[order]] = await connection.execute('SELECT customer_phone,customer_email FROM orders WHERE id=?', [orderId]);
  const candidates = new Map();
  const add = (kind, channel, hash, accessId, priorState) => {
    const known = Boolean(hash);
    const targetHash = hash || digest(`casa-unverified-correction-v1:${quote.id}:${eventKind}:${kind}:${channel}`);
    if (!candidates.has(targetHash)) candidates.set(targetHash, { kind, channel, hash: targetHash,
      accessId, priorState, known });
  };
  const original = channel => {
    const value = channel === 'ORIGINAL_EMAIL' ? String(order.customer_email || '').trim().toLowerCase()
      : String(order.customer_phone || '').replace(/\D/g, '');
    return value ? digest(`casa-access-destination-v1\0ORIGINAL_CHANNEL\0${value}`) : null;
  };
  const [handoffs] = await connection.execute(`SELECT delivery_generation,destination_kind,destination_channel,
    destination_hash FROM order_quote_delivery_handoffs WHERE order_id=? AND quote_id=? ORDER BY delivery_generation`,
  [orderId, quote.id]);
  const exposedCurrent = ['ACCEPTED_BY_GATEWAY','VERIFIED_RECEIPT','MANUAL_HANDOFF_RECORDED',
    'BUYER_ACTION_OBSERVED','UNKNOWN','EMAIL_CLAIMED'].includes(task.state);
  if (!exposedCurrent && !handoffs.length) return;
  for (const handoff of handoffs) add(handoff.destination_kind, handoff.destination_channel,
    handoff.destination_hash, null, 'MANUAL_HANDOFF_RECORDED');
  if (task.destination_kind === 'ORIGINAL_CHANNEL' && task.recipient_email &&
      ['ACCEPTED_BY_GATEWAY','VERIFIED_RECEIPT','UNKNOWN','EMAIL_CLAIMED','BUYER_ACTION_OBSERVED'].includes(task.state) &&
      String(task.recipient_email).trim().toLowerCase() === String(order.customer_email || '').trim().toLowerCase())
    add('ORIGINAL_CHANNEL', 'ORIGINAL_EMAIL', original('ORIGINAL_EMAIL'), null, task.state);
  const [accessRows] = await connection.execute(`SELECT id,destination_kind,verified_channel,destination_hash,
    delivery_generation_at_issue,handoff_state FROM order_quote_access_reissues
    WHERE order_id=? AND quote_id=? AND kind='DECISION' ORDER BY id`, [orderId, quote.id]);
  for (const access of accessRows) {
    const currentObserved = Number(access.delivery_generation_at_issue) === Number(task.delivery_generation) &&
      ['BUYER_ACTION_OBSERVED','UNKNOWN','EMAIL_CLAIMED'].includes(task.state);
    if (!['HANDOFF_RECORDED','UNKNOWN'].includes(access.handoff_state) && !currentObserved) continue;
    add(access.destination_kind, access.destination_kind === 'ORIGINAL_CHANNEL' ? access.verified_channel : access.destination_kind,
      access.destination_hash, access.id, access.handoff_state);
  }
  const [[initialHandoff]] = await connection.execute(`SELECT a.id,a.reason FROM order_quote_actions a
    LEFT JOIN order_quote_access_reissues r ON r.order_id=a.order_id AND r.handoff_operation_id=a.operation_id
    WHERE a.order_id=? AND a.quote_id=? AND a.action='MANUAL_HANDOFF_RECORDED' AND r.id IS NULL LIMIT 1`,
  [orderId, quote.id]);
  if (initialHandoff && !handoffs.some(row => Number(row.delivery_generation) === 1))
    add('UNVERIFIED', String(initialHandoff.reason || '').split(':')[0] || 'MANUAL', null, null, 'TARGET_UNVERIFIED');
  const [[currentAccess]] = await connection.execute(`SELECT id,destination_kind,verified_channel,destination_hash,handoff_state
    FROM order_quote_access_reissues WHERE order_id=? AND quote_id=? AND kind='DECISION'
      AND delivery_generation_at_issue=? ORDER BY id DESC LIMIT 1`, [orderId, quote.id, task.delivery_generation]);
  if (currentAccess && (['HANDOFF_RECORDED','UNKNOWN'].includes(currentAccess.handoff_state) ||
      ['BUYER_ACTION_OBSERVED','UNKNOWN','EMAIL_CLAIMED'].includes(task.state)))
    add(currentAccess.destination_kind,
      currentAccess.destination_kind === 'ORIGINAL_CHANNEL' ? currentAccess.verified_channel : currentAccess.destination_kind,
      currentAccess.destination_hash, currentAccess.id, task.state);
  else if (currentAccess && !candidates.size)
    add(currentAccess.destination_kind,
      currentAccess.destination_kind === 'ORIGINAL_CHANNEL' ? currentAccess.verified_channel : currentAccess.destination_kind,
      null, currentAccess.id, 'TARGET_UNVERIFIED');
  else if (task.destination_kind === 'ORIGINAL_CHANNEL' && !handoffs.length && !initialHandoff) {
    const channel = task.recipient_email ? 'ORIGINAL_EMAIL' : 'ORIGINAL_PHONE';
    add('ORIGINAL_CHANNEL', channel, original(channel), null, task.state);
  } else if (task.destination_kind !== 'ORIGINAL_CHANNEL' && !currentAccess)
    add(task.destination_kind, task.destination_kind, null, null, 'TARGET_UNVERIFIED');
  for (const target of candidates.values()) {
    await connection.execute(`INSERT IGNORE INTO order_quote_correction_tasks
      (order_id,quote_id,version,event_kind,trigger_operation_id,prior_delivery_state,
        target_kind,target_channel,target_hash,source_access_reissue_id,state,reason,actor_id,actor_email)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [orderId, quote.id, Number(quote.version), eventKind, operationId,
      target.priorState, target.kind, target.channel, target.hash, target.accessId,
      target.known ? 'MANUAL_ACTION_REQUIRED' : 'TARGET_REVIEW_REQUIRED', reason, actor?.id || null, actor?.email || null]);
  }
}
async function cleanupDeliveryMaterial(connection, orderId) {
  await connection.execute(`UPDATE order_quote_delivery_tasks
    SET encrypted_decision_secret=NULL,key_id=NULL,secret_expires_at=NULL
    WHERE order_id=? AND secret_expires_at<=UTC_TIMESTAMP()
      AND state NOT IN ('EMAIL_QUEUED','EMAIL_CLAIMED','UNKNOWN')`, [orderId]);
}
async function issueBlockers(connection, order, policy, draft, quoteRowsForOrder) {
  const blockers = [];
  if (!quoteLocalTestMode()) blockers.push('LOCAL_TEST_GATE_CLOSED');
  if (!policy.configured) blockers.push('POLICY_UNCONFIGURED');
  if (policy.values.contactRoute === 'email') {
    const { activeId, keys } = deliveryKeys();
    if (!keys[activeId]) blockers.push('DELIVERY_KEY_MISSING');
    if (!order.customer_email) blockers.push('EMAIL_DESTINATION_MISSING');
    if (process.env.CASA_QUOTE_LOCAL_EMAIL_WORKER !== '1') blockers.push('EMAIL_DELIVERY_WORKER_UNAVAILABLE');
  }
  if (!draft) blockers.push('DRAFT_MISSING');
  if (!['REQUESTED','CONFIRMED'].includes(order.status)) blockers.push('ORDER_STATE');
  if (!order.quote_manual_link_clearance || order.payment_link) blockers.push('MANUAL_LINK_HISTORY_UNVERIFIED');
  const [[attempt]] = await connection.execute('SELECT id,state FROM payment_attempts WHERE order_id=? LIMIT 1', [order.id]);
  if (attempt) blockers.push('PAYMENT_ATTEMPT_REVIEW');
  if (quoteRowsForOrder[0] && ['OFFERED','ACCEPTED'].includes(quoteRowsForOrder[0].effective_state || quoteRowsForOrder[0].state)) blockers.push('ACTIVE_QUOTE');
  if (order.fulfillment_method === 'delivery' && !policy.values.deliveryEnabled) blockers.push('DELIVERY_POLICY');
  if (order.fulfillment_method === 'collection' && !policy.values.collectionEnabled) blockers.push('COLLECTION_POLICY');
  return blockers;
}
export async function adminOrderQuote(db, orderId) {
  const { order, items } = await orderAndItems(db, orderId);
  await cleanupDeliveryMaterial(db, orderId);
  const [[draftRow]] = await db.execute(`SELECT *,UNIX_TIMESTAMP(updated_at) AS updated_at_epoch
    FROM order_quote_drafts WHERE order_id=?`, [orderId]);
  const rows = await quoteRows(db, orderId);
  const policy = await orderQuotePolicy(db);
  const draft = draftRow ? { ...parse(draftRow.draft_json), policyRevision: draftRow.policy_revision,
    updatedBy: draftRow.actor_email, updatedAt: quoteTimestamp(draftRow, 'updated_at') } : null;
  const blockers = await issueBlockers(db, order, policy, draft, rows);
  const [tasks] = await db.execute(`SELECT quote_id,version,delivery_generation,state,destination_kind,recipient_email,
    attempts,gateway_message_id,last_error_code,operator_deadline_at,receipt_verified_at,
    manual_handoff_actor_email,manual_handoff_method,manual_handoff_note,
    UNIX_TIMESTAMP(created_at) AS created_at_epoch,
    UNIX_TIMESTAMP(updated_at) AS updated_at_epoch,resolved_at
    FROM order_quote_delivery_tasks WHERE order_id=? ORDER BY version DESC`, [orderId]);
  const [actions] = await db.execute(`SELECT quote_id,action,reason,actor_email,
    UNIX_TIMESTAMP(created_at) AS created_at_epoch
    FROM order_quote_actions WHERE order_id=? ORDER BY id ASC`, [orderId]);
  const [correctionTasks] = await db.execute(`SELECT id,quote_id,version,event_kind,prior_delivery_state,state,
    target_kind,target_channel,source_access_reissue_id,
    reason,actor_email,completion_actor_email,completion_method,completion_note,
    UNIX_TIMESTAMP(created_at) AS created_at_epoch,resolved_at
    FROM order_quote_correction_tasks WHERE order_id=? ORDER BY id ASC`, [orderId]);
  const [targetReviews] = await db.execute(`SELECT correction_task_id,prior_target_kind,prior_target_channel,
    target_kind,target_channel,verification_channel,verification_method,actor_email,reason,
    approval_reason,UNIX_TIMESTAMP(created_at) AS created_at_epoch
    FROM order_quote_correction_target_reviews WHERE order_id=? ORDER BY id ASC`, [orderId]);
  const [accessHistory] = await db.execute(`SELECT id,quote_id,kind,verified_channel,verification_method,
    verified_detail_type,destination_kind,approval_reason,actor_email,reason,handoff_state,
    handoff_actor_email,handoff_method,handoff_note,handoff_at,
    UNIX_TIMESTAMP(created_at) AS created_at_epoch
    FROM order_quote_access_reissues WHERE order_id=? ORDER BY id ASC`, [orderId]);
  const deliveryState = task => task.state === 'MANUAL_ACTION_REQUIRED' && rows.find(row => Number(row.id) === Number(task.quote_id))?.effective_state === 'EXPIRED'
    ? 'EXPIRY_NOTICE_REQUIRED' : task.state;
  let draftPreview = null;
  let draftChangesFromPrevious = null;
  if (draft && policy.configured) {
    try {
      const proposed = quotedSnapshot(order, draft, policy);
      draftPreview = { provisional: true, issueReady: blockers.length === 0,
        items: proposed.items.map(item => ({ productName: item.productName, quantity: item.quantity,
          unitPriceCents: item.unitPriceCents, lineTotalCents: item.lineTotalCents })),
        itemSubtotalCents: proposed.itemSubtotalCents, deliveryCents: proposed.deliveryCents,
        taxCents: proposed.taxCents, totalCents: proposed.totalCents,
        fulfillmentMethod: proposed.fulfillmentMethod, deliveryArea: proposed.deliveryArea,
        deliveryAddress: proposed.deliveryAddress, terms: proposed.terms, quoteNote: proposed.quoteNote };
      if (rows[0]) draftChangesFromPrevious = quoteChanges(parse(rows[0].snapshot_json), proposed,
        rows[0].version);
    } catch { /* Current blockers retain the authoritative issue decision. */ }
  }
  return {
    order: { id: order.id, reference: order.reference, status: order.status,
      fulfillmentMethod: order.fulfillment_method, deliveryAddress: order.delivery_address,
      customerName: order.customer_name, customerEmail: order.customer_email,
      items: items.map(item => ({ orderItemId: item.order_item_id, productId: item.product_id,
        productName: item.product_name, quantity: Number(item.quantity), originalUnitPriceCents: item.unit_price_cents,
        currentUnitPriceCents: item.current_unit_price_cents, stockQuantity: item.stock_quantity,
        active: Boolean(item.active), stockStatus: item.stock_status })) },
    policy, draft, draftPreview, draftChangesFromPrevious,
    currentQuote: quoteModel(rows[0], rows[1]),
    history: rows.map((row, index) => quoteModel(row, rows[index + 1])),
    delivery: tasks[0] ? { quoteId: tasks[0].quote_id, version: Number(tasks[0].version),
      generation: Number(tasks[0].delivery_generation), status: deliveryState(tasks[0]),
      destinationKind: tasks[0].destination_kind,
      recipientEmail: tasks[0].recipient_email, attempts: Number(tasks[0].attempts),
      gatewayMessageId: tasks[0].gateway_message_id, lastErrorCode: tasks[0].last_error_code,
      operatorDeadlineAt: quoteUtcDateTime(tasks[0].operator_deadline_at),
      receiptVerifiedAt: quoteUtcDateTime(tasks[0].receipt_verified_at),
      manualHandoffActorEmail: tasks[0].manual_handoff_actor_email,
      manualHandoffMethod: tasks[0].manual_handoff_method, manualHandoffNote: tasks[0].manual_handoff_note,
      createdAt: quoteTimestamp(tasks[0], 'created_at'), updatedAt: quoteTimestamp(tasks[0], 'updated_at'),
      resolvedAt: quoteUtcDateTime(tasks[0].resolved_at) } : null,
    deliveryHistory: tasks.map(task => ({ quoteId: task.quote_id, version: Number(task.version),
      generation: Number(task.delivery_generation), status: deliveryState(task),
      destinationKind: task.destination_kind,
      recipientEmail: task.recipient_email, attempts: Number(task.attempts),
      gatewayMessageId: task.gateway_message_id, lastErrorCode: task.last_error_code,
      operatorDeadlineAt: quoteUtcDateTime(task.operator_deadline_at),
      receiptVerifiedAt: quoteUtcDateTime(task.receipt_verified_at),
      manualHandoffActorEmail: task.manual_handoff_actor_email,
      manualHandoffMethod: task.manual_handoff_method, manualHandoffNote: task.manual_handoff_note,
      createdAt: quoteTimestamp(task, 'created_at'), updatedAt: quoteTimestamp(task, 'updated_at'),
      resolvedAt: quoteUtcDateTime(task.resolved_at) })),
    actions: actions.map(action => ({ quoteId: action.quote_id, action: action.action,
      reason: action.reason, actorEmail: action.actor_email,
      createdAt: quoteTimestamp(action, 'created_at') })),
    correctionTasks: correctionTasks.map(task => ({ id: Number(task.id), quoteId: task.quote_id, version: Number(task.version),
      eventKind: task.event_kind, priorDeliveryState: task.prior_delivery_state,
      targetKind: task.target_kind, targetChannel: task.target_channel,
      sourceAccessReissueId: task.source_access_reissue_id,
      status: task.state, reason: task.reason, actorEmail: task.actor_email,
      completionActorEmail: task.completion_actor_email, completionMethod: task.completion_method,
      completionNote: task.completion_note,
      createdAt: quoteTimestamp(task, 'created_at'), resolvedAt: quoteUtcDateTime(task.resolved_at) })),
    targetReviews: targetReviews.map(row => ({ correctionTaskId: Number(row.correction_task_id),
      priorTargetKind: row.prior_target_kind, priorTargetChannel: row.prior_target_channel,
      targetKind: row.target_kind, targetChannel: row.target_channel,
      verificationChannel: row.verification_channel, verificationMethod: row.verification_method,
      actorEmail: row.actor_email, reason: row.reason, approvalReason: row.approval_reason,
      createdAt: quoteTimestamp(row, 'created_at') })),
    accessHistory: accessHistory.map(row => ({ id: Number(row.id), quoteId: row.quote_id, kind: row.kind,
      verifiedChannel: row.verified_channel, verificationMethod: row.verification_method,
      verifiedDetailType: row.verified_detail_type, destinationKind: row.destination_kind,
      approvalReason: row.approval_reason, actorEmail: row.actor_email, reason: row.reason, handoffState: row.handoff_state,
      handoffActorEmail: row.handoff_actor_email, handoffMethod: row.handoff_method,
      handoffNote: row.handoff_note, handoffAt: quoteUtcDateTime(row.handoff_at),
      createdAt: quoteTimestamp(row, 'created_at') })),
    eligibility: { canDraft: ['REQUESTED','CONFIRMED'].includes(order.status), canIssue: blockers.length === 0, blockers },
  };
}

function validatedDraft(input, orderItems) {
  if (!input || !Array.isArray(input.items) || input.items.length !== orderItems.length) throw bad('Price every requested item in the draft.');
  const source = new Map(orderItems.map(item => [Number(item.order_item_id), item]));
  const seen = new Set();
  const items = input.items.map(item => {
    const id = Number(item.orderItemId);
    if (!Number.isSafeInteger(id) || !source.has(id) || seen.has(id)) throw bad('Draft items must match this order exactly.');
    seen.add(id);
    const original = source.get(id);
    return { orderItemId: id, productId: original.product_id, productName: original.product_name,
      quantity: Number(original.quantity), originalUnitPriceCents: original.unit_price_cents,
      unitPriceCents: amount(item.unitPriceCents, 'unit price', true) };
  });
  return { items, deliveryArea: safeText(input.deliveryArea, 'delivery area', 100),
    deliveryFeeCents: amount(input.deliveryFeeCents, 'delivery fee', true),
    terms: safeText(input.terms, 'quote note', 2000) };
}
export async function saveOrderQuoteDraft(db, orderId, input, actor) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { order, items } = await orderAndItems(connection, orderId, true);
    if (!['REQUESTED','CONFIRMED'].includes(order.status)) throw new HttpError(409, 'ORDER_STATE', 'This order can no longer be quoted.');
    const draft = validatedDraft(input, items);
    const policy = await orderQuotePolicy(connection);
    await connection.execute(`INSERT INTO order_quote_drafts (order_id,draft_json,policy_revision,actor_id,actor_email)
      VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE draft_json=VALUES(draft_json),policy_revision=VALUES(policy_revision),
      actor_id=VALUES(actor_id),actor_email=VALUES(actor_email)`, [orderId, frozen(draft), policy.revision, actor.id, actor.email]);
    await connection.commit();
    return adminOrderQuote(db, orderId);
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

function quotedSnapshot(order, draft, policy) {
  const values = policy.values;
  if (!policy.configured) throw new HttpError(409, 'POLICY_UNCONFIGURED', 'Complete the quote policy before issuing a final amount.');
  if (order.fulfillment_method === 'delivery') {
    if (!values.deliveryEnabled || !order.delivery_address?.trim() || !draft.deliveryArea ||
      !values.deliveryAreas.includes(draft.deliveryArea)) throw new HttpError(409, 'DELIVERY_UNCONFIGURED', 'Verify the delivery address and choose a covered area.');
    if (draft.deliveryFeeCents !== values.deliveryFeeCents) throw new HttpError(409, 'DELIVERY_FEE_CHANGED', 'The delivery fee must match the current owner policy.');
  } else if (!values.collectionEnabled) throw new HttpError(409, 'COLLECTION_UNCONFIGURED', 'Collection is not enabled in the quote policy.');
  if (draft.items.some(item => item.unitPriceCents == null || (item.unitPriceCents === 0 && !values.allowZeroPrice)))
    throw new HttpError(409, 'PRICE_NOT_FINAL', 'Every item needs a permitted final price.');
  const items = draft.items.map(item => ({ ...item,
    lineTotalCents: item.unitPriceCents * item.quantity }));
  const itemSubtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const deliveryCents = order.fulfillment_method === 'delivery' ? draft.deliveryFeeCents : 0;
  const taxableCents = itemSubtotalCents + deliveryCents;
  const rate = values.taxRateBasisPoints || 0;
  const taxCents = values.taxMode === 'excluded' ? Math.round(taxableCents * rate / 10_000)
    : values.taxMode === 'included' ? Math.round(taxableCents * rate / (10_000 + rate)) : 0;
  const totalCents = taxableCents + (values.taxMode === 'excluded' ? taxCents : 0);
  if (![itemSubtotalCents, deliveryCents, taxCents, totalCents].every(Number.isSafeInteger) || totalCents > 100_000_000_000)
    throw bad('The quote total is too large.');
  return { items, itemSubtotalCents, deliveryCents, taxCents, totalCents,
    currency: 'ZAR', fulfillmentMethod: order.fulfillment_method, deliveryAddress: order.delivery_address,
    deliveryArea: draft.deliveryArea, terms: values.cancellationTerms,
    quoteNote: draft.terms, taxDisplay: values.taxDisplay, taxMode: values.taxMode,
    policyRevision: policy.revision, policySnapshot: values };
}

export async function issueOrderQuote(db, orderId, input, actor) {
  const operationId = safeOperation(input?.operationId);
  const reason = safeText(input?.reason, 'issue reason', 500);
  const connection = await db.getConnection();
  let decisionSecret = null;
  try {
    await connection.beginTransaction();
    const { order } = await orderAndItems(connection, orderId, true);
    await cleanupDeliveryMaterial(connection, orderId);
    await expireLatestQuote(connection, orderId);
    const [[priorOperation]] = await connection.execute('SELECT quote_id FROM order_quote_actions WHERE order_id=? AND operation_id=?', [orderId, operationId]);
    if (priorOperation) {
      await connection.commit();
      return { ...(await adminOrderQuote(db, orderId)), replayed: true, linkReissueRequired: true };
    }
    const [[draftRow]] = await connection.execute('SELECT draft_json FROM order_quote_drafts WHERE order_id=? FOR UPDATE', [orderId]);
    const draft = draftRow ? parse(draftRow.draft_json) : null;
    const policy = await orderQuotePolicy(connection);
    const rows = await quoteRows(connection, orderId);
    const blockers = await issueBlockers(connection, order, policy, draft, rows);
    if (blockers.length) throw new HttpError(409, 'QUOTE_NOT_READY', `This order cannot be offered yet: ${blockers.join(', ')}.`, { blockers });
    const snapshot = quotedSnapshot(order, draft, policy);
    const version = Number(rows[0]?.version || 0) + 1;
    decisionSecret = randomBytes(32).toString('hex');
    const encoded = frozen(snapshot);
    const [created] = await connection.execute(`INSERT INTO order_quote_versions
      (order_id,version,state,snapshot_json,content_hash,decision_token_hash,issue_operation_id,actor_id,actor_email,issue_reason,expires_at)
      VALUES (?,?,'OFFERED',?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR))`,
      [orderId, version, encoded, digest(encoded), secretHash(decisionSecret), operationId,
        actor.id, actor.email, reason || null, policy.values.validityHours]);
    await connection.execute(`INSERT INTO order_quote_actions
      (order_id,quote_id,operation_id,action,reason,actor_id,actor_email) VALUES (?,?,?,'ISSUED',?,?,?)`,
      [orderId, created.insertId, operationId, reason || null, actor.id, actor.email]);
    const material = encryptedDeliverySecret(decisionSecret, orderId, created.insertId, version);
    const deliveryState = policy.values.contactRoute === 'email' ? 'EMAIL_QUEUED' : 'MANUAL_ACTION_REQUIRED';
    await connection.execute(`INSERT INTO order_quote_delivery_tasks
      (order_id,quote_id,version,state,destination_kind,recipient_email,key_id,encrypted_decision_secret,secret_expires_at)
      VALUES (?,?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))`,
      [orderId, created.insertId, version, deliveryState, 'ORIGINAL_CHANNEL',
        deliveryState === 'EMAIL_QUEUED' ? order.customer_email : null, material?.keyId || null, material?.ciphertext || null]);
    await connection.commit();
    const detail = await adminOrderQuote(db, orderId);
    return { ...detail, decisionPath: `/order-status?reference=${encodeURIComponent(order.reference)}#decision=${decisionSecret}`,
      deliveryState, localTestOnly: true };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function withdrawOrderQuote(db, orderId, input, actor) {
  const operationId = safeOperation(input?.operationId);
  const reason = safeText(input?.reason, 'withdrawal reason', 500, true);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await orderAndItems(connection, orderId, true);
    const [[priorOperation]] = await connection.execute('SELECT id FROM order_quote_actions WHERE order_id=? AND operation_id=?', [orderId, operationId]);
    if (priorOperation) { await connection.commit(); return { ...(await adminOrderQuote(db, orderId)), replayed: true }; }
    const [[quote]] = await connection.execute('SELECT id,version,state FROM order_quote_versions WHERE order_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE', [orderId]);
    if (!quote || !['OFFERED','ACCEPTED'].includes(quote.state)) throw new HttpError(409, 'QUOTE_STATE', 'There is no active quote to withdraw.');
    await recordCorrectionTask(connection, orderId, quote, 'WITHDRAWN', operationId, reason, actor);
    await connection.execute("UPDATE order_quote_versions SET state='WITHDRAWN',withdrawn_at=UTC_TIMESTAMP() WHERE id=?", [quote.id]);
    await connection.execute(`UPDATE order_quote_delivery_tasks
      SET state='CORRECTION_REQUIRED',key_id=NULL,encrypted_decision_secret=NULL,secret_expires_at=NULL
      WHERE quote_id=? AND state IN ('MANUAL_ACTION_REQUIRED','EMAIL_QUEUED','BUYER_ACTION_OBSERVED')`, [quote.id]);
    await connection.execute(`INSERT INTO order_quote_actions
      (order_id,quote_id,operation_id,action,reason,actor_id,actor_email) VALUES (?,?,?,'WITHDRAWN',?,?,?)`,
      [orderId, quote.id, operationId, reason, actor.id, actor.email]);
    await connection.commit();
    return adminOrderQuote(db, orderId);
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

function reviewAccessIdentity(order, items, input, actor) {
  if (!['STAFF', 'SUPER_ADMIN'].includes(actor?.role)) throw new HttpError(403, 'FORBIDDEN', 'Staff access is required.');
  const identity = input?.identity;
  const channel = identity?.verifiedChannel;
  const method = identity?.verificationMethod;
  if (!((channel === 'ORIGINAL_PHONE' && method === 'CALLBACK') ||
    (channel === 'ORIGINAL_EMAIL' && method === 'REPLY')) || identity?.contactConfirmed !== true)
    throw bad('Record the completed callback or reply through the original contact channel.');
  const original = channel === 'ORIGINAL_PHONE' ? String(order.customer_phone || '').replace(/\D/g, '')
    : String(order.customer_email || '').trim().toLowerCase();
  const supplied = channel === 'ORIGINAL_PHONE' ? String(identity.originalContact || '').replace(/\D/g, '')
    : String(identity.originalContact || '').trim().toLowerCase();
  if (!original || supplied !== original) throw new HttpError(409, 'ORIGINAL_CHANNEL_MISMATCH', 'Confirm the original contact channel before reissuing access.');
  const productName = safeText(identity?.orderItem?.productName, 'requested product', 255, true).toLowerCase();
  const quantity = Number(identity?.orderItem?.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || !items.some(item =>
    String(item.product_name).trim().toLowerCase() === productName && Number(item.quantity) === quantity))
    throw new HttpError(409, 'ORDER_DETAIL_MISMATCH', 'Confirm a requested product and quantity with the buyer.');
  const reason = safeText(input?.reason, 'reissue reason', 500, true);
  const destination = input?.destination || { kind: 'ORIGINAL_CHANNEL' };
  const kind = destination.kind;
  let destinationValue;
  let approvalReason = null;
  if (kind === 'ORIGINAL_CHANNEL') destinationValue = original;
  else {
    if (!['NEW_PHONE','NEW_EMAIL'].includes(kind)) throw bad('Choose a supported contact destination.');
    if (actor.role !== 'SUPER_ADMIN') throw new HttpError(403, 'NEW_DESTINATION_REVIEW_REQUIRED', 'A Super Admin must review a new contact destination.');
    approvalReason = safeText(input?.approvalReason, 'new destination approval reason', 500, true);
    destinationValue = kind === 'NEW_PHONE' ? String(destination.value || '').replace(/\D/g, '')
      : String(destination.value || '').trim().toLowerCase();
    if (kind === 'NEW_PHONE' ? destinationValue.length < 9 || destinationValue.length > 15
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinationValue)) throw bad('Enter a valid reviewed destination.');
  }
  const destinationHash = digest(`casa-access-destination-v1\0${kind}\0${destinationValue}`);
  return { channel, method, detailType: 'ORDER_ITEM', destinationKind: kind, destinationHash, approvalReason,
    reason, fingerprint: digest(frozen({ channel, method, original, productName, quantity, kind,
      destinationHash, reason, approvalReason })) };
}
async function checkAccessReplay(connection, orderId, operationId, kind, fingerprint) {
  const [[prior]] = await connection.execute('SELECT kind,request_fingerprint FROM order_quote_access_reissues WHERE order_id=? AND operation_id=?', [orderId, operationId]);
  if (prior) {
    if (prior.kind !== kind || prior.request_fingerprint !== fingerprint) throw new HttpError(409, 'OPERATION_ID_REUSED', 'This access action cannot be reused for different details.');
    return true;
  }
  const [[action]] = await connection.execute('SELECT id FROM order_quote_actions WHERE order_id=? AND operation_id=?', [orderId, operationId]);
  if (action) throw new HttpError(409, 'OPERATION_ID_REUSED', 'This access action cannot reuse another operation ID.');
  return false;
}
async function recordAccessReissue(connection, orderId, quoteId, operationId, kind, review, actor, capabilityHash, deliveryGeneration = null) {
  await connection.execute(`INSERT INTO order_quote_access_reissues
    (order_id,quote_id,kind,operation_id,request_fingerprint,verified_channel,verification_method,
      verified_detail_type,destination_kind,destination_hash,capability_hash_at_issue,delivery_generation_at_issue,
      approval_reason,actor_id,actor_email,reason)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [orderId, quoteId, kind, operationId, review.fingerprint,
    review.channel, review.method, review.detailType, review.destinationKind, review.destinationHash,
    capabilityHash, deliveryGeneration, review.approvalReason, actor.id, actor.email, review.reason]);
  await connection.execute(`INSERT INTO order_quote_actions
    (order_id,quote_id,operation_id,action,reason,actor_id,actor_email)
    VALUES (?,?,?,?,?,?,?)`, [orderId, quoteId, operationId,
    kind === 'STATUS' ? 'STATUS_ACCESS_ROTATED' : 'DECISION_ACCESS_REISSUED', review.reason, actor.id, actor.email]);
}
export async function recoverOrderStatusAccess(db, orderId, input, actor) {
  const operationId = safeOperation(input?.operationId);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { order, items } = await orderAndItems(connection, orderId, true);
    const review = reviewAccessIdentity(order, items, input, actor);
    if (await checkAccessReplay(connection, orderId, operationId, 'STATUS', review.fingerprint)) {
      await connection.commit();
      return { ...(await adminOrderQuote(db, orderId)), replayed: true, linkReissueRequired: true };
    }
    const secret = randomBytes(32).toString('hex');
    await connection.execute(`INSERT INTO order_status_capabilities (order_id,token_hash,revoked_at)
      VALUES (?,?,NULL) ON DUPLICATE KEY UPDATE token_hash=VALUES(token_hash),revoked_at=NULL`,
      [orderId, secretHash(secret)]);
    await connection.execute('UPDATE order_buyer_sessions SET revoked_at=UTC_TIMESTAMP() WHERE order_id=? AND revoked_at IS NULL', [orderId]);
    await recordAccessReissue(connection, orderId, null, operationId, 'STATUS', review, actor, secretHash(secret));
    await connection.commit();
    return { ...(await adminOrderQuote(db, orderId)), statusPath: `/order-status?reference=${encodeURIComponent(order.reference)}#status=${secret}`,
      deliveryState: 'MANUAL_ACTION_REQUIRED', localTestOnly: quoteLocalTestMode() };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
export async function reissueQuoteDecisionAccess(db, orderId, input, actor) {
  if (!quoteLocalTestMode()) throw new HttpError(403, 'QUOTE_REISSUE_GATED', 'Quote decision links are not available for live orders yet.');
  const operationId = safeOperation(input?.operationId);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { order, items } = await orderAndItems(connection, orderId, true);
    const review = reviewAccessIdentity(order, items, input, actor);
    if (await checkAccessReplay(connection, orderId, operationId, 'DECISION', review.fingerprint)) {
      await connection.commit();
      return { ...(await adminOrderQuote(db, orderId)), replayed: true, linkReissueRequired: true };
    }
    const [[quote]] = await connection.execute(`SELECT id,version,state,expires_at,snapshot_json FROM order_quote_versions
      WHERE order_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE`, [orderId]);
    const [[clock]] = quote ? await connection.execute('SELECT expires_at>UTC_TIMESTAMP() AS valid FROM order_quote_versions WHERE id=?', [quote.id]) : [[null]];
    if (!quote || quote.state !== 'OFFERED' || !clock?.valid) throw new HttpError(409, 'QUOTE_NOT_CURRENT', 'Only the current unexpired offer can have a new decision link.');
    const [[deliveryTask]] = await connection.execute('SELECT state FROM order_quote_delivery_tasks WHERE quote_id=? FOR UPDATE', [quote.id]);
    if (['EMAIL_CLAIMED','UNKNOWN','ACCEPTED_BY_GATEWAY','VERIFIED_RECEIPT'].includes(deliveryTask?.state))
      throw new HttpError(409, 'DELIVERY_OUTCOME_REVIEW_REQUIRED', 'Review the previous delivery outcome before reissuing this link.');
    const route = parse(quote.snapshot_json).policySnapshot?.contactRoute;
    const autoEmail = route === 'email' && review.destinationKind === 'ORIGINAL_CHANNEL' && review.channel === 'ORIGINAL_EMAIL';
    if (autoEmail) {
      const { activeId, keys } = deliveryKeys();
      if (!order.customer_email || !keys[activeId] || process.env.CASA_QUOTE_LOCAL_EMAIL_WORKER !== '1')
        throw new HttpError(409, 'QUOTE_DELIVERY_NOT_READY', 'The approved email delivery path is unavailable. Staff must review the quote.');
    }
    const secret = randomBytes(32).toString('hex');
    const material = encryptedDeliverySecret(secret, orderId, quote.id, Number(quote.version));
    await connection.execute('UPDATE order_quote_versions SET decision_token_hash=? WHERE id=?', [secretHash(secret), quote.id]);
    await connection.execute('UPDATE order_buyer_sessions SET revoked_at=UTC_TIMESTAMP() WHERE quote_id=? AND revoked_at IS NULL', [quote.id]);
    const deliveryState = autoEmail ? 'EMAIL_QUEUED' : 'MANUAL_ACTION_REQUIRED';
    const [updatedTask] = await connection.execute(`UPDATE order_quote_delivery_tasks SET state=?,delivery_generation=delivery_generation+1,
      destination_kind=?,recipient_email=?,key_id=?,encrypted_decision_secret=?,
      secret_expires_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE),resolved_at=NULL,
      claim_token=NULL,claim_expires_at=NULL,attempts=0,gateway_message_id=NULL,last_error_code=NULL,
      operator_deadline_at=NULL,receipt_verified_at=NULL,manual_handoff_actor_id=NULL,
      manual_handoff_actor_email=NULL,manual_handoff_method=NULL,manual_handoff_note=NULL
      WHERE quote_id=?`, [deliveryState, review.destinationKind, autoEmail ? order.customer_email : null,
        material?.keyId || null, material?.ciphertext || null, quote.id]);
    if (!updatedTask.affectedRows) throw new HttpError(409, 'DELIVERY_TASK_MISSING', 'This quote has no recoverable delivery task. Staff review is required.');
    const [[newTask]] = await connection.execute('SELECT delivery_generation FROM order_quote_delivery_tasks WHERE quote_id=?', [quote.id]);
    await recordAccessReissue(connection, orderId, quote.id, operationId, 'DECISION', review, actor,
      secretHash(secret), Number(newTask.delivery_generation));
    await connection.commit();
    return { ...(await adminOrderQuote(db, orderId)), decisionPath: `/order-status?reference=${encodeURIComponent(order.reference)}#decision=${secret}`,
      deliveryState, localTestOnly: quoteLocalTestMode() };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

const privateMaterialPattern = /(?:#(?:decision|status)=|\b[a-f0-9]{64}\b)/i;
const handoffMethods = new Set(['CALLBACK','EMAIL_REPLY','WHATSAPP','IN_PERSON']);
function handoffInput(input, actor) {
  if (!['STAFF','SUPER_ADMIN'].includes(actor?.role)) throw new HttpError(403, 'FORBIDDEN', 'Staff access is required.');
  const operationId = safeOperation(input?.operationId);
  const method = input?.method;
  if (!handoffMethods.has(method)) throw bad('Choose how the buyer was contacted.');
  const note = safeText(input?.note, 'handoff note', 400, true);
  if (privateMaterialPattern.test(note)) throw bad('Do not put a private link or secret in the handoff note.');
  return { operationId, method, note };
}
function normalizedDestination(kind, channel, value) {
  if (kind === 'NEW_PHONE' || (kind === 'ORIGINAL_CHANNEL' && channel === 'ORIGINAL_PHONE'))
    return String(value || '').replace(/\D/g, '');
  return String(value || '').trim().toLowerCase();
}
export async function recordAccessHandoff(db, orderId, input, actor) {
  const { operationId, method, note } = handoffInput(input, actor);
  const accessId = Number(input?.accessReissueId);
  const outcome = input?.outcome;
  if (!Number.isSafeInteger(accessId) || accessId < 1 || !['HANDOFF_RECORDED','FAILED','UNKNOWN'].includes(outcome))
    throw bad('Choose the exact recovery task and its outcome.');
  if (outcome === 'HANDOFF_RECORDED' && (input?.recipientConfirmed !== true || input?.linkWasShared !== true))
    throw bad('Confirm that the private link was handed to the approved recipient.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute('SELECT id,customer_phone,customer_email FROM orders WHERE id=? FOR UPDATE', [orderId]);
    if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const [[access]] = await connection.execute('SELECT * FROM order_quote_access_reissues WHERE id=? AND order_id=? FOR UPDATE', [accessId, orderId]);
    if (!access) throw new HttpError(404, 'ACCESS_TASK_NOT_FOUND', 'This recovery task was not found.');
    if (access.destination_kind !== 'ORIGINAL_CHANNEL' && actor.role !== 'SUPER_ADMIN')
      throw new HttpError(403, 'NEW_DESTINATION_REVIEW_REQUIRED', 'A Super Admin must complete a changed-destination handoff.');
    const destination = normalizedDestination(access.destination_kind, access.verified_channel, input?.destinationValue);
    if (!destination || digest(`casa-access-destination-v1\0${access.destination_kind}\0${destination}`) !== access.destination_hash)
      throw new HttpError(409, 'DESTINATION_MISMATCH', 'Use the exact approved destination for this recovery task.');
    if (access.destination_kind === 'ORIGINAL_CHANNEL') {
      const original = normalizedDestination(access.destination_kind, access.verified_channel,
        access.verified_channel === 'ORIGINAL_PHONE' ? order.customer_phone : order.customer_email);
      if (destination !== original) throw new HttpError(409, 'ORIGINAL_CHANNEL_MISMATCH', 'The original contact channel changed. Review this order.');
    }
    if (access.handoff_operation_id === operationId) {
      if (access.handoff_state !== outcome || access.handoff_method !== method || access.handoff_note !== note ||
          Number(access.handoff_actor_id) !== Number(actor.id)) throw new HttpError(409, 'OPERATION_ID_REUSED', 'This handoff action ID belongs to different details.');
      await connection.commit();
      return { replayed: true, accessReissueId: accessId, status: outcome, verifiedReceipt: false };
    }
    if (access.handoff_state !== 'MANUAL_ACTION_REQUIRED') throw new HttpError(409, 'ACCESS_HANDOFF_CLOSED', 'This recovery task already has an outcome. Review it before reissuing access.');
    const [[priorAction]] = await connection.execute('SELECT id FROM order_quote_actions WHERE order_id=? AND operation_id=?', [orderId, operationId]);
    if (priorAction) throw new HttpError(409, 'OPERATION_ID_REUSED', 'This action ID belongs to another change.');
    if (outcome === 'HANDOFF_RECORDED' && access.kind === 'STATUS') {
      const [[capability]] = await connection.execute('SELECT token_hash,revoked_at FROM order_status_capabilities WHERE order_id=?', [orderId]);
      if (!capability || capability.revoked_at || capability.token_hash !== access.capability_hash_at_issue)
        throw new HttpError(409, 'ACCESS_REISSUED_AGAIN', 'This status link was replaced. Use the latest recovery task.');
    } else if (outcome === 'HANDOFF_RECORDED') {
      const [[quote]] = await connection.execute(`SELECT id,state,decision_token_hash,expires_at>UTC_TIMESTAMP() AS valid
        FROM order_quote_versions WHERE order_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE`, [orderId]);
      if (!quote || Number(quote.id) !== Number(access.quote_id) || quote.state !== 'OFFERED' || !quote.valid ||
          quote.decision_token_hash !== access.capability_hash_at_issue)
        throw new HttpError(409, 'ACCESS_REISSUED_AGAIN', 'This quote link is no longer current.');
    }
    await connection.execute(`UPDATE order_quote_access_reissues SET handoff_state=?,handoff_operation_id=?,
      handoff_actor_id=?,handoff_actor_email=?,handoff_method=?,handoff_note=?,handoff_at=UTC_TIMESTAMP()
      WHERE id=?`, [outcome, operationId, actor.id, actor.email, method, note, accessId]);
    if (access.kind === 'DECISION') {
      const [[task]] = await connection.execute('SELECT id,state,destination_kind,delivery_generation FROM order_quote_delivery_tasks WHERE quote_id=? FOR UPDATE', [access.quote_id]);
      const matchesTask = task?.state === 'MANUAL_ACTION_REQUIRED' && task.destination_kind === access.destination_kind &&
        Number(task.delivery_generation) === Number(access.delivery_generation_at_issue);
      if (outcome === 'HANDOFF_RECORDED' && !matchesTask)
        throw new HttpError(409, 'DELIVERY_TASK_NOT_MANUAL', 'This quote delivery is not an open manual handoff task.');
      if (matchesTask && (outcome === 'HANDOFF_RECORDED' || access.handoff_state === 'MANUAL_ACTION_REQUIRED')) {
        const [[currentQuote]] = await connection.execute('SELECT decision_token_hash FROM order_quote_versions WHERE id=?', [access.quote_id]);
        if (currentQuote?.decision_token_hash === access.capability_hash_at_issue) {
          if (outcome === 'HANDOFF_RECORDED') await connection.execute(`UPDATE order_quote_delivery_tasks SET state='MANUAL_HANDOFF_RECORDED',
            manual_handoff_actor_id=?,manual_handoff_actor_email=?,manual_handoff_method=?,manual_handoff_note=?,
            resolved_at=UTC_TIMESTAMP(),key_id=NULL,encrypted_decision_secret=NULL,secret_expires_at=NULL
            WHERE id=?`, [actor.id, actor.email, method, note, task.id]);
          else await connection.execute(`UPDATE order_quote_delivery_tasks SET state=?,last_error_code=?,
            key_id=CASE WHEN ?='FAILED' THEN NULL ELSE key_id END,
            encrypted_decision_secret=CASE WHEN ?='FAILED' THEN NULL ELSE encrypted_decision_secret END,
            secret_expires_at=CASE WHEN ?='FAILED' THEN NULL ELSE secret_expires_at END,
            operator_deadline_at=CASE WHEN ?='UNKNOWN' THEN LEAST(secret_expires_at,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)) ELSE NULL END
            WHERE id=?`, [outcome, 'STAFF_HANDOFF_'+outcome, outcome, outcome, outcome, outcome, task.id]);
          if (outcome === 'HANDOFF_RECORDED') await connection.execute(`INSERT INTO order_quote_delivery_handoffs
            (order_id,quote_id,delivery_generation,operation_id,destination_kind,destination_channel,destination_hash,
              method,actor_id,actor_email) VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [orderId, access.quote_id, Number(task.delivery_generation), operationId, access.destination_kind,
            access.destination_kind === 'ORIGINAL_CHANNEL' ? access.verified_channel : access.destination_kind,
            access.destination_hash, method, actor.id, actor.email]);
        }
      }
    }
    await connection.execute(`INSERT INTO order_quote_actions
      (order_id,quote_id,operation_id,action,reason,actor_id,actor_email)
      VALUES (?,?,?,?,?,?,?)`, [orderId, access.quote_id, operationId,
      outcome === 'HANDOFF_RECORDED' ? 'ACCESS_HANDOFF_RECORDED' : `ACCESS_HANDOFF_${outcome}`,
      `${accessId}:${method}:${note}`, actor.id, actor.email]);
    await connection.commit();
    return { accessReissueId: accessId, status: outcome, verifiedReceipt: false };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
export async function reviewQuoteCorrectionTarget(db, orderId, input, actor) {
  if (actor?.role !== 'SUPER_ADMIN') throw new HttpError(403, 'FORBIDDEN', 'A Super Admin must review an unknown correction recipient.');
  const operationId = safeOperation(input?.operationId);
  const correctionId = Number(input?.correctionTaskId);
  if (!Number.isSafeInteger(correctionId) || correctionId < 1) throw bad('Choose the exact correction task.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { order, items } = await orderAndItems(connection, orderId, true);
    const [[task]] = await connection.execute(`SELECT * FROM order_quote_correction_tasks
      WHERE id=? AND order_id=? FOR UPDATE`, [correctionId, orderId]);
    if (!task) throw new HttpError(404, 'CORRECTION_TASK_NOT_FOUND', 'Correction task not found.');
    const requestedKind = input?.destination?.kind || 'ORIGINAL_CHANNEL';
    if (!['ORIGINAL_CHANNEL','NEW_EMAIL','NEW_PHONE','IN_PERSON'].includes(requestedKind))
      throw bad('Choose a supported recipient.');
    if (requestedKind === 'IN_PERSON' && (input?.destination?.value || input?.recipientPresent !== true))
      throw bad('Confirm the in-person recipient without entering a contact address.');
    const review = reviewAccessIdentity(order, items,
      requestedKind === 'IN_PERSON' ? { ...input, destination: { kind: 'ORIGINAL_CHANNEL' } } : input, actor);
    if (privateMaterialPattern.test(review.reason) || privateMaterialPattern.test(review.approvalReason || ''))
      throw bad('Do not put a private link or secret in the review reason.');
    const targetKind = requestedKind;
    const targetChannel = requestedKind === 'ORIGINAL_CHANNEL' ? review.channel : requestedKind;
    const targetHash = requestedKind === 'IN_PERSON'
      ? digest(`casa-in-person-recipient-v1\0${orderId}:${task.quote_id}`) : review.destinationHash;
    const fingerprint = digest(frozen({ correctionId, operationId, identity: review.fingerprint,
      requestedKind, targetChannel, targetHash, recipientPresent: requestedKind === 'IN_PERSON' }));
    const [[prior]] = await connection.execute(`SELECT * FROM order_quote_correction_target_reviews
      WHERE order_id=? AND operation_id=? FOR UPDATE`, [orderId, operationId]);
    if (prior) {
      if (Number(prior.correction_task_id) !== correctionId || prior.request_fingerprint !== fingerprint ||
          Number(prior.actor_id) !== Number(actor.id))
        throw new HttpError(409, 'OPERATION_ID_REUSED', 'This review action ID belongs to different details.');
      await connection.commit();
      return { ...(await adminOrderQuote(db, orderId)), replayed: true, reviewedCorrectionTaskId: correctionId };
    }
    if (task.state !== 'TARGET_REVIEW_REQUIRED')
      throw new HttpError(409, 'CORRECTION_REVIEW_NOT_REQUIRED', 'This correction target has already been resolved.');
    const [[otherAction]] = await connection.execute(`SELECT id FROM order_quote_actions
      WHERE order_id=? AND operation_id=?`, [orderId, operationId]);
    if (otherAction) throw new HttpError(409, 'OPERATION_ID_REUSED', 'This action ID belongs to another change.');
    const [[duplicate]] = await connection.execute(`SELECT id FROM order_quote_correction_tasks
      WHERE quote_id=? AND event_kind=? AND target_hash=? AND id<>? FOR UPDATE`,
    [task.quote_id, task.event_kind, targetHash, correctionId]);
    if (duplicate) throw new HttpError(409, 'CORRECTION_TARGET_ALREADY_TRACKED', 'This recipient already has a correction task.');
    await connection.execute(`INSERT INTO order_quote_correction_target_reviews
      (order_id,quote_id,correction_task_id,operation_id,request_fingerprint,prior_target_kind,
       prior_target_channel,prior_target_hash,prior_source_access_reissue_id,target_kind,target_channel,
       target_hash,verification_channel,verification_method,actor_id,actor_email,reason,approval_reason)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [orderId, task.quote_id, correctionId, operationId,
      fingerprint, task.target_kind, task.target_channel, task.target_hash, task.source_access_reissue_id,
      targetKind, targetChannel, targetHash, review.channel, review.method, actor.id, actor.email,
      review.reason, review.approvalReason]);
    await connection.execute(`UPDATE order_quote_correction_tasks SET target_kind=?,target_channel=?,
      target_hash=?,source_access_reissue_id=NULL,state='MANUAL_ACTION_REQUIRED' WHERE id=?`,
    [targetKind, targetChannel, targetHash, correctionId]);
    await connection.execute(`INSERT INTO order_quote_actions
      (order_id,quote_id,operation_id,action,reason,actor_id,actor_email)
      VALUES (?,?,?,'CORRECTION_TARGET_REVIEWED',?,?,?)`,
    [orderId, task.quote_id, operationId, `${correctionId}:${review.reason}`.slice(0, 500), actor.id, actor.email]);
    await connection.commit();
    return { ...(await adminOrderQuote(db, orderId)), reviewedCorrectionTaskId: correctionId };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
export async function completeQuoteCorrection(db, orderId, input, actor) {
  const { operationId, method, note } = handoffInput(input, actor);
  const correctionId = Number(input?.correctionTaskId);
  if (!Number.isSafeInteger(correctionId) || correctionId < 1 || input?.recipientConfirmed !== true)
    throw bad('Choose the correction task and confirm the buyer was contacted.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute('SELECT id,customer_phone,customer_email FROM orders WHERE id=? FOR UPDATE', [orderId]);
    if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const [[task]] = await connection.execute('SELECT * FROM order_quote_correction_tasks WHERE id=? AND order_id=? FOR UPDATE', [correctionId, orderId]);
    if (!task) throw new HttpError(404, 'CORRECTION_TASK_NOT_FOUND', 'Correction task not found.');
    if (!task.target_hash || task.state === 'TARGET_REVIEW_REQUIRED')
      throw new HttpError(409, 'CORRECTION_TARGET_REVIEW_REQUIRED', 'The actual recipient must be reviewed before this correction can be closed.');
    if (['NEW_EMAIL','NEW_PHONE'].includes(task.target_kind) && actor.role !== 'SUPER_ADMIN')
      throw new HttpError(403, 'NEW_DESTINATION_REVIEW_REQUIRED', 'A Super Admin must complete a changed-destination correction.');
    if (task.target_kind === 'IN_PERSON') {
      if (method !== 'IN_PERSON' || input?.inPersonIdentityConfirmed !== true ||
          task.target_hash !== digest(`casa-in-person-recipient-v1\0${orderId}:${task.quote_id}`))
        throw new HttpError(409, 'CORRECTION_DESTINATION_MISMATCH', 'Confirm the original in-person recipient before closing this correction.');
      const productName = safeText(input?.orderItem?.productName, 'requested product', 255, true).toLowerCase();
      const quantity = Number(input?.orderItem?.quantity);
      const [items] = await connection.execute('SELECT product_name,quantity FROM order_items WHERE order_id=?', [orderId]);
      if (!Number.isSafeInteger(quantity) || !items.some(item =>
        String(item.product_name).trim().toLowerCase() === productName && Number(item.quantity) === quantity))
        throw new HttpError(409, 'ORDER_DETAIL_MISMATCH', 'Confirm the order detail with the in-person recipient.');
    } else {
      const destination = normalizedDestination(task.target_kind, task.target_channel,
        input?.destinationValue ?? input?.originalContact);
      if (!destination || digest(`casa-access-destination-v1\0${task.target_kind}\0${destination}`) !== task.target_hash)
        throw new HttpError(409, 'CORRECTION_DESTINATION_MISMATCH', 'Contact the actual approved recipient of this quote.');
      if (task.target_kind === 'ORIGINAL_CHANNEL') {
      if (input?.originalChannel && input.originalChannel !== task.target_channel)
        throw new HttpError(409, 'CORRECTION_DESTINATION_MISMATCH', 'Use the original channel recorded for this quote.');
      const original = normalizedDestination('ORIGINAL_CHANNEL', task.target_channel,
        task.target_channel === 'ORIGINAL_PHONE' ? order.customer_phone : order.customer_email);
      if (!original || destination !== original)
        throw new HttpError(409, 'CORRECTION_DESTINATION_MISMATCH', 'Confirm the original contact before closing this correction.');
      }
    }
    if (task.completion_operation_id === operationId) {
      if (task.state !== 'MANUAL_HANDOFF_RECORDED' || task.completion_method !== method ||
          task.completion_note !== note || Number(task.completion_actor_id) !== Number(actor.id))
        throw new HttpError(409, 'OPERATION_ID_REUSED', 'This correction action ID belongs to different details.');
      await connection.commit();
      return { replayed: true, correctionTaskId: correctionId, status: 'MANUAL_HANDOFF_RECORDED', verifiedReceipt: false };
    }
    if (task.state !== 'MANUAL_ACTION_REQUIRED') throw new HttpError(409, 'CORRECTION_CLOSED', 'This correction task is already closed.');
    const [[priorAction]] = await connection.execute('SELECT id FROM order_quote_actions WHERE order_id=? AND operation_id=?', [orderId, operationId]);
    if (priorAction) throw new HttpError(409, 'OPERATION_ID_REUSED', 'This action ID belongs to another change.');
    const [[quote]] = await connection.execute('SELECT state FROM order_quote_versions WHERE id=?', [task.quote_id]);
    if (!quote || quote.state !== task.event_kind) throw new HttpError(409, 'CORRECTION_NOT_CURRENT', 'This correction does not match the recorded quote change.');
    await connection.execute(`UPDATE order_quote_correction_tasks SET state='MANUAL_HANDOFF_RECORDED',
      completion_operation_id=?,completion_actor_id=?,completion_actor_email=?,completion_method=?,
      completion_note=?,resolved_at=UTC_TIMESTAMP() WHERE id=?`,
      [operationId, actor.id, actor.email, method, note, correctionId]);
    await connection.execute(`INSERT INTO order_quote_actions
      (order_id,quote_id,operation_id,action,reason,actor_id,actor_email)
      VALUES (?,?,?,'CORRECTION_HANDOFF_RECORDED',?,?,?)`,
      [orderId, task.quote_id, operationId, `${correctionId}:${method}:${note}`, actor.id, actor.email]);
    await connection.commit();
    return { correctionTaskId: correctionId, status: 'MANUAL_HANDOFF_RECORDED', verifiedReceipt: false };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function createOrderStatusCapability(connection, orderId, statusSecret) {
  if (statusSecret == null) return;
  if (typeof statusSecret !== 'string' || !statusSecretPattern.test(statusSecret)) throw bad('Private status key is invalid.');
  await connection.execute('INSERT INTO order_status_capabilities (order_id,token_hash) VALUES (?,?)',
    [orderId, secretHash(statusSecret.toLowerCase())]);
}
export async function privateStatusPath(db, orderId, reference, statusSecret) {
  if (typeof statusSecret !== 'string' || !statusSecretPattern.test(statusSecret)) return null;
  const [[capability]] = await db.execute('SELECT token_hash FROM order_status_capabilities WHERE order_id=? AND revoked_at IS NULL', [orderId]);
  if (!capability || !timingSafeEqual(Buffer.from(capability.token_hash, 'hex'), Buffer.from(secretHash(statusSecret.toLowerCase()), 'hex'))) return null;
  return `/order-status?reference=${encodeURIComponent(reference)}`;
}
export async function assertOrderReplayCapability(db, orderId, statusSecret) {
  const [[capability]] = await db.execute('SELECT token_hash FROM order_status_capabilities WHERE order_id=? AND revoked_at IS NULL', [orderId]);
  if (!capability) return; // Historical request before private status capability rollout.
  if (typeof statusSecret !== 'string' || !statusSecretPattern.test(statusSecret) ||
      !timingSafeEqual(Buffer.from(capability.token_hash, 'hex'), Buffer.from(secretHash(statusSecret.toLowerCase()), 'hex'))) {
    throw new HttpError(409, 'REQUEST_ID_REUSED', 'This request could not be recovered. Contact Casa Hijama if you need help.');
  }
}
function currentQuotePublic(row, previousRow = null) {
  if (!row) return null;
  const snapshot = parse(row.snapshot_json);
  return { status: row.effective_state || row.state, version: Number(row.version),
    items: snapshot.items.map(item => ({ productName: item.productName, quantity: item.quantity,
      unitPriceCents: item.unitPriceCents, lineTotalCents: item.lineTotalCents })),
    itemSubtotalCents: snapshot.itemSubtotalCents, deliveryCents: snapshot.deliveryCents,
    taxCents: snapshot.taxCents, totalCents: snapshot.totalCents,
    expiresAt: quoteUtcDateTime(row.expires_at), terms: snapshot.terms,
    quoteNote: snapshot.quoteNote,
    fulfillmentMethod: snapshot.fulfillmentMethod,
    deliveryArea: snapshot.deliveryArea, deliveryAddress: snapshot.deliveryAddress,
    taxDisplay: snapshot.taxDisplay,
    changesFromPrevious: previousRow ? quoteChanges(parse(previousRow.snapshot_json), snapshot,
      previousRow.version, quoteUtcDateTime(previousRow.expires_at), quoteUtcDateTime(row.expires_at)) : null };
}
export async function privateOrderStatus(db, reference, input) {
  const [[order]] = await db.execute('SELECT id,reference,status FROM orders WHERE reference=?', [reference]);
  if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'This private order link is unavailable.');
  const quotes = await quoteRows(db, order.id);
  const quote = quotes[0];
  let scope = input?.buyerSession?.scope || null;
  const statusSecret = input?.statusSecret;
  if (!scope && typeof statusSecret === 'string' && statusSecretPattern.test(statusSecret)) {
    const [[capability]] = await db.execute('SELECT token_hash FROM order_status_capabilities WHERE order_id=? AND revoked_at IS NULL', [order.id]);
    if (capability && timingSafeEqual(Buffer.from(capability.token_hash, 'hex'), Buffer.from(secretHash(statusSecret.toLowerCase()), 'hex'))) scope = 'status';
  }
  const decisionSecret = input?.decisionSecret;
  if (!scope && quote && typeof decisionSecret === 'string' && decisionSecretPattern.test(decisionSecret) &&
      ['OFFERED','ACCEPTED','DECLINED'].includes(quote.effective_state) &&
      timingSafeEqual(Buffer.from(quote.decision_token_hash, 'hex'), Buffer.from(secretHash(decisionSecret.toLowerCase()), 'hex'))) scope = 'current-quote';
  if (!scope) throw new HttpError(403, 'ORDER_ACCESS_DENIED', 'This private order link is invalid or expired. Ask Casa Hijama for help.');
  const [[savedFulfilment]] = order.status === 'FULFILLED'
    ? await db.execute('SELECT method,source,UNIX_TIMESTAMP(recorded_at) AS recorded_epoch FROM order_fulfillment_records WHERE order_id=?', [order.id])
    : [[]];
  const [[latestCorrection]] = savedFulfilment
    ? await db.execute('SELECT UNIX_TIMESTAMP(recorded_at) AS recorded_epoch FROM order_fulfillment_corrections WHERE order_id=? ORDER BY id DESC LIMIT 1', [order.id])
    : [[]];
  const fulfilment = savedFulfilment ? { method: savedFulfilment.method, source: savedFulfilment.source,
    recordedAt: new Date(Number(savedFulfilment.recorded_epoch) * 1000).toISOString(),
    correctedAt: latestCorrection ? new Date(Number(latestCorrection.recorded_epoch) * 1000).toISOString() : null } : null;
  return { reference: order.reference, orderStatus: order.status, scope,
    nextStep: order.status === 'FULFILLED' && fulfilment?.source === 'LEGACY_REVIEW'
      ? 'Casa Hijama reviewed an older completion record after the order was marked fulfilled. Ask the team for the original handover date or any correction.'
      : order.status === 'FULFILLED' && fulfilment
      ? fulfilment.method === 'collection' ? 'Your order was recorded as collected. Contact Casa Hijama if these handover details do not match your experience.'
        : 'Your order was recorded as delivered. Contact Casa Hijama if these delivery details do not match your experience.'
      : order.status === 'FULFILLED' ? 'This order is marked fulfilled. Ask Casa Hijama to confirm the handover details.'
      : quote?.effective_state === 'ACCEPTED' ? 'Casa Hijama will confirm stock and contact you about the next step. No payment is confirmed.'
      : quote?.effective_state === 'OFFERED' ? 'Review the exact quote and choose whether to accept or decline before it expires.'
      : quote?.effective_state === 'EXPIRED' ? 'This quote expired. Casa Hijama can prepare a new quote for your review.'
      : 'Casa Hijama will review this request and contact you.',
    quote: currentQuotePublic(quote, quotes[1]), fulfilment, localTestOnly: Boolean(quote),
    canDecide: quoteLocalTestMode() && scope === 'current-quote' && quote?.effective_state === 'OFFERED' };
}

const buyerSessionDenied = () => new HttpError(403, 'ORDER_ACCESS_DENIED', 'This private order session is invalid or expired. Open the latest private link again.');
export async function createBuyerSession(db, reference, input) {
  const status = await privateOrderStatus(db, reference, input);
  const [[order]] = await db.execute('SELECT id FROM orders WHERE reference=?', [reference]);
  const [[quote]] = await db.execute('SELECT id FROM order_quote_versions WHERE order_id=? ORDER BY version DESC LIMIT 1', [order.id]);
  const [[capability]] = await db.execute('SELECT token_hash FROM order_status_capabilities WHERE order_id=? AND revoked_at IS NULL', [order.id]);
  const sessionToken = randomBytes(32).toString('hex');
  const csrfToken = randomBytes(32).toString('hex');
  await db.execute(`INSERT INTO order_buyer_sessions
    (order_id,quote_id,scope,capability_hash,token_hash,csrf_hash,expires_at)
    VALUES (?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))`,
    [order.id, status.scope === 'current-quote' ? quote?.id || null : null,
      status.scope, status.scope === 'status' ? capability?.token_hash || null : null,
      secretHash(sessionToken), digest(csrfToken)]);
  return { sessionToken, csrfToken, scope: status.scope, expiresInSeconds: 900 };
}
export async function loadBuyerSession(db, reference, sessionToken, csrfToken = null, requireDecision = false) {
  if (typeof sessionToken !== 'string' || !statusSecretPattern.test(sessionToken)) throw buyerSessionDenied();
  const [[row]] = await db.execute(`SELECT s.*,o.reference,c.token_hash AS capability_token_hash,c.revoked_at AS capability_revoked_at,
    q.state AS quote_state,q.expires_at<=UTC_TIMESTAMP() AS quote_expired,
    (SELECT id FROM order_quote_versions WHERE order_id=o.id ORDER BY version DESC LIMIT 1) AS current_quote_id
    FROM order_buyer_sessions s JOIN orders o ON o.id=s.order_id
    LEFT JOIN order_status_capabilities c ON c.order_id=o.id
    LEFT JOIN order_quote_versions q ON q.id=s.quote_id
    WHERE s.token_hash=? AND o.reference=? AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP()`,
    [secretHash(sessionToken), reference]);
  if (!row || (row.scope === 'status' && (!row.capability_token_hash || row.capability_revoked_at !== null ||
      row.capability_hash !== row.capability_token_hash)) ||
      (row.scope === 'current-quote' && (Number(row.quote_id) !== Number(row.current_quote_id) || row.quote_state === 'WITHDRAWN' ||
        (row.quote_state === 'OFFERED' && Boolean(row.quote_expired))))) throw buyerSessionDenied();
  if (requireDecision) {
    if (row.scope !== 'current-quote' || row.quote_state !== 'OFFERED') throw buyerSessionDenied();
    if (typeof csrfToken !== 'string' || !statusSecretPattern.test(csrfToken) ||
        !timingSafeEqual(Buffer.from(row.csrf_hash, 'hex'), Buffer.from(digest(csrfToken), 'hex')))
      throw new HttpError(403, 'CSRF_REQUIRED', 'Refresh the private link and try again.');
  }
  return { scope: row.scope, quoteId: row.quote_id };
}

export async function decideOrderQuote(db, reference, input) {
  if (!quoteLocalTestMode()) throw new HttpError(403, 'QUOTE_DECISION_GATED', 'Quote decisions are not available yet. Contact Casa Hijama.');
  const operationId = safeOperation(input?.operationId);
  const decision = input?.decision;
  if (!['ACCEPT','DECLINE'].includes(decision)) throw bad('Choose accept or decline.');
  const secret = input?.decisionSecret;
  if (!input?.sessionQuoteId && (typeof secret !== 'string' || !decisionSecretPattern.test(secret))) throw new HttpError(403, 'ORDER_ACCESS_DENIED', 'This private quote link is invalid.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[order]] = await connection.execute('SELECT id,reference,status FROM orders WHERE reference=? FOR UPDATE', [reference]);
    if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'This private order link is unavailable.');
    const [[quote]] = await connection.execute('SELECT * FROM order_quote_versions WHERE order_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE', [order.id]);
    if (!quote || (input?.sessionQuoteId ? Number(input.sessionQuoteId) !== Number(quote.id) :
      !timingSafeEqual(Buffer.from(quote.decision_token_hash, 'hex'), Buffer.from(secretHash(secret.toLowerCase()), 'hex'))))
      throw new HttpError(403, 'ORDER_ACCESS_DENIED', 'This private quote link is invalid or no longer current.');
    const [[previousQuote]] = Number(quote.version) > 1
      ? await connection.execute('SELECT * FROM order_quote_versions WHERE order_id=? AND version=?',
        [order.id, Number(quote.version) - 1]) : [[null]];
    const [[prior]] = await connection.execute('SELECT operation_id,decision FROM order_quote_decisions WHERE quote_id=?', [quote.id]);
    if (prior) {
      if (prior.operation_id !== operationId || prior.decision !== decision) throw new HttpError(409, 'QUOTE_ALREADY_DECIDED', 'This quote already has a decision. Refresh its status.');
      await connection.commit();
      return { reference, quote: currentQuotePublic(quote, previousQuote), replayed: true, localTestOnly: true };
    }
    if (quote.state !== 'OFFERED') throw new HttpError(409, 'QUOTE_NOT_CURRENT', 'This quote is no longer open. Ask Casa Hijama for an update.');
    const [[clock]] = await connection.execute('SELECT expires_at > UTC_TIMESTAMP() AS valid FROM order_quote_versions WHERE id=?', [quote.id]);
    if (!clock.valid) {
      await expireLatestQuote(connection, order.id);
      await connection.commit();
      const expired = new HttpError(409, 'QUOTE_EXPIRED', 'This quote has expired. Ask Casa Hijama for an update.');
      expired.committed = true;
      throw expired;
    }
    await connection.execute('UPDATE order_quote_versions SET state=?,decided_at=UTC_TIMESTAMP() WHERE id=?',
      [decision === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED', quote.id]);
    await connection.execute(`UPDATE order_quote_delivery_tasks
      SET state='BUYER_ACTION_OBSERVED',key_id=NULL,encrypted_decision_secret=NULL,
        secret_expires_at=NULL,resolved_at=UTC_TIMESTAMP()
      WHERE quote_id=? AND state IN ('MANUAL_ACTION_REQUIRED','EMAIL_QUEUED')`, [quote.id]);
    await connection.execute('INSERT INTO order_quote_decisions (quote_id,operation_id,decision) VALUES (?,?,?)',
      [quote.id, operationId, decision]);
    await connection.execute(`INSERT INTO order_quote_actions (order_id,quote_id,operation_id,action)
      VALUES (?,?,?,?)`, [order.id, quote.id, operationId, decision === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED']);
    await connection.commit();
    return { reference, quote: { ...currentQuotePublic(quote, previousQuote), status: decision === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED' }, localTestOnly: true,
      nextStep: decision === 'ACCEPT' ? 'Casa Hijama will confirm stock and contact you. No payment is confirmed.'
        : 'Casa Hijama will contact you if you want a changed quote.' };
  } catch (error) { if (!error.committed) await connection.rollback(); throw error; }
  finally { connection.release(); }
}
