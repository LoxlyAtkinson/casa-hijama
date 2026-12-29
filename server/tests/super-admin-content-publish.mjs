import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { statements } from '../migrations/001-init.mjs';
import { ensureProductCategoriesSchema } from '../product-categories.mjs';
import { ensureMediaSchema } from '../media-cms.mjs';
import { ensureOperationsSchema } from '../operations.mjs';
import { ensureServiceFactsSchema } from '../service-facts.mjs';
import { contentStatus, ensureContentCmsSchema, observeContentPreview, publicContentDefaults, publishContentDraft, safePublicContent, saveContentDraft } from '../content-cms.mjs';

const host = process.env.TEST_DB_HOST;
const port = Number(process.env.TEST_DB_PORT);
const password = process.env.TEST_DB_PASSWORD;
if (!password || host !== '127.0.0.1') throw new Error('Requires isolated loopback MySQL test runtime.');
const name = `casa_self_publish_${randomUUID().replaceAll('-', '').slice(0, 10)}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${name}\``);
const db = mysql.createPool({ host, port, database: name, user: 'root', password, dateStrings: true });
try {
  for (const sql of statements) await db.query(sql);
  for (const [key, value] of Object.entries(publicContentDefaults)) {
    await db.execute('INSERT INTO site_settings (setting_key,setting_value) VALUES (?,?)', [key, JSON.stringify(value)]);
  }
  await db.execute("INSERT INTO admin_users (id,email,password_hash,display_name,role) VALUES (1,'staff@example.test','test','Staff','STAFF'),(2,'owner@example.test','test','Owner','SUPER_ADMIN')");
  const connection = await db.getConnection();
  try {
    await ensureProductCategoriesSchema(connection);
    await ensureMediaSchema(connection);
    await ensureContentCmsSchema(connection);
    await ensureOperationsSchema(connection);
    await ensureServiceFactsSchema(connection);
  } finally { connection.release(); }

  const owner = { id: 2, email: 'owner@example.test', role: 'SUPER_ADMIN' };
  const staff = { id: 1, email: 'staff@example.test', role: 'STAFF' };
  const before = await contentStatus(db);
  const title = 'Synthetic welcoming headline';
  const saved = await saveContentDraft(db, { revision: before.draft.revision, content: {
    home_hero_title: title, home_hero_body: 'Synthetic neutral welcome to the studio.'
  } }, owner.id);
  assert.notEqual((await safePublicContent(db)).home_hero_title, title, 'Draft must not appear on the public site');
  await observeContentPreview(db);
  const input = { revision: saved.revision, fieldReviews: Object.fromEntries(['home_hero_title','home_hero_body'].map(key => [key, {
    claimType: 'EDITORIAL', sourceNote: 'Synthetic owner attestation', claimFreeAttested: true,
  }])) };
  await assert.rejects(publishContentDraft(db, input, staff), error => error.status === 403);
  const published = await publishContentDraft(db, input, owner);
  assert.ok(published.versionId > before.published.versionId);
  assert.equal((await safePublicContent(db)).home_hero_title, title);
  const [[audit]] = await db.execute("SELECT COUNT(*) AS count FROM admin_audit_events WHERE action='CONTENT_PUBLISHED'");
  assert.equal(audit.count, 1);
  console.log('Super Admin content self-publish: draft hidden, Staff denied, preview reviewed, public update and audit passed.');
} finally {
  await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await root.end();
}
