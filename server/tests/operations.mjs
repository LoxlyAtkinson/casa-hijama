import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { statements } from '../migrations/001-init.mjs';
import { ensureContentCmsSchema } from '../content-cms.mjs';
import { ensureOperationsSchema, listAdminAudit, recordAdminAudit, sendBusinessExport } from '../operations.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const name = `casa_ops_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
let db;
try {
  await root.query(`CREATE DATABASE \`${name}\``);
  db = mysql.createPool({ host, port, database: name, user: 'root', password, dateStrings: true });
  const connection = await db.getConnection();
  try {
    for (const sql of statements) await connection.query(sql);
    await ensureOperationsSchema(connection);
    await connection.execute(`INSERT INTO admin_users (email,password_hash,display_name,role)
      VALUES ('owner@example.test','do-not-export-this-hash','Owner','SUPER_ADMIN')`);
    await connection.execute(`INSERT INTO site_settings (setting_key,setting_value) VALUES ('home_hero_title','"Casa"')`);
    await ensureContentCmsSchema(connection);
    const extra = Array.from({ length: 505 }, (_, index) => [`export_probe_${String(index).padStart(3, '0')}`, '"ok"']);
    await connection.query(`INSERT INTO site_settings (setting_key,setting_value) VALUES ${extra.map(() => '(?,?)').join(',')}`, extra.flat());
    await recordAdminAudit(connection, { actor: { id: 1, email: 'owner@example.test' },
      action: 'SETTINGS_UPDATED', subjectType: 'SITE_SETTINGS', details: { changedFields: ['home_hero_title'], password: 'never-log-me' } });
    await recordAdminAudit(connection, { actor: { id: 1, email: 'owner@example.test' },
      action: 'PRODUCT_UPDATED', subjectType: 'PRODUCT', subjectId: 4, details: { changedFields: ['stock_quantity'] } });
  } finally { connection.release(); }
  const audit = await listAdminAudit(db);
  assert.equal(audit.events.length, 2);
  assert.deepEqual(audit.events[1].details, { changedFields: ['home_hero_title'] });
  const firstPage = await listAdminAudit(db, { limit: 1 });
  assert.equal(firstPage.events.length, 1);
  assert.equal(firstPage.nextBeforeId, firstPage.events[0].id);
  const secondPage = await listAdminAudit(db, { beforeId: firstPage.nextBeforeId, limit: 1 });
  assert.equal(secondPage.events.length, 1);
  assert.equal(secondPage.nextBeforeId, null);
  const response = {
    chunks: [], headersSent: false,
    writeHead(status, headers) { this.status = status; this.headers = headers; this.headersSent = true; },
    write(chunk) { this.chunks.push(chunk); return true; },
    end(chunk) { this.chunks.push(chunk); this.ended = true; },
    destroy(error) { throw error; },
  };
  await sendBusinessExport(db, response);
  assert.equal(response.status, 200);
  assert.equal(response.headers['Cache-Control'], 'no-store, max-age=0');
  assert.equal(response.ended, true);
  const exported = JSON.parse(response.chunks.join(''));
  assert.equal(exported.tables.site_settings.length, 506, 'export must include records after the first page');
  assert.equal(exported.tables.site_settings.at(-1).setting_key, 'home_hero_title');
  assert.equal(exported.tables.site_content_versions.length, 1);
  assert.equal(exported.tables.site_content_drafts.length, 1);
  assert.equal(exported.tables.admin_audit_events.length, 2);
  assert.equal(exported.tables.admin_users[0].email, 'owner@example.test');
  assert(!Object.hasOwn(exported.tables.admin_users[0], 'password_hash'));
  assert(!Object.hasOwn(exported.tables, 'admin_sessions'));
  assert(!JSON.stringify(exported).includes('do-not-export-this-hash'));
  assert(!JSON.stringify(exported).includes('never-log-me'));
  console.log('Operations: append-only audit, safe details, cursor and sensitive data export checks passed.');
} finally {
  if (db) await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await root.end();
}
