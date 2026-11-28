import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { statements } from '../migrations/001-init.mjs';
import { readyDb } from '../db.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_receipt_migration_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
let pool;
try {
  await root.query(`CREATE DATABASE \`${database}\``);
  const legacy = await mysql.createConnection({ host, port, database, user: 'root', password });
  try {
    for (const sql of statements) await legacy.query(sql);
    for (const column of ['receipt_code_hash', 'receipt_expires_at', 'receipt_verified_at', 'receipt_attempts']) {
      await legacy.query(`ALTER TABLE notification_test_sends DROP COLUMN ${column}`);
    }
  } finally { await legacy.end(); }
  Object.assign(process.env, { DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password });
  pool = await readyDb();
  const [columns] = await pool.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notification_test_sends'`);
  const found = new Set(columns.map(row => row.COLUMN_NAME));
  for (const column of ['receipt_code_hash', 'receipt_expires_at', 'receipt_verified_at', 'receipt_attempts']) {
    assert(found.has(column), `Existing Casa database migrated ${column}`);
  }
  const [[migration]] = await pool.execute("SELECT version FROM schema_migrations WHERE version='007-inbox-receipts'");
  assert(migration);
  console.log('Casa inbox receipt migration: existing test-send table upgraded in isolated local MySQL');
} finally {
  if (pool) await pool.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
