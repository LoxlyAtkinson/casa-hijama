import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { version, statements } from './migrations/001-init.mjs';
import { ensureProductCategoriesSchema } from './product-categories.mjs';
import { ensureContentCmsSchema } from './content-cms.mjs';
import { ensureOperationsSchema } from './operations.mjs';
import { ensureMediaSchema } from './media-cms.mjs';
import { ensurePaymentSchema } from './payment-schema.mjs';
import { defaultBusinessProfile } from './business-profile.mjs';
import { assertNotRestoredCopy } from './recovery-guard.mjs';
import { ensureServiceFactsSchema } from './service-facts.mjs';
import { ensureTherapistCalendarSchema } from './therapist-calendar.mjs';
import { ensureOrderQuoteSchema } from './order-quotes.mjs';
import { ensureOrderFulfilmentSchema } from './order-fulfilment.mjs';
import { ensureOrderNoticeSchema } from './order-notices.mjs';
import { ensureBookingCapacitySchema } from './booking-capacity.mjs';
import { ensureAdminLoginLimitSchema } from './admin-login-limit.mjs';
import { ensureProductGuidanceSchema } from './product-guidance.mjs';
import { bodyAreas } from '../shared/body-areas.mjs';

const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const required = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
let pool;
let initialization;

export function databaseConfigured() {
  return required.every(key => Boolean(process.env[key]));
}

export function getPool() {
  if (!databaseConfigured()) return null;
  if (!pool) pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 20,
    dateStrings: true,
    charset: 'utf8mb4',
    multipleStatements: false,
  });
  return pool;
}

export async function readyDb() {
  const db = getPool();
  if (!db) return null;
  if (!initialization) initialization = initialize(db).catch(error => {
    initialization = undefined;
    throw error;
  });
  await initialization;
  return db;
}

async function initialize(db) {
  const connection = await db.getConnection();
  try {
    if (await assertNotRestoredCopy(connection)) return;
    const [[lock]] = await connection.query('SELECT GET_LOCK(?, 15) AS acquired', ['casa_cms_schema']);
    if (lock.acquired !== 1) throw new Error('Could not acquire Casa CMS schema lock');
    for (const sql of statements) await connection.query(sql);
    const [existing] = await connection.query('SELECT version FROM schema_migrations WHERE version = ?', [version]);
    if (!existing.length) await connection.query('INSERT INTO schema_migrations (version) VALUES (?)', [version]);
    await seed(connection);
    await ensureProductCategoriesSchema(connection);
    await migrateDefaultBuffer(connection);
    await migrateAdminRoles(connection);
    await migrateForcedPasswordChange(connection);
    await migrateBookingNotifications(connection);
    await migrateEnquiryNotifications(connection);
    await migrateInboxReceipts(connection);
    await ensureAdminLoginLimitSchema(connection);
    await migrateOrderStockIndex(connection);
    await ensureBodyCheckinAreasSchema(connection);
    await ensureBodyCheckinRegionsSchema(connection);
    await ensureBodyCheckinBookingSchema(connection);
    await ensureBookingRequestFenceSchema(connection);
    await ensureOrderRequestBindingSchema(connection);
    await ensureEnquiryRequestBindingSchema(connection);
    await bootstrapAdmin(connection);
    await ensureMediaSchema(connection);
    await reconcileProductImages(connection);
    await ensureContentCmsSchema(connection);
    await ensureOperationsSchema(connection);
    await ensurePaymentSchema(connection);
    await ensureServiceFactsSchema(connection);
    await ensureTherapistCalendarSchema(connection);
    await ensureOrderQuoteSchema(connection);
    await ensureOrderFulfilmentSchema(connection);
    await ensureOrderNoticeSchema(connection);
    await ensureBookingCapacitySchema(connection);
    await ensureProductGuidanceSchema(connection);
  } finally {
    try { await connection.query('SELECT RELEASE_LOCK(?)', ['casa_cms_schema']); } catch { /* Connection may have failed. */ }
    connection.release();
  }
}

