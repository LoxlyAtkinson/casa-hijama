import { bad, HttpError } from './api-utils.mjs';

export async function ensureOrderFulfilmentSchema(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS order_fulfillment_records (
    order_id BIGINT NOT NULL PRIMARY KEY,
    method ENUM('collection','delivery') NOT NULL,
    recipient_name VARCHAR(120) NOT NULL,
    evidence_reference VARCHAR(120) NOT NULL,
    source ENUM('AT_COMPLETION','LEGACY_REVIEW') NOT NULL DEFAULT 'AT_COMPLETION',
    recorded_by_admin_id INT NOT NULL,
    recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (recorded_by_admin_id) REFERENCES admin_users(id)
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS order_fulfillment_corrections (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT NOT NULL,
    recipient_name VARCHAR(120) NOT NULL,
    evidence_reference VARCHAR(120) NOT NULL,
    reason VARCHAR(500) NOT NULL,
    recorded_by_admin_id INT NOT NULL,
    recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES order_fulfillment_records(order_id) ON DELETE CASCADE,
    FOREIGN KEY (recorded_by_admin_id) REFERENCES admin_users(id),
    INDEX idx_fulfillment_correction_order (order_id,id)
  ) ENGINE=InnoDB`);
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', ['014-order-fulfilment-proof']);
}

export function validateFulfilmentEvidence(value, orderMethod) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('Record completion details before marking this order fulfilled.');
  const method = String(value.method || '').trim();
  if (!['collection', 'delivery'].includes(method) || method !== orderMethod) throw bad('The completion method must match the customer’s collection or delivery choice.');
  const recipientName = typeof value.recipientName === 'string' ? value.recipientName.trim().replace(/\s+/g, ' ') : '';
  const reference = typeof value.reference === 'string' ? value.reference.trim().replace(/\s+/g, ' ') : '';
  if (recipientName.length < 2 || recipientName.length > 120 || /[<>\r\n]/.test(recipientName)) throw bad(method === 'collection' ? 'Enter the name of the person who collected the order.' : 'Enter the name of the person who received the delivery.');
  if (reference.length < 4 || reference.length > 120 || /[<>\r\n]/.test(reference)) throw bad(method === 'collection' ? 'Enter a handover or receipt reference of 4–120 characters.' : 'Enter a proof-of-delivery reference of 4–120 characters. A dispatch reference alone is not completion.');
  if (value.confirmedComplete !== true) throw bad(method === 'collection' ? 'Confirm the products were handed over before marking this order fulfilled.' : 'Confirm the products were delivered to the recipient before marking this order fulfilled.');
  return { method, recipientName, reference };
}

export async function insertFulfilmentProof(connection, orderId, adminId, evidence, orderMethod) {
  const proof = validateFulfilmentEvidence(evidence, orderMethod);
  try {
    await connection.execute(`INSERT INTO order_fulfillment_records
      (order_id,method,recipient_name,evidence_reference,source,recorded_by_admin_id)
      VALUES (?,?,?,?,?,?)`, [orderId, proof.method, proof.recipientName, proof.reference, 'AT_COMPLETION', adminId]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'ALREADY_FULFILLED', 'This order already has completion evidence. Refresh Orders before making any change.');
    throw error;
  }
  return proof;
}

export async function recordLegacyFulfilmentProof(connection, orderId, adminId, evidence, orderMethod) {
  const proof = validateFulfilmentEvidence(evidence, orderMethod);
  try {
    await connection.execute(`INSERT INTO order_fulfillment_records
      (order_id,method,recipient_name,evidence_reference,source,recorded_by_admin_id)
      VALUES (?,?,?,?,?,?)`, [orderId, proof.method, proof.recipientName, proof.reference, 'LEGACY_REVIEW', adminId]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'ALREADY_REVIEWED', 'This order already has completion evidence. Refresh Orders before correcting it.');
    throw error;
  }
  return proof;
}

export async function correctFulfilmentProof(connection, orderId, adminId, input, orderMethod) {
  const proof = validateFulfilmentEvidence(input, orderMethod);
  const reason = typeof input?.reason === 'string' ? input.reason.trim().replace(/\s+/g, ' ') : '';
  if (reason.length < 12 || reason.length > 500 || /[<>\r\n]/.test(reason)) throw bad('Explain the correction in 12–500 characters.');
  const [[existing]] = await connection.execute('SELECT order_id FROM order_fulfillment_records WHERE order_id=? FOR UPDATE', [orderId]);
  if (!existing) throw new HttpError(409, 'PROOF_MISSING', 'This order has no completion proof to correct. Review the legacy order first.');
  await connection.execute(`INSERT INTO order_fulfillment_corrections
    (order_id,recipient_name,evidence_reference,reason,recorded_by_admin_id) VALUES (?,?,?,?,?)`,
  [orderId, proof.recipientName, proof.reference, reason, adminId]);
  return { ...proof, reason };
}
