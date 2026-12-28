import { randomBytes } from 'node:crypto';
import { passwordHash } from './api-utils.mjs';
import { validateMediaUpload } from './media-cms.mjs';

// The export is portable business data, not a complete database or filesystem backup.
const tables = [
  'product_categories', 'products', 'shopping_intents', 'product_guidance_revisions', 'product_intent_matches', 'product_images', 'services', 'therapists', 'therapist_calendars', 'therapist_date_overrides',
  'orders', 'order_items', 'order_fulfillment_records', 'order_fulfillment_corrections', 'order_quote_policy_versions', 'order_status_capabilities', 'order_quote_drafts',
  'order_quote_versions', 'order_quote_decisions', 'order_quote_actions', 'order_quote_access_reissues', 'order_quote_delivery_tasks', 'order_quote_delivery_handoffs', 'order_quote_correction_tasks', 'order_quote_correction_target_reviews',
  'payment_attempts', 'payment_events', 'bookings', 'booking_request_fences',
  'public_fact_revision', 'service_fact_proposals', 'service_offers', 'therapist_service_eligibility', 'published_fact_text', 'published_policy', 'booking_impact_actions',
  'booking_slots', 'enquiries', 'body_checkins', 'site_settings',
  'site_content_versions', 'site_content_drafts', 'notification_outbox',
  'notification_reissues', 'notification_test_sends', 'notification_worker_state', 'order_notice_outbox', 'order_notice_reissues',
  'admin_users', 'admin_audit_events', 'site_media',
];
const insertOrder = [
  'site_media', 'product_categories', 'products', 'shopping_intents', 'product_guidance_revisions', 'product_intent_matches', 'product_images', 'services', 'therapists', 'therapist_calendars', 'therapist_date_overrides',
  'orders', 'order_items', 'order_quote_policy_versions', 'order_status_capabilities', 'order_quote_drafts',
  'order_quote_versions', 'order_quote_decisions', 'order_quote_actions', 'order_quote_access_reissues', 'order_quote_delivery_tasks', 'order_quote_delivery_handoffs', 'order_quote_correction_tasks', 'order_quote_correction_target_reviews',
  'payment_attempts', 'payment_events', 'body_checkins', 'bookings', 'booking_request_fences',
  'booking_slots', 'enquiries', 'site_settings',
  'site_content_versions', 'site_content_drafts', 'admin_users', 'order_fulfillment_records', 'order_fulfillment_corrections',
  'public_fact_revision', 'service_fact_proposals', 'service_offers', 'therapist_service_eligibility', 'published_fact_text', 'published_policy', 'booking_impact_actions',
  'notification_outbox', 'notification_reissues', 'notification_test_sends', 'order_notice_outbox', 'order_notice_reissues',
  'notification_worker_state', 'admin_audit_events',
];
const deleteOrder = [
  'notification_reissues', 'notification_test_sends', 'notification_worker_state', 'order_notice_reissues',
  'order_notice_outbox', 'notification_outbox', 'booking_slots', 'booking_request_fences', 'bookings', 'payment_events', 'payment_attempts',
  'order_buyer_sessions', 'order_quote_correction_target_reviews', 'order_quote_correction_tasks', 'order_quote_delivery_handoffs', 'order_quote_delivery_tasks', 'order_quote_access_reissues', 'order_quote_actions', 'order_quote_decisions', 'order_quote_versions', 'order_quote_drafts',
  'order_fulfillment_corrections', 'order_fulfillment_records', 'order_status_capabilities', 'order_quote_policy_versions', 'order_items', 'orders',
  'enquiries', 'body_checkins', 'site_content_drafts', 'site_content_versions',
  'booking_impact_actions', 'published_policy', 'published_fact_text', 'therapist_service_eligibility', 'service_offers', 'service_fact_proposals', 'public_fact_revision',
  'site_settings', 'admin_sessions', 'admin_audit_events', 'admin_users',
  'site_media', 'product_images', 'product_intent_matches', 'product_guidance_revisions', 'shopping_intents', 'products', 'product_categories', 'services', 'therapist_date_overrides', 'therapist_calendars', 'therapists',
];

