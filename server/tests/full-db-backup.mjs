import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import mysql from 'mysql2/promise';
import { statements } from '../migrations/001-init.mjs';
import { ensureContentCmsSchema } from '../content-cms.mjs';
import { ensureMediaSchema } from '../media-cms.mjs';
import { ensureOperationsSchema, recordAdminAudit } from '../operations.mjs';
import { ensurePaymentSchema } from '../payment-schema.mjs';
import { passwordHash } from '../api-utils.mjs';
import { createFullBackup, restoreFullBackup, verifyFullBackup } from '../../scripts/full-mysql-backup.mjs';
import { assertNotRestoredCopy } from '../recovery-guard.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const sourceName = `casa_backup_source_${suffix}`;
const targetName = `casa_restore_full_${suffix}`;
const restoreUser = `casa_restore_u_${suffix}`;
const restorePassword = randomBytes(24).toString('base64url');
const folder = await mkdtemp(join(tmpdir(), 'casa-full-backup-'));
const backupFile = join(folder, 'fixture.casa.sql.gz.enc');
const passphrase = randomBytes(32).toString('hex');
const root = await mysql.createConnection({ host, port, user: 'root', password });
let source;
let target;

async function tableCounts(pool, database) {
  const [tables] = await pool.execute('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME', [database]);
  const counts = {};
  for (const { name } of tables) {
    assert.match(name, /^[A-Za-z0-9_]+$/);
    const [[row]] = await pool.query(`SELECT COUNT(*) AS n FROM \`${name}\``);
    counts[name] = Number(row.n);
  }
  return counts;
}

