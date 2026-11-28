import { randomBytes } from 'node:crypto';
import { passwordHash } from './api-utils.mjs';
import { validateMediaUpload } from './media-cms.mjs';

// The export is portable business data, not a complete database or filesystem backup.
const tables = [
  'products', 'services', 'therapists', 'orders', 'order_items', 'bookings',
  'booking_slots', 'enquiries', 'body_checkins', 'site_settings',
  'site_content_versions', 'site_content_drafts', 'notification_outbox',
  'notification_reissues', 'notification_test_sends', 'notification_worker_state',
  'admin_users', 'admin_audit_events', 'site_media',
];
const insertOrder = [
  'site_media', 'products', 'services', 'therapists', 'orders', 'order_items', 'bookings',
  'booking_slots', 'enquiries', 'body_checkins', 'site_settings',
  'site_content_versions', 'site_content_drafts', 'admin_users',
  'notification_outbox', 'notification_reissues', 'notification_test_sends',
  'notification_worker_state', 'admin_audit_events',
];
const deleteOrder = [
  'notification_reissues', 'notification_test_sends', 'notification_worker_state',
  'notification_outbox', 'booking_slots', 'bookings', 'order_items', 'orders',
  'enquiries', 'body_checkins', 'site_content_drafts', 'site_content_versions',
  'site_settings', 'admin_sessions', 'admin_audit_events', 'admin_users',
  'site_media', 'products', 'services', 'therapists',
];

export function validateBusinessExport(document) {
  if (!document || document.format !== 'casa-business-export-v1' || !Number.isFinite(Date.parse(document.exportedAt))) {
    throw new Error('Expected a dated Casa business export v1.');
  }
  const supplied = document.tables;
  if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) throw new Error('Export tables are missing.');
  const names = Object.keys(supplied);
  // Exports made before the media library remain recoverable with an empty library.
  if (tables.some(name => name !== 'site_media' && !Object.hasOwn(supplied, name)) || names.some(name => !tables.includes(name))) {
    throw new Error('Export table set does not match the Casa business export v1 schema.');
  }
  for (const name of tables) {
    const rows = supplied[name] ?? (name === 'site_media' ? [] : null);
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error(`Invalid rows in ${name}.`);
    }
  }
  if (supplied.admin_users.some(row => Object.hasOwn(row, 'password_hash'))) throw new Error('Export unexpectedly contains password hashes.');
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

function safeTestSend(row) {
  return { ...row,
    status: row.status === 'CLAIMED' ? 'UNKNOWN' : row.status,
    last_error_code: row.status === 'CLAIMED' ? 'RESTORED_NEEDS_REVIEW' : row.last_error_code,
    receipt_code_hash: null, receipt_expires_at: null, receipt_verified_at: null, receipt_attempts: 0 };
}

function safeSetting(row) {
  if (row.setting_key !== 'booking_enabled') return row;
  // A recovered database must not reopen live slots on an old schedule.
  return { ...row, setting_value: JSON.stringify(false) };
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
        if (name === 'notification_test_sends') row = safeTestSend(row);
        if (name === 'site_settings') row = safeSetting(row);
        const columns = Object.keys(row);
        const sql = `INSERT INTO \`${name}\` (${columns.map(key => `\`${key}\``).join(',')}) VALUES (${columns.map(() => '?').join(',')})`;
        await connection.execute(sql, columns.map(key => row[key]));
      }
    }
    if (!existingAdmin) {
      await connection.execute(`INSERT INTO admin_users (email,password_hash,display_name,role,active,must_change_password)
        VALUES (?,?,'Recovery Super Admin','SUPER_ADMIN',1,1)`, [email, recoveryHash]);
    }
    await connection.commit();
    return { counts, recoveryEmail: email, recoveredAdmin: existingAdmin,
      disabledOtherAdmins: document.tables.admin_users.length - Number(existingAdmin),
      mailJobsHeld: document.tables.notification_outbox.filter(row => ['PENDING', 'CLAIMED', 'FAILED'].includes(row.status)).length };
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}
