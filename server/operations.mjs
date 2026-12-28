import { once } from 'node:events';

const AUDIT_TABLE = `CREATE TABLE IF NOT EXISTS admin_audit_events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  actor_user_id INT NOT NULL,
  actor_email VARCHAR(180) NOT NULL,
  action VARCHAR(80) NOT NULL,
  subject_type VARCHAR(60) NOT NULL,
  subject_id VARCHAR(80) NULL,
  details_json TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (id, created_at),
  INDEX idx_audit_actor (actor_user_id, id)
) ENGINE=InnoDB`;

const safeDetailKeys = new Set(['changedFields', 'fromStatus', 'toStatus', 'active', 'reason', 'bookingDate', 'startMinute', 'payment', 'fulfilment', 'stockChange', 'businessProfileBefore', 'businessProfileAfter', 'kind', 'subjectId', 'revision']);
const exportTables = [
  ['product_categories', 'SELECT * FROM product_categories ORDER BY sort_order,slug'],
  ['products', 'SELECT * FROM products'],
  ['shopping_intents', 'SELECT * FROM shopping_intents ORDER BY sort_order,id'],
  ['product_guidance_revisions', 'SELECT * FROM product_guidance_revisions ORDER BY product_id'],
  ['product_intent_matches', 'SELECT * FROM product_intent_matches ORDER BY product_id,sort_order,intent_id'],
  ['product_images', 'SELECT * FROM product_images ORDER BY product_id,sort_order'],
  ['site_media', 'SELECT * FROM site_media'],
  ['services', 'SELECT * FROM services'],
  ['therapists', 'SELECT * FROM therapists'],
  ['therapist_calendars', 'SELECT * FROM therapist_calendars ORDER BY therapist_id'],
  ['therapist_date_overrides', 'SELECT * FROM therapist_date_overrides ORDER BY therapist_id,work_date'],
  ['public_fact_revision', 'SELECT * FROM public_fact_revision'],
  ['service_fact_proposals', 'SELECT * FROM service_fact_proposals'],
  ['service_offers', 'SELECT * FROM service_offers'],
  ['therapist_service_eligibility', 'SELECT * FROM therapist_service_eligibility ORDER BY therapist_id,service_id'],
  ['published_fact_text', 'SELECT * FROM published_fact_text ORDER BY slot_key'],
  ['published_policy', 'SELECT * FROM published_policy'],
  ['booking_impact_actions', 'SELECT * FROM booking_impact_actions'],
  ['orders', 'SELECT * FROM orders'],
  ['order_items', 'SELECT * FROM order_items'],
  ['order_fulfillment_records', 'SELECT * FROM order_fulfillment_records ORDER BY order_id'],
  ['order_fulfillment_corrections', 'SELECT * FROM order_fulfillment_corrections ORDER BY id'],
  ['order_notice_outbox', 'SELECT * FROM order_notice_outbox ORDER BY id'],
  ['order_notice_reissues', 'SELECT * FROM order_notice_reissues ORDER BY id'],
  ['order_quote_policy_versions', 'SELECT * FROM order_quote_policy_versions'],
  ['order_status_capabilities', 'SELECT * FROM order_status_capabilities ORDER BY order_id'],
  ['order_quote_drafts', 'SELECT * FROM order_quote_drafts ORDER BY order_id'],
  ['order_quote_versions', 'SELECT * FROM order_quote_versions'],
  ['order_quote_decisions', 'SELECT * FROM order_quote_decisions'],
  ['order_quote_actions', 'SELECT * FROM order_quote_actions'],
  ['order_quote_access_reissues', 'SELECT * FROM order_quote_access_reissues'],
  ['order_quote_delivery_handoffs', 'SELECT * FROM order_quote_delivery_handoffs'],
  ['order_quote_correction_tasks', 'SELECT * FROM order_quote_correction_tasks'],
  ['order_quote_correction_target_reviews', 'SELECT * FROM order_quote_correction_target_reviews'],
  ['order_quote_delivery_tasks', `SELECT id,order_id,quote_id,version,delivery_generation,state,destination_kind,recipient_email,
    attempts,gateway_message_id,last_error_code,operator_deadline_at,receipt_verified_at,
    manual_handoff_actor_id,manual_handoff_actor_email,manual_handoff_method,manual_handoff_note,
    created_at,updated_at,resolved_at FROM order_quote_delivery_tasks`],
  ['payment_attempts', 'SELECT * FROM payment_attempts'],
  ['payment_events', 'SELECT * FROM payment_events'],
  ['bookings', 'SELECT * FROM bookings'],
  ['booking_request_fences', 'SELECT * FROM booking_request_fences ORDER BY request_id'],
  ['booking_slots', 'SELECT * FROM booking_slots ORDER BY therapist_id,booking_date,slot_index'],
  ['enquiries', 'SELECT * FROM enquiries'],
  ['body_checkins', 'SELECT * FROM body_checkins'],
  ['site_settings', 'SELECT * FROM site_settings ORDER BY setting_key'],
  ['site_content_versions', 'SELECT * FROM site_content_versions'],
  ['site_content_drafts', 'SELECT * FROM site_content_drafts'],
  ['notification_outbox', 'SELECT * FROM notification_outbox'],
  ['notification_reissues', 'SELECT * FROM notification_reissues'],
  ['notification_test_sends', 'SELECT * FROM notification_test_sends'],
  ['notification_worker_state', 'SELECT * FROM notification_worker_state'],
  ['admin_users', 'SELECT id,email,display_name,role,active,must_change_password,created_at FROM admin_users'],
  ['admin_audit_events', 'SELECT * FROM admin_audit_events'],
];