try {
  await root.query(`CREATE DATABASE \`${sourceName}\``);
  await root.query(`CREATE DATABASE \`${targetName}\``);
  await root.query(`CREATE USER '${restoreUser}'@'%' IDENTIFIED BY ${root.escape(restorePassword)}`);
  await root.query(`GRANT ALL PRIVILEGES ON \`${targetName}\`.* TO '${restoreUser}'@'%'`);
  source = mysql.createPool({ host, port, database: sourceName, user: 'root', password, dateStrings: true });
  target = mysql.createPool({ host, port, database: targetName, user: restoreUser, password: restorePassword, dateStrings: true });
  const connection = await source.getConnection();
  try {
    for (const sql of statements) await connection.query(sql);
    await ensureMediaSchema(connection);
    await ensureOperationsSchema(connection);
    await ensurePaymentSchema(connection);
    await ensureContentCmsSchema(connection);
    await connection.execute('INSERT INTO admin_users (email,password_hash,display_name,role) VALUES (?,?,?,?)',
      ['backup-owner@example.test', passwordHash('BackupTestPassword123!'), 'Backup Owner', 'SUPER_ADMIN']);
    await connection.execute("INSERT INTO site_settings (setting_key,setting_value) VALUES ('booking_enabled','true')");
    await connection.execute("INSERT INTO admin_sessions (token_hash,admin_id,csrf_token,expires_at) VALUES (?,1,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY))",
      ['b'.repeat(64), 'c'.repeat(64)]);
    await connection.execute(`INSERT INTO notification_test_sends
      (request_id,admin_id,recipient_email,status,receipt_code_hash,receipt_expires_at,receipt_verified_at)
      VALUES (?,1,'backup-owner@example.test','ACCEPTED',?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR),UTC_TIMESTAMP())`,
    [randomUUID(), 'd'.repeat(64)]);
    await connection.execute(`INSERT INTO products (name,category,description,price_cents,price_label,image,stock_quantity)
      VALUES ('Backup Balm','skincare','Synthetic fixture',12000,'R120','/assets/product-1.jpg',4)`);
    await connection.execute(`INSERT INTO orders (reference,status,customer_name,customer_phone,fulfillment_method,known_subtotal_cents)
      VALUES ('CHO-BACKUP-1','AWAITING_PAYMENT','Synthetic Guest','0712345678','collection',12000)`);
    await connection.execute(`INSERT INTO order_items (order_id,product_id,product_name,quantity,unit_price_cents,price_label)
      VALUES (1,1,'Backup Balm',1,12000,'R120')`);
    await connection.execute(`INSERT INTO payment_attempts
      (order_id,request_key,provider_mode,provider_merchant_id,checkout_id,amount_cents,snapshot_json,snapshot_sha256,state,redirect_url,expires_at)
      VALUES (1,?,'test','backup-merchant','ch_backup_fixture',12000,'{}',?,'READY','https://c.yoco.com/ch_backup_fixture',DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))`,
    [randomUUID(), 'e'.repeat(64)]);
    await connection.execute(`INSERT INTO site_media (name,alt_text,mime_type,width,height,bytes,sha256,data_base64)
      VALUES ('Fixture','Synthetic','image/webp',1,1,1,?,?)`, ['a'.repeat(64), 'AA==']);
    await connection.execute("INSERT INTO services (name,duration_minutes,buffer_minutes) VALUES ('Backup Treatment',45,60)");
    await connection.execute("INSERT INTO therapists (name) VALUES ('Backup Therapist')");
    await connection.execute(`INSERT INTO bookings
      (customer_name,customer_phone,service_id,service_name,therapist_id,therapist_name,booking_date,start_minute,end_minute)
      VALUES ('Synthetic Guest','0712345678',1,'Backup Treatment',1,'Backup Therapist','2026-12-15',540,585)`);
    await connection.execute(`INSERT INTO notification_outbox
      (booking_id,logical_key,event_type,recipient_role,recipient_email,schedule_version,snapshot_json,due_at,next_attempt_at)
      VALUES (1,'backup-pending','REQUEST','STAFF','backup-owner@example.test',1,'{}',UTC_TIMESTAMP(),UTC_TIMESTAMP())`);
    await recordAdminAudit(connection, { actor: { id: 1, email: 'backup-owner@example.test' }, action: 'BACKUP_TEST', subjectType: 'PRODUCT', subjectId: 1,
      details: { reason: 'Synthetic full-backup fixture' } });
  } finally { connection.release(); }
  const before = await tableCounts(source, sourceName);
  assert(before.products === 1 && before.orders === 1 && before.site_media === 1 && before.admin_audit_events === 1);
  const config = { host, port, database: sourceName, user: 'root', password, passphrase };
  const backup = await createFullBackup(config, backupFile);
  assert(backup.bytes > 200 && /^[a-f0-9]{64}$/.test(backup.sha256));
  await verifyFullBackup(backupFile, passphrase);
  await assert.rejects(verifyFullBackup(backupFile, `${passphrase}wrong`));
  const tampered = join(folder, 'tampered.casa.sql.gz.enc');
  await copyFile(backupFile, tampered);
  const handle = await open(tampered, 'r+');
  try {
    const byte = Buffer.alloc(1);
    await handle.read(byte, 0, 1, 64);
    byte[0] ^= 0x01;
    await handle.write(byte, 0, 1, 64);
  } finally { await handle.close(); }
  await assert.rejects(verifyFullBackup(tampered, passphrase));
  const targetConfig = { ...config, database: targetName, user: restoreUser, password: restorePassword };
  await assert.rejects(restoreFullBackup({ ...targetConfig, passphrase: `${passphrase}wrong` }, backupFile, targetName));
  assert.deepEqual(await tableCounts(target, targetName), {}, 'Wrong passphrase must leave the target empty');
  await assert.rejects(restoreFullBackup({ ...targetConfig, host: 'db.example.test' }, backupFile, targetName));
  await assert.rejects(restoreFullBackup(targetConfig, backupFile, 'wrong-confirmation'));
  await assert.rejects(restoreFullBackup({ ...targetConfig, user: 'root', password }, backupFile, targetName), /target-only database user/i);
  const restored = await restoreFullBackup(targetConfig, backupFile, targetName);
  assert.deepEqual(restored.tableCountsBeforeQuarantine, before, 'Every source table count must match before quarantine');
  assert.deepEqual(await tableCounts(target, targetName), { ...before, admin_sessions: 0, site_settings: before.site_settings + 1 }, 'Quarantine may only remove sessions and add the inspection marker');
  const [[sourceOrder]] = await source.query('SELECT reference,customer_name,known_subtotal_cents FROM orders WHERE id=1');
  const [[targetOrder]] = await target.query('SELECT reference,customer_name,known_subtotal_cents FROM orders WHERE id=1');
  assert.deepEqual(targetOrder, sourceOrder);
  const [[quarantinedOrder]] = await target.query('SELECT status FROM orders WHERE id=1');
  assert.equal(quarantinedOrder.status, 'PAYMENT_REVIEW');
  const [[attempt]] = await target.query('SELECT state,last_error_code,redirect_url FROM payment_attempts WHERE order_id=1');
  assert.deepEqual([attempt.state, attempt.last_error_code, attempt.redirect_url], ['EXCEPTION', 'RESTORED_COPY_QUARANTINE', null]);
  const [[sourceUser]] = await source.query('SELECT email,password_hash,role FROM admin_users WHERE id=1');
  const [[targetUser]] = await target.query('SELECT email,password_hash,role FROM admin_users WHERE id=1');
  assert.deepEqual(targetUser, sourceUser);
  const [[quarantinedUser]] = await target.query('SELECT active,must_change_password FROM admin_users WHERE id=1');
  assert.deepEqual([quarantinedUser.active, quarantinedUser.must_change_password], [0, 1]);
  const [[bookingSetting]] = await target.query("SELECT setting_value FROM site_settings WHERE setting_key='booking_enabled'");
  assert.equal(bookingSetting.setting_value, 'false');
  await assert.rejects(assertNotRestoredCopy(target), /inspection-only/i);
  const [[recoveryMarker]] = await target.query("SELECT setting_value FROM site_settings WHERE setting_key='recovery_inspection_only'");
  assert.equal(recoveryMarker.setting_value, 'true');
  assert.throws(() => execFileSync(process.execPath, [resolve('server.mjs')], {
    cwd: resolve('.'), encoding: 'utf8', timeout: 15_000, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DB_HOST: host, DB_PORT: String(port), DB_NAME: targetName,
      DB_USER: restoreUser, DB_PASSWORD: restorePassword, PORT: '0' },
  }), error => error.status !== 0 && /inspection-only/i.test(String(error.stderr)),
  'A normal app process must refuse a restored database before opening a listener or workers');
  const [[heldNotice]] = await target.query("SELECT status,last_error_code FROM notification_outbox WHERE logical_key='backup-pending'");
  assert.deepEqual([heldNotice.status, heldNotice.last_error_code], ['UNKNOWN', 'RESTORED_NEEDS_REVIEW']);
  const [[receipt]] = await target.query('SELECT receipt_code_hash,receipt_verified_at FROM notification_test_sends WHERE id=1');
  assert.deepEqual([receipt.receipt_code_hash, receipt.receipt_verified_at], [null, null]);
  const [[sourceMedia]] = await source.query('SELECT sha256,data_base64 FROM site_media WHERE id=1');
  const [[targetMedia]] = await target.query('SELECT sha256,data_base64 FROM site_media WHERE id=1');
  assert.deepEqual(targetMedia, sourceMedia);
  await assert.rejects(restoreFullBackup(targetConfig, backupFile, targetName), /not empty/i);
  console.log(`Full MySQL backup rehearsal: ${Object.keys(before).length} tables restored, encrypted/tampered/wrong-key/remote/root/repeat guards and post-restore quarantine passed.`);
} finally {
  if (source) await source.end();
  if (target) await target.end();
  try { await root.query(`DROP DATABASE IF EXISTS \`${sourceName}\``); await root.query(`DROP DATABASE IF EXISTS \`${targetName}\``);
    await root.query(`DROP USER IF EXISTS '${restoreUser}'@'%'`); }
  finally { await root.end(); }
  const safeRoot = resolve(tmpdir()) + sep;
  if (!resolve(folder).startsWith(safeRoot) || !basename(folder).startsWith('casa-full-backup-')) throw new Error('Refusing to remove an unexpected backup test folder.');
  await rm(folder, { recursive: true, force: true });
}