export function validateBusinessExport(document) {
  if (!document || document.format !== 'casa-business-export-v1' || !Number.isFinite(Date.parse(document.exportedAt))) {
    throw new Error('Expected a dated Casa business export v1.');
  }
  const supplied = document.tables;
  if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) throw new Error('Export tables are missing.');
  const names = Object.keys(supplied);
  // Older exports predate the media library and hosted test-payment journal.
  const optional = new Set(['booking_request_fences', 'shopping_intents', 'product_guidance_revisions', 'product_intent_matches', 'product_categories', 'product_images', 'site_media', 'payment_attempts', 'payment_events',
    'public_fact_revision', 'service_fact_proposals', 'service_offers', 'therapist_service_eligibility', 'published_fact_text', 'published_policy', 'booking_impact_actions',
    'therapist_calendars', 'therapist_date_overrides',
    'order_fulfillment_records', 'order_fulfillment_corrections', 'order_notice_outbox', 'order_notice_reissues', 'order_quote_policy_versions', 'order_status_capabilities', 'order_quote_drafts',
    'order_quote_versions', 'order_quote_decisions', 'order_quote_actions', 'order_quote_access_reissues', 'order_quote_delivery_tasks', 'order_quote_delivery_handoffs', 'order_quote_correction_tasks', 'order_quote_correction_target_reviews']);
  if (tables.some(name => !optional.has(name) && !Object.hasOwn(supplied, name)) || names.some(name => !tables.includes(name))
    || ['shopping_intents', 'product_guidance_revisions', 'product_intent_matches'].filter(name => Object.hasOwn(supplied, name)).length % 3 !== 0
    || Object.hasOwn(supplied, 'payment_attempts') !== Object.hasOwn(supplied, 'payment_events')
    || (Object.hasOwn(supplied, 'order_fulfillment_corrections') && !Object.hasOwn(supplied, 'order_fulfillment_records'))) {
    throw new Error('Export table set does not match the Casa business export v1 schema.');
  }
  for (const name of tables) {
    const rows = supplied[name] ?? (optional.has(name) ? [] : null);
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error(`Invalid rows in ${name}.`);
    }
  }
  if (supplied.admin_users.some(row => Object.hasOwn(row, 'password_hash'))) throw new Error('Export unexpectedly contains password hashes.');
  if (supplied.product_categories) {
    const slugs = new Set();
    for (const row of supplied.product_categories) {
      if (typeof row.slug !== 'string' || !/^[a-z][a-z0-9-]{1,39}$/.test(row.slug) || slugs.has(row.slug)
        || typeof row.label !== 'string' || !row.label.trim() || row.label.length > 80) throw new Error('Export contains an invalid product category.');
      slugs.add(row.slug);
    }
    if (supplied.products.some(row => !slugs.has(row.category))) throw new Error('Export contains products without a saved category.');
  }
  let mediaBytes = 0;
  for (const row of supplied.site_media ?? []) {
    const validated = validateMediaUpload({ name: row.name, alt: row.alt_text,
      mimeType: row.mime_type, dataBase64: row.data_base64 });
    if (validated.bytes !== Number(row.bytes) || validated.width !== Number(row.width)
      || validated.height !== Number(row.height) || validated.sha256 !== row.sha256) {
      throw new Error('Export contains an altered CMS image.');
    }
    mediaBytes += validated.bytes;
  }
  if ((supplied.site_media ?? []).length > 250 || mediaBytes > 80_000_000) throw new Error('Export media library exceeds Casa limits.');
  return Object.fromEntries(tables.map(name => [name, (supplied[name] ?? []).length]));
}

function recoveryRow(row, recoveryEmail, recoveryHash) {
  const sameEmail = String(row.email).toLowerCase() === recoveryEmail;
  return {
    ...row,
    password_hash: sameEmail ? recoveryHash : passwordHash(randomBytes(32).toString('hex')),
    role: sameEmail ? 'SUPER_ADMIN' : row.role,
    active: sameEmail ? 1 : 0,
    must_change_password: 1,
  };
}