export async function ensureOperationsSchema(connection) {
  await connection.query(AUDIT_TABLE);
}

export async function recordAdminAudit(connection, { actor, action, subjectType, subjectId = null, details = {} }) {
  if (!Number.isSafeInteger(Number(actor?.id)) || Number(actor.id) < 1) throw new Error('Audit actor is required');
  if (!/^[A-Z][A-Z0-9_]{2,79}$/.test(action) || !/^[A-Z][A-Z0-9_]{2,59}$/.test(subjectType)) throw new Error('Invalid audit event');
  const allowed = Object.fromEntries(Object.entries(details).filter(([key]) => safeDetailKeys.has(key)));
  const encoded = JSON.stringify(allowed);
  if (encoded.length > 2000) throw new Error('Audit details are too large');
  await connection.execute(`INSERT INTO admin_audit_events
    (actor_user_id,actor_email,action,subject_type,subject_id,details_json)
    VALUES (?,?,?,?,?,?)`, [Number(actor.id), String(actor.email).slice(0, 180), action, subjectType,
    subjectId == null ? null : String(subjectId).slice(0, 80), encoded]);
}

export async function listAdminAudit(db, { beforeId = null, limit = 100 } = {}) {
  const count = Math.min(100, Math.max(1, Number(limit) || 100));
  const cursor = beforeId == null ? null : Number(beforeId);
  if (cursor != null && (!Number.isSafeInteger(cursor) || cursor < 1)) throw new Error('Invalid audit cursor');
  const [rows] = await db.execute(`SELECT id,actor_user_id,actor_email,action,subject_type,subject_id,details_json,created_at
    FROM admin_audit_events ${cursor == null ? '' : 'WHERE id < ?'} ORDER BY id DESC LIMIT ?`,
  cursor == null ? [count + 1] : [cursor, count + 1]);
  const page = rows.slice(0, count);
  return { events: page.map(row => ({ id: row.id, actorId: row.actor_user_id, actorEmail: row.actor_email,
    action: row.action, subjectType: row.subject_type, subjectId: row.subject_id,
    details: JSON.parse(row.details_json), createdAt: row.created_at })),
  nextBeforeId: rows.length > count ? page.at(-1).id : null };
}

// This is a data portability export, not a restore-ready database backup.
// The caller must enforce Super Admin access, CSRF and explicit sensitive-data confirmation.
export async function sendBusinessExport(db, response) {
  const connection = await db.getConnection();
  let started = false;
  try {
    // An inspection-only copy of an older backup has no gallery table; leave it out, as that version's own export did.
    const [gallery] = await connection.query("SHOW TABLES LIKE 'product_images'");
    const tables = exportTables.filter(([name]) => name !== 'product_images' || gallery.length);
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.query('START TRANSACTION READ ONLY');
    started = true;
    const stamp = new Date().toISOString();
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="casa-business-data-${stamp.slice(0, 10)}.json"`,
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    });
    const write = async chunk => { if (!response.write(chunk)) await once(response, 'drain'); };
    await write(JSON.stringify({ format: 'casa-business-export-v1', exportedAt: stamp,
      caution: 'Sensitive customer data. Not a restore-ready database backup. Admin password hashes and sessions are excluded.' }).slice(0, -1));
    await write(',"tables":{');
    for (let index = 0; index < tables.length; index += 1) {
      const [name, query] = tables[index];
      if (index) await write(',');
      await write(`${JSON.stringify(name)}:[`);
      let offset = 0;
      let first = true;
      while (true) {
        const ordered = query.includes(' ORDER BY ') ? query : `${query} ORDER BY id`;
        const [rows] = await connection.query(`${ordered} LIMIT 500 OFFSET ?`, [offset]);
        for (const row of rows) {
          if (!first) await write(',');
          await write(JSON.stringify(row));
          first = false;
        }
        if (rows.length < 500) break;
        offset += rows.length;
      }
      await write(']');
    }
    await connection.query('COMMIT');
    response.end('}}');
  } catch (error) {
    if (started) await connection.query('ROLLBACK').catch(() => {});
    if (response.headersSent) response.destroy(error);
    throw error;
  } finally {
    connection.release();
  }
}
