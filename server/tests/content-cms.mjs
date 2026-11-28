import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { statements } from '../migrations/001-init.mjs';
import { ensureOperationsSchema } from '../operations.mjs';
import { contentKeys, contentStatus, ensureContentCmsSchema, publishContentDraft, recordImmediateContentSettings, resetContentDraft, rollbackContent, saveContentDraft } from '../content-cms.mjs';
import { extendedContentKeys } from '../../shared/content-fields.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 3307);
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL only.');
const database = `casa_content_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const db = mysql.createPool({ host, port, database, user: 'root', password, connectionLimit: 3, dateStrings: true });

try {
  for (const sql of statements) await db.query(sql);
  const initial = Object.fromEntries(contentKeys.filter(key => !extendedContentKeys.includes(key)).map(key => [key, `Initial ${key}`]));
  for (const [key, value] of Object.entries(initial)) {
    await db.execute('INSERT INTO site_settings (setting_key,setting_value) VALUES (?,?)', [key, JSON.stringify(value)]);
  }
  const connection = await db.getConnection();
  try { await ensureContentCmsSchema(connection); await ensureOperationsSchema(connection); } finally { connection.release(); }
  // Simulate a version/draft created before the expanded fields existed.
  await db.execute('UPDATE site_content_versions SET snapshot_json=? WHERE reason=?', [JSON.stringify(initial), 'INITIAL']);
  await db.execute('UPDATE site_content_drafts SET draft_json=? WHERE id=1', [JSON.stringify(initial)]);
  const actor = { id: 1, email: 'content-admin@example.test' };
  let state = await contentStatus(db);
  assert.equal(state.published.content.home_hero_title, 'Initial home_hero_title');
  assert.match(state.published.content.wet_cupping_body, /private, separate studios/);
  assert.equal(state.published.content.home_intro_image, '/assets/studio.jpg');
  assert.equal(state.draft.revision, 1);
  const originalVersion = state.published.versionId;
  await assert.rejects(saveContentDraft(db, { revision: 1, content: { home_intro_image: 'https://example.test/evil.svg' } }, 1), /approved image/);
  const saved = await saveContentDraft(db, { revision: 1, content: { home_hero_title: 'New Casa headline', wet_cupping_body: 'Private treatment details for the draft.', home_intro_image: '/assets/private-room.png' } }, 1);
  assert.equal(saved.revision, 2);
  state = await contentStatus(db);
  assert.equal(state.draft.content.home_hero_title, 'New Casa headline');
  assert.equal(state.draft.content.wet_cupping_body, 'Private treatment details for the draft.');
  assert.equal(state.draft.content.home_intro_image, '/assets/private-room.png');
  assert.equal(state.published.content.home_hero_title, 'Initial home_hero_title');
  assert.notEqual(state.published.content.wet_cupping_body, state.draft.content.wet_cupping_body);
  await assert.rejects(saveContentDraft(db, { revision: 1, content: { home_hero_title: 'Stale edit' } }, 1), error => error.code === 'CONTENT_CONFLICT');
  const published = await publishContentDraft(db, { revision: 2 }, actor);
  state = await contentStatus(db);
  assert.equal(state.published.versionId, published.versionId);
  assert.equal(state.published.content.home_hero_title, 'New Casa headline');
  assert.equal(state.published.content.home_intro_image, '/assets/private-room.png');
  const [[live]] = await db.execute('SELECT setting_value FROM site_settings WHERE setting_key=?', ['home_hero_title']);
  assert.equal(JSON.parse(live.setting_value), 'New Casa headline');
  const direct = { ...state.published.content, team_body: 'Edited through legacy settings' };
  const directConnection = await db.getConnection();
  try {
    await directConnection.beginTransaction();
    await directConnection.execute('UPDATE site_settings SET setting_value=? WHERE setting_key=?', [JSON.stringify(direct.team_body), 'team_body']);
    await recordImmediateContentSettings(directConnection, direct, ['team_body'], 1);
    await directConnection.commit();
  } catch (error) { await directConnection.rollback(); throw error; }
  finally { directConnection.release(); }
  state = await contentStatus(db);
  assert.notEqual(state.draft.baseVersionId, state.published.versionId);
  await assert.rejects(publishContentDraft(db, { revision: state.draft.revision }, actor), error => error.code === 'CONTENT_CONFLICT');
  await resetContentDraft(db, { revision: state.draft.revision, acknowledgeDiscard: true }, 1);
  state = await contentStatus(db);
  assert.equal(state.draft.baseVersionId, state.published.versionId);
  await assert.rejects(rollbackContent(db, { versionId: originalVersion, revision: state.draft.revision, expectedPublishedVersionId: originalVersion, acknowledgeDraftDiscard: true }, actor), error => error.code === 'CONTENT_CONFLICT');
  await rollbackContent(db, { versionId: originalVersion, revision: state.draft.revision, expectedPublishedVersionId: state.published.versionId, acknowledgeDraftDiscard: true }, actor);
  state = await contentStatus(db);
  assert.equal(state.published.content.home_hero_title, 'Initial home_hero_title');
  assert.equal(state.published.content.home_intro_image, '/assets/studio.jpg');
  assert.equal(state.draft.content.home_hero_title, 'Initial home_hero_title');
  assert.equal(state.history[0].reason, 'ROLLBACK');
  const [audit] = await db.query("SELECT action FROM admin_audit_events WHERE subject_type='SITE_CONTENT' ORDER BY id");
  assert.deepEqual(audit.map(row => row.action), ['CONTENT_PUBLISHED', 'CONTENT_ROLLED_BACK']);
  console.log('Content CMS: draft isolation, conflict guards, publish, direct-edit history and rollback passed.');
} finally {
  await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