function safeNotification(row) {
  if (!['PENDING', 'CLAIMED', 'FAILED'].includes(row.status)) return row;
  return { ...row, status: 'UNKNOWN', claim_token: null, claim_expires_at: null,
    last_error_code: 'RESTORED_NEEDS_REVIEW' };
}

function safeOrderNotice(row) {
  if (!['HELD','CLAIMED','FAILED'].includes(row.status)) return row;
  return { ...row, status: 'UNKNOWN', claim_token: null, claim_expires_at: null,
    last_error_code: 'RESTORED_NEEDS_REVIEW' };
}

function safeTestSend(row) {
  return { ...row,
    status: row.status === 'CLAIMED' ? 'UNKNOWN' : row.status,
    last_error_code: row.status === 'CLAIMED' ? 'RESTORED_NEEDS_REVIEW' : row.last_error_code,
    receipt_code_hash: null, receipt_expires_at: null, receipt_verified_at: null, receipt_attempts: 0 };
}

function safeSetting(row) {
  if (!['booking_enabled','therapist_calendar_reconciled'].includes(row.setting_key)) return row;
  // A recovered database must not reopen live slots on an old schedule.
  return { ...row, setting_value: JSON.stringify(false) };
}

function safePaymentAttempt(row) {
  const active = ['CREATING', 'READY', 'EXPIRY_REVIEW'].includes(row.state);
  return { ...row, redirect_url: null,
    ...(active ? { state: 'EXCEPTION', last_error_code: 'RESTORED_COPY_QUARANTINE' } : {}) };
}

function safeOrderCapability(row) {
  return { ...row, token_hash: randomBytes(32).toString('hex'), revoked_at: '2000-01-01 00:00:00' };
}

function safeOrderQuoteVersion(row) {
  return { ...row, decision_token_hash: randomBytes(32).toString('hex') };
}
function safeQuoteDeliveryTask(row) {
  const historical = ['ACCEPTED_BY_GATEWAY','VERIFIED_RECEIPT','BUYER_ACTION_OBSERVED','MANUAL_HANDOFF_RECORDED'].includes(row.state);
  return { ...row, state: historical ? row.state : 'RESTORED_REVIEW',
    resolved_at: historical ? row.resolved_at : null, key_id: null,
    encrypted_decision_secret: null, secret_expires_at: null,
    claim_token: null, claim_expires_at: null, operator_deadline_at: null };
}
function safeAccessReissue(row) {
  return { ...row, handoff_state: row.handoff_state === 'HANDOFF_RECORDED' ? row.handoff_state : 'RESTORED_REVIEW' };
}
function safeQuoteCorrectionTask(row) {
  return { ...row, state: row.state === 'MANUAL_HANDOFF_RECORDED' ? row.state : 'RESTORED_REVIEW',
    resolved_at: row.state === 'MANUAL_HANDOFF_RECORDED' ? row.resolved_at : null };
}