// Each start gives every product a main gallery row that matches products.image and photo_alt,
// including products edited by older code that does not know the gallery.
export async function reconcileProductImages(connection) {
  await connection.beginTransaction();
  try {
    const [products] = await connection.query('SELECT id,name,image,photo_alt FROM products ORDER BY id FOR UPDATE');
    const [mains] = await connection.query('SELECT product_id,media_path,alt_text FROM product_images WHERE is_main=1');
    const saved = new Map(mains.map(row => [row.product_id, row]));
    for (const product of products) {
      const alt = String(product.photo_alt || product.name).slice(0, 160);
      const main = saved.get(product.id);
      if (main?.media_path === product.image && main.alt_text === alt) continue;
      await connection.execute('DELETE FROM product_images WHERE product_id=? AND (is_main=1 OR media_path=?)', [product.id, product.image]);
      await connection.execute('INSERT INTO product_images (product_id,media_path,alt_text,sort_order,is_main) VALUES (?,?,?,0,1)', [product.id, product.image, alt]);
    }
    const [[missing]] = await connection.query(`SELECT COUNT(*) AS n FROM product_images i
      LEFT JOIN site_media m ON m.id=CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(i.media_path,'/',4),'/',-1) AS UNSIGNED)
      WHERE i.media_path LIKE '/api/media/%' AND m.id IS NULL`);
    if (Number(missing.n)) console.warn(`Product gallery: ${missing.n} photo(s) are missing from the media library and are not shown.`);
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
}

// Nullable columns intentionally leave pre-binding requests unbound. Those rows
// can be found by staff, but public request-ID replay must fail closed.
export async function ensureOrderRequestBindingSchema(connection) {
  const migration = '012-order-request-binding';
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
      AND COLUMN_NAME IN ('request_intent_version','request_intent_fingerprint')`);
  const present = new Set(columns.map(row => row.COLUMN_NAME));
  if (!present.has('request_intent_version')) {
    await connection.query('ALTER TABLE orders ADD COLUMN request_intent_version SMALLINT UNSIGNED NULL');
  }
  if (!present.has('request_intent_fingerprint')) {
    await connection.query('ALTER TABLE orders ADD COLUMN request_intent_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL');
  }
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [migration]);
}

// Historical enquiries have no verified intent binding. Keep those request IDs
// private: a replay against an unbound row must fail closed rather than return PII.
export async function ensureEnquiryRequestBindingSchema(connection) {
  const migration = '013-enquiry-request-binding';
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'enquiries'
      AND COLUMN_NAME IN ('request_intent_version','request_intent_fingerprint')`);
  const present = new Set(columns.map(row => row.COLUMN_NAME));
  if (!present.has('request_intent_version')) {
    await connection.query('ALTER TABLE enquiries ADD COLUMN request_intent_version SMALLINT UNSIGNED NULL');
  }
  if (!present.has('request_intent_fingerprint')) {
    await connection.query('ALTER TABLE enquiries ADD COLUMN request_intent_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL');
  }
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function seed(connection) {
  const products = JSON.parse(await readFile(resolve(base, 'products.json'), 'utf8'));
  for (const product of products) {
    const image = `/assets/product-${product.id}.${[24, 25].includes(product.id) ? 'png' : 'jpg'}`;
    await connection.execute(`INSERT INTO products
      (id, name, category, description, price_cents, price_label, image, active, featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON DUPLICATE KEY UPDATE id = id`, [product.id, product.name, product.cat, product.desc, product.price == null ? null : Math.round(product.price * 100), product.priceLabel, image, product.featured ? 1 : 0]);
  }
  for (const [id, name, duration] of [[1, 'Wet Cupping / Hijama', 75], [2, 'Dry Cupping', 60], [3, 'Massage', 60], [4, 'Hijama + Massage', 90]]) {
    await connection.execute('INSERT INTO services (id, name, duration_minutes, buffer_minutes, sort_order) VALUES (?, ?, ?, 60, ?) ON DUPLICATE KEY UPDATE id = id', [id, name, duration, id]);
  }
  for (const [id, name] of [[1, 'Female therapist'], [2, 'Male therapist']]) {
    await connection.execute('INSERT INTO therapists (id, name, sort_order) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id = id', [id, name, id]);
  }
  const defaults = {
    whatsapp_phone: '27838738292',
    business_profile: defaultBusinessProfile,
    contact_email: 'casahijama.cpt@gmail.com',
    booking_enabled: false,
    opening_hours: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] },
    closed_dates: [],
    home_hero_title: 'Feel at home.',
    home_hero_body: 'Thoughtful cupping and massage therapy. A space to pause, reconnect, and begin again.',
    shop_intro: 'Explore the collection, then ask our team about availability via WhatsApp.',
    team_title: 'The people | you talk to.',
    team_body: 'From your first question to the time you visit, a real conversation helps you feel at ease. Casa Hijama will help you choose a treatment and confirm the details with you.',
    team_caption_1: 'A first question',
    team_caption_2: 'Finding your fit',
    team_caption_3: 'A private welcome',
    team_caption_4: 'Your treatment',
    team_caption_5: 'A thoughtful follow-up',
  };
  for (const [key, value] of Object.entries(defaults)) {
    await connection.execute('INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_key = setting_key', [key, JSON.stringify(value)]);
  }
}

