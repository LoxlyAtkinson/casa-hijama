import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { statements } from '../migrations/001-init.mjs';
import { ensureContentCmsSchema } from '../content-cms.mjs';
import { deleteUnusedMedia, ensureMediaSchema, mediaPath } from '../media-cms.mjs';
import { ensureOperationsSchema } from '../operations.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const database = `casa_media_delete_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const db = mysql.createPool({ host, port, database, user: 'root', password, connectionLimit: 3 });
const actor = { id: 1, email: 'media-admin@example.test' };
try {
  for (const sql of statements) await db.query(sql);
  const connection = await db.getConnection();
  try { await ensureMediaSchema(connection); await ensureOperationsSchema(connection); await ensureContentCmsSchema(connection); }
  finally { connection.release(); }
  const sha = 'a'.repeat(64);
  const [created] = await db.execute(`INSERT INTO site_media
    (name,alt_text,mime_type,width,height,bytes,sha256,data_base64) VALUES (?,?,?,?,?,?,?,?)`,
  ['Test image', 'Test image', 'image/webp', 1, 1, 1, sha, 'AA==']);
  const id = Number(created.insertId);
  const path = mediaPath(id, sha);
  const blocked = async () => assert.rejects(deleteUnusedMedia(db, id, actor), error => error.code === 'MEDIA_IN_USE');
  const [[draft]] = await db.query('SELECT draft_json FROM site_content_drafts WHERE id=1');
  await db.execute('UPDATE site_content_drafts SET draft_json=? WHERE id=1', [JSON.stringify({ home_intro_image: path })]);
  await blocked();
  await db.execute('UPDATE site_content_drafts SET draft_json=? WHERE id=1', [draft.draft_json]);

  const [historical] = await db.execute("INSERT INTO site_content_versions (snapshot_json,reason) VALUES (?,'PUBLISH')", [JSON.stringify({ treatment_hero_image: path })]);
  await blocked();
  await db.execute('DELETE FROM site_content_versions WHERE id=?', [historical.insertId]);

  await db.execute('INSERT INTO site_settings (setting_key,setting_value) VALUES (?,?)', ['media_delete_fixture', JSON.stringify(path)]);
  await blocked();
  await db.execute('DELETE FROM site_settings WHERE setting_key=?', ['media_delete_fixture']);

  const [product] = await db.execute(`INSERT INTO products (name,category,description,price_label,image)
    VALUES ('Test product','oils','Test','Ask for price',?)`, [path]);
  await blocked();
  await db.execute('DELETE FROM products WHERE id=?', [product.insertId]);

  const result = await deleteUnusedMedia(db, id, actor);
  assert.deepEqual(result, { id, deleted: true });
  const [[count]] = await db.execute('SELECT COUNT(*) AS count FROM site_media WHERE id=?', [id]);
  assert.equal(Number(count.count), 0);
  const [[audit]] = await db.execute("SELECT action,subject_type,subject_id FROM admin_audit_events WHERE action='MEDIA_DELETED' AND subject_id=?", [String(id)]);
  assert.deepEqual({ action: audit.action, type: audit.subject_type, id: audit.subject_id }, { action: 'MEDIA_DELETED', type: 'SITE_MEDIA', id: String(id) });
  await assert.rejects(deleteUnusedMedia(db, id, actor), error => error.code === 'MEDIA_NOT_FOUND');
  console.log('Media deletion: draft, historical version, setting and product references blocked; unused image removed with audit.');
} finally {
  await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