// The caller must first enforce the local, blank-database guard. This function
// replaces all business tables in one transaction and never enables email jobs.
export async function restoreBusinessData(connection, document, { recoveryEmail, recoveryPassword }) {
  const counts = validateBusinessExport(document);
  const email = String(recoveryEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('A recovery Super Admin email is required.');
  if (typeof recoveryPassword !== 'string' || recoveryPassword.length < 16) throw new Error('A new recovery password of at least 16 characters is required.');
  const recoveryHash = passwordHash(recoveryPassword);
  const existingAdmin = document.tables.admin_users.some(row => String(row.email).toLowerCase() === email);
  const activePaymentOrderIds = new Set((document.tables.payment_attempts ?? [])
    .filter(row => ['CREATING', 'READY', 'EXPIRY_REVIEW'].includes(row.state)).map(row => Number(row.order_id)));
  const allowedColumns = {};
  for (const name of tables) {
    const [columns] = await connection.query(`SHOW COLUMNS FROM \`${name}\``);
    allowedColumns[name] = new Set(columns.map(column => column.Field));
    for (const row of document.tables[name] ?? []) {
      if (!Object.keys(row).length || Object.keys(row).some(key => !allowedColumns[name].has(key))) {
        throw new Error(`Unsupported columns in ${name}.`);
      }
    }
  }
  await connection.beginTransaction();
  try {
    for (const name of deleteOrder) await connection.query(`DELETE FROM \`${name}\``);
    for (const name of insertOrder) {
      for (const original of document.tables[name] ?? []) {
        let row = original;
        if (name === 'admin_users') row = recoveryRow(row, email, recoveryHash);
        if (name === 'notification_outbox') row = safeNotification(row);
        if (name === 'order_notice_outbox') row = safeOrderNotice(row);
        if (name === 'notification_test_sends') row = safeTestSend(row);
        if (name === 'site_settings') row = safeSetting(row);
        if (name === 'payment_attempts') row = safePaymentAttempt(row);
        if (name === 'order_status_capabilities') row = safeOrderCapability(row);
        if (name === 'order_quote_versions') row = safeOrderQuoteVersion(row);
        if (name === 'order_quote_delivery_tasks') row = safeQuoteDeliveryTask(row);
        if (name === 'order_quote_access_reissues') row = safeAccessReissue(row);
        if (name === 'order_quote_correction_tasks') row = safeQuoteCorrectionTask(row);
        if (name === 'orders') row = { ...row, quote_manual_link_clearance: 0 };
        if (name === 'orders' && row.status === 'AWAITING_PAYMENT' && activePaymentOrderIds.has(Number(row.id))) {
          row = { ...row, status: 'PAYMENT_REVIEW' };
        }
        const columns = Object.keys(row);
        const sql = `INSERT INTO \`${name}\` (${columns.map(key => `\`${key}\``).join(',')}) VALUES (${columns.map(() => '?').join(',')})`;
        await connection.execute(sql, columns.map(key => row[key]));
      }
    }
    if (!document.tables.product_categories?.length) {
      const [legacyCategories] = await connection.query('SELECT DISTINCT category FROM products ORDER BY category');
      for (const [index, row] of legacyCategories.entries()) {
        const slug = String(row.category || '');
        if (!/^[a-z][a-z0-9-]{1,39}$/.test(slug)) throw new Error('Old export contains a category that cannot be restored safely.');
        const label = slug.replace(/(^|-)([a-z])/g, (_, space, char) => `${space ? ' ' : ''}${char.toUpperCase()}`);
        await connection.execute('INSERT INTO product_categories (slug,label,sort_order) VALUES (?,?,?)', [slug, label, index * 10]);
      }
    }
    if (!document.tables.public_fact_revision?.length) await connection.execute('INSERT INTO public_fact_revision (id,revision) VALUES (1,1)');
    if (!document.tables.published_policy?.length) await connection.execute("INSERT INTO published_policy (id,confirmation) VALUES (1,'request_until_confirmed')");
    await connection.query(`UPDATE bookings SET submitted_fact_snapshot_json = JSON_OBJECT(
      'legacyUnknown', true, 'serviceId', service_id, 'serviceName', service_name,
      'therapistId', therapist_id, 'therapistName', therapist_name,
      'originalDurationMinutes', NULL, 'originalBufferMinutes', NULL,
      'offerId', NULL, 'policyRevision', NULL, 'heldEndMinute', end_minute
    ) WHERE submitted_fact_snapshot_json IS NULL`);
    if (!existingAdmin) {
      await connection.execute(`INSERT INTO admin_users (email,password_hash,display_name,role,active,must_change_password)
        VALUES (?,?,'Recovery Super Admin','SUPER_ADMIN',1,1)`, [email, recoveryHash]);
    }
    await connection.execute(`INSERT INTO site_settings (setting_key,setting_value) VALUES ('recovery_inspection_only','true')
      ON DUPLICATE KEY UPDATE setting_value='true'`);
    await connection.commit();
    return { counts, recoveryEmail: email, recoveredAdmin: existingAdmin,
      disabledOtherAdmins: document.tables.admin_users.length - Number(existingAdmin),
      mailJobsHeld: document.tables.notification_outbox.filter(row => ['PENDING', 'CLAIMED', 'FAILED'].includes(row.status)).length +
        (document.tables.order_notice_outbox || []).filter(row => ['HELD','CLAIMED','FAILED'].includes(row.status)).length,
      paymentAttemptsHeld: activePaymentOrderIds.size };
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}