async function migrateDefaultBuffer(connection) {
  const migration = '002-buffer-default-60';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  // Old installs seeded four services at 15 minutes. Only an untouched catalog with
  // no bookings is distinguishable from a deliberate 15-minute studio preference.
  const [rows] = await connection.query('SELECT id, name, duration_minutes, buffer_minutes, active FROM services ORDER BY id');
  const pristine = [
    [1, 'Wet Cupping / Hijama', 75],
    [2, 'Dry Cupping', 60],
    [3, 'Massage', 60],
    [4, 'Hijama + Massage', 90],
  ];
  const oldSeed = rows.length === pristine.length && rows.every((row, index) => {
    const [id, name, duration] = pristine[index];
    return row.id === id && row.name === name && row.duration_minutes === duration && row.buffer_minutes === 15 && Number(row.active) === 1;
  });
  if (oldSeed) {
    const [[count]] = await connection.query('SELECT COUNT(*) AS n FROM bookings');
    if (Number(count.n) === 0) await connection.query('UPDATE services SET buffer_minutes = 60 WHERE id IN (1,2,3,4)');
  }
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function bootstrapAdmin(connection) {
  const email = process.env.CMS_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const hash = process.env.CMS_BOOTSTRAP_PASSWORD_HASH?.trim();
  if (!email || !hash || !/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash)) return;
  const [rows] = await connection.execute('SELECT id FROM admin_users LIMIT 1');
  if (rows.length) return;
  await connection.execute("INSERT INTO admin_users (email, password_hash, display_name, role) VALUES (?, ?, ?, 'SUPER_ADMIN')", [email, hash, 'Casa Hijama Admin']);
}

async function migrateAdminRoles(connection) {
  const migration = '003-admin-roles';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'role'`);
  if (!columns.length) await connection.query("ALTER TABLE admin_users ADD COLUMN role ENUM('STAFF','SUPER_ADMIN') NOT NULL DEFAULT 'STAFF'");
  const [[superCount]] = await connection.query("SELECT COUNT(*) AS n FROM admin_users WHERE role = 'SUPER_ADMIN'");
  if (Number(superCount.n) === 0) {
    const [oldest] = await connection.query('SELECT id FROM admin_users ORDER BY id LIMIT 1');
    if (oldest.length) await connection.execute("UPDATE admin_users SET role = 'SUPER_ADMIN' WHERE id = ?", [oldest[0].id]);
  }
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function migrateForcedPasswordChange(connection) {
  const migration = '004-first-login-password';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'must_change_password'`);
  if (!columns.length) await connection.query('ALTER TABLE admin_users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0');
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function migrateBookingNotifications(connection) {
  const migration = '005-booking-notifications';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'notification_version'`);
  if (!columns.length) await connection.query('ALTER TABLE bookings ADD COLUMN notification_version INT NOT NULL DEFAULT 1');
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function migrateEnquiryNotifications(connection) {
  const migration = '006-enquiry-notifications';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  await connection.query('ALTER TABLE notification_outbox MODIFY booking_id BIGINT NULL');
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notification_outbox' AND COLUMN_NAME = 'enquiry_id'`);
  if (!columns.length) await connection.query('ALTER TABLE notification_outbox ADD COLUMN enquiry_id BIGINT NULL');
  await connection.query("ALTER TABLE notification_outbox MODIFY event_type ENUM('REQUEST','CONFIRM','REMINDER','ENQUIRY') NOT NULL");
  const [foreignKeys] = await connection.execute(`SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notification_outbox' AND COLUMN_NAME = 'enquiry_id'
      AND REFERENCED_TABLE_NAME = 'enquiries'`);
  if (!foreignKeys.length) await connection.query('ALTER TABLE notification_outbox ADD CONSTRAINT fk_notification_enquiry FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE');
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function migrateInboxReceipts(connection) {
  const migration = '007-inbox-receipts';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notification_test_sends'`);
  const present = new Set(columns.map(row => row.COLUMN_NAME));
  const missing = [
    ['receipt_code_hash', 'CHAR(64) NULL'],
    ['receipt_expires_at', 'DATETIME NULL'],
    ['receipt_verified_at', 'DATETIME NULL'],
    ['receipt_attempts', 'TINYINT NOT NULL DEFAULT 0'],
  ];
  for (const [name, definition] of missing) {
    if (!present.has(name)) await connection.query(`ALTER TABLE notification_test_sends ADD COLUMN ${name} ${definition}`);
  }
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function migrateOrderStockIndex(connection) {
  const migration = '008-order-stock-index';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  const [indexes] = await connection.execute(`SELECT INDEX_NAME FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_items' AND INDEX_NAME = 'idx_order_items_product_order'`);
  if (!indexes.length) await connection.query('CREATE INDEX idx_order_items_product_order ON order_items (product_id, order_id)');
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

async function ensureBodyCheckinAreasSchema(connection) {
  const migration = '016-body-checkin-areas';
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'body_checkins' AND COLUMN_NAME = 'selected_regions_json'`);
  if (!columns.length) await connection.query('ALTER TABLE body_checkins ADD COLUMN selected_regions_json JSON NULL AFTER region');
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [migration]);
}

// Widen the legacy three-area enum without changing or reclassifying existing check-ins.
// Recheck the column on every start: DDL can succeed before the migration receipt is written.
export async function ensureBodyCheckinRegionsSchema(connection) {
  const migration = '019-body-checkin-regions';
  const [[column]] = await connection.execute(`SELECT COLUMN_TYPE AS columnType FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'body_checkins' AND COLUMN_NAME = 'region'`);
  if (!column) throw new Error('Missing body check-in region column');
  const allowed = `enum(${bodyAreas.map(area => `'${area.id}'`).join(',')})`;
  if (column.columnType.toLowerCase() !== allowed) {
    await connection.query(`ALTER TABLE body_checkins MODIFY COLUMN region ${allowed} NOT NULL`);
  }
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [migration]);
}

export async function ensureBodyCheckinBookingSchema(connection) {
  const migration = '017-body-checkin-booking-link';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [migration]);
  if (applied.length) return;
  const [columns] = await connection.execute(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND COLUMN_NAME = 'body_checkin_id'`);
  if (!columns.length) await connection.query('ALTER TABLE bookings ADD COLUMN body_checkin_id BIGINT NULL AFTER request_id');
  const [indexes] = await connection.execute(`SELECT INDEX_NAME FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND INDEX_NAME = 'uq_bookings_body_checkin'`);
  if (!indexes.length) await connection.query('CREATE UNIQUE INDEX uq_bookings_body_checkin ON bookings (body_checkin_id)');
  const [keys] = await connection.execute(`SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings' AND CONSTRAINT_NAME = 'fk_bookings_body_checkin'`);
  if (!keys.length) await connection.query('ALTER TABLE bookings ADD CONSTRAINT fk_bookings_body_checkin FOREIGN KEY (body_checkin_id) REFERENCES body_checkins(id)');
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

export async function ensureBookingRequestFenceSchema(connection) {
  const migration = '018-booking-request-fences';
  const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version=?', [migration]);
  if (applied.length) return;
  await connection.query(`CREATE TABLE IF NOT EXISTS booking_request_fences (
    request_id CHAR(36) NOT NULL PRIMARY KEY,
    closed_by_admin_id BIGINT NOT NULL,
    closed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [migration]);
}

export async function settings(db) {
  const [rows] = await db.query('SELECT setting_key, setting_value FROM site_settings');
  return Object.fromEntries(rows.map(row => {
    try { return [row.setting_key, JSON.parse(row.setting_value)]; }
    catch { return [row.setting_key, row.setting_value]; }
  }));
}
