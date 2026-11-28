import { bad, HttpError, integer, json } from './api-utils.mjs';
import { recordAdminAudit } from './operations.mjs';
import { extendedContentFields, extendedContentKeys, extendedContentLimits, normalizeExtendedContent } from '../shared/content-fields.mjs';
import { assertMediaReference, mediaPathParts } from './media-cms.mjs';

export const contentKeys = [
  'home_hero_title', 'home_hero_body', 'shop_intro', 'team_title', 'team_body',
  'team_caption_1', 'team_caption_2', 'team_caption_3', 'team_caption_4', 'team_caption_5',
  ...extendedContentKeys,
];

const limits = { home_hero_title: 140, home_hero_body: 400, shop_intro: 400,
  team_title: 140, team_body: 500, team_caption_1: 100, team_caption_2: 100,
  team_caption_3: 100, team_caption_4: 100, team_caption_5: 100, ...extendedContentLimits };
const requiredAtPublish = new Set(contentKeys);
const mediaFields = new Map(extendedContentFields.filter(field => field.options).map(field => [field.key, new Set(field.options.map(([path]) => path))]));

function parseObject(raw) {
  try { const value = JSON.parse(raw); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  catch { return {}; }
}

function validatePatch(input, complete = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Choose content fields to save.');
  const keys = Object.keys(input);
  if ((!keys.length && !complete) || keys.some(key => !contentKeys.includes(key))) throw bad('Choose valid content fields.');
  const result = {};
  for (const key of keys) {
    if (typeof input[key] !== 'string' || input[key].length > limits[key]) throw bad(`${key} must be text of at most ${limits[key]} characters.`);
    result[key] = input[key].trim();
    if (mediaFields.has(key) && !mediaFields.get(key).has(result[key]) && !mediaPathParts(result[key])) throw bad(`Choose an approved image for ${key.replaceAll('_', ' ')}.`);
  }
  if (complete) {
    for (const key of requiredAtPublish) {
      if (!result[key]) throw bad(`Add ${key.replaceAll('_', ' ')} before publishing.`);
    }
  }
  return result;
}

async function publishedSettings(db) {
  const [rows] = await db.query(`SELECT setting_key,setting_value FROM site_settings WHERE setting_key IN (${contentKeys.map(() => '?').join(',')})`, contentKeys);
  const values = {};
  for (const row of rows) {
    try { values[row.setting_key] = String(JSON.parse(row.setting_value) ?? ''); }
    catch { values[row.setting_key] = String(row.setting_value ?? ''); }
  }
  return normalizeExtendedContent(Object.fromEntries(contentKeys.filter(key => Object.hasOwn(values, key)).map(key => [key, values[key]])));
}

async function currentVersion(connection, lock = false) {
  const [[row]] = await connection.query(`SELECT id,snapshot_json,reason,created_at FROM site_content_versions ORDER BY id DESC LIMIT 1${lock ? ' FOR UPDATE' : ''}`);
  return row;
}

async function draftRow(connection, lock = false) {
  const [[row]] = await connection.query(`SELECT base_version_id,revision,draft_json,updated_at FROM site_content_drafts WHERE id=1${lock ? ' FOR UPDATE' : ''}`);
  if (!row) throw new Error('Casa content draft was not initialized');
  return row;
}

async function writePublished(connection, content) {
  await assertUploadedMedia(connection, content);
  for (const key of contentKeys) {
    await connection.execute(`INSERT INTO site_settings (setting_key,setting_value) VALUES (?,?)
      ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)`, [key, JSON.stringify(content[key])]);
  }
}

async function assertUploadedMedia(connection, content) {
  for (const key of mediaFields.keys()) if (mediaPathParts(content[key])) await assertMediaReference(connection, content[key]);
}

function revision(input) { return integer(input?.revision, 'Draft revision', 0, Number.MAX_SAFE_INTEGER); }

export async function ensureContentCmsSchema(connection) {
  for (const field of extendedContentFields) {
    await connection.execute('INSERT INTO site_settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_key=setting_key',
      [field.key, JSON.stringify(field.fallback)]);
  }
  await connection.query(`CREATE TABLE IF NOT EXISTS site_content_versions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    snapshot_json LONGTEXT NOT NULL,
    reason ENUM('INITIAL','PUBLISH','ROLLBACK','DIRECT_EDIT') NOT NULL,
    source_version_id BIGINT NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_content_created (created_at)
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS site_content_drafts (
    id TINYINT PRIMARY KEY,
    base_version_id BIGINT NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1,
    draft_json LONGTEXT NOT NULL,
    updated_by INT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  let current = await currentVersion(connection);
  if (!current) {
    const content = await publishedSettings(connection);
    const [created] = await connection.execute(`INSERT INTO site_content_versions (snapshot_json,reason) VALUES (?,'INITIAL')`, [JSON.stringify(content)]);
    current = { id: created.insertId, snapshot_json: JSON.stringify(content) };
  }
  await connection.execute(`INSERT INTO site_content_drafts (id,base_version_id,draft_json) VALUES (1,?,?)
    ON DUPLICATE KEY UPDATE id=id`, [current.id, current.snapshot_json]);
}

export async function contentStatus(db) {
  const published = await currentVersion(db);
  const draft = await draftRow(db);
  const [history] = await db.query(`SELECT v.id,v.reason,v.source_version_id,v.created_at,u.display_name AS actor
    FROM site_content_versions v LEFT JOIN admin_users u ON u.id=v.created_by ORDER BY v.id DESC LIMIT 25`);
  return {
    published: { versionId: Number(published.id), content: normalizeExtendedContent(parseObject(published.snapshot_json)) },
    draft: { content: normalizeExtendedContent(parseObject(draft.draft_json)), revision: Number(draft.revision), baseVersionId: Number(draft.base_version_id), updatedAt: draft.updated_at },
    history: history.map(row => ({ id: Number(row.id), reason: row.reason, sourceVersionId: row.source_version_id == null ? null : Number(row.source_version_id), createdAt: row.created_at, actor: row.actor || 'System' })),
  };
}

async function transaction(db, work) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function saveContentDraft(db, input, adminId) {
  const patch = validatePatch(input?.content);
  return transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(draft.revision) !== revision(input) || Number(draft.base_version_id) !== Number(published.id)) {
      throw new HttpError(409, 'CONTENT_CONFLICT', 'Content changed since you opened it. Reload the editor to review the latest version.');
    }
    const content = { ...normalizeExtendedContent(parseObject(draft.draft_json)), ...patch };
    await assertUploadedMedia(connection, content);
    await connection.execute('UPDATE site_content_drafts SET draft_json=?,revision=revision+1,updated_by=? WHERE id=1', [JSON.stringify(content), adminId]);
    return { content, revision: Number(draft.revision) + 1, baseVersionId: Number(published.id) };
  });
}

export async function publishContentDraft(db, input, actor) {
  return transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(draft.revision) !== revision(input) || Number(draft.base_version_id) !== Number(published.id)) {
      throw new HttpError(409, 'CONTENT_CONFLICT', 'Content changed since you opened it. Reload the editor before publishing.');
    }
    const content = validatePatch(normalizeExtendedContent(parseObject(draft.draft_json)), true);
    await writePublished(connection, content);
    const [created] = await connection.execute(`INSERT INTO site_content_versions (snapshot_json,reason,source_version_id,created_by)
      VALUES (?,'PUBLISH',?,?)`, [JSON.stringify(content), published.id, actor.id]);
    await connection.execute('UPDATE site_content_drafts SET base_version_id=?,revision=revision+1,draft_json=?,updated_by=? WHERE id=1',
      [created.insertId, JSON.stringify(content), actor.id]);
    await recordAdminAudit(connection, { actor, action: 'CONTENT_PUBLISHED', subjectType: 'SITE_CONTENT', subjectId: created.insertId });
    return { versionId: Number(created.insertId), revision: Number(draft.revision) + 1 };
  });
}

export async function resetContentDraft(db, input, adminId) {
  if (input?.acknowledgeDiscard !== true) throw bad('Confirm that you want to discard the current draft.');
  return transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(draft.revision) !== revision(input)) throw new HttpError(409, 'CONTENT_CONFLICT', 'The draft changed. Reload before discarding it.');
    await connection.execute('UPDATE site_content_drafts SET base_version_id=?,draft_json=?,revision=revision+1,updated_by=? WHERE id=1',
      [published.id, JSON.stringify(normalizeExtendedContent(parseObject(published.snapshot_json))), adminId]);
    return { revision: Number(draft.revision) + 1, baseVersionId: Number(published.id) };
  });
}

export async function rollbackContent(db, input, actor) {
  const versionId = integer(input?.versionId, 'Content version', 1, Number.MAX_SAFE_INTEGER);
  const expected = integer(input?.expectedPublishedVersionId, 'Published version', 1, Number.MAX_SAFE_INTEGER);
  if (input?.acknowledgeDraftDiscard !== true) throw bad('Confirm that rollback replaces the current draft.');
  return transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(published.id) !== expected || Number(draft.revision) !== revision(input)) {
      throw new HttpError(409, 'CONTENT_CONFLICT', 'Published content or the draft changed. Reload before rolling back.');
    }
    const [[target]] = await connection.execute('SELECT snapshot_json FROM site_content_versions WHERE id=?', [versionId]);
    if (!target) throw new HttpError(404, 'VERSION_NOT_FOUND', 'That content version is not available.');
    const content = validatePatch(normalizeExtendedContent(parseObject(target.snapshot_json)), true);
    await writePublished(connection, content);
    const [created] = await connection.execute(`INSERT INTO site_content_versions (snapshot_json,reason,source_version_id,created_by)
      VALUES (?,'ROLLBACK',?,?)`, [JSON.stringify(content), versionId, actor.id]);
    await connection.execute('UPDATE site_content_drafts SET base_version_id=?,draft_json=?,revision=revision+1,updated_by=? WHERE id=1',
      [created.insertId, JSON.stringify(content), actor.id]);
    await recordAdminAudit(connection, { actor, action: 'CONTENT_ROLLED_BACK', subjectType: 'SITE_CONTENT', subjectId: created.insertId, details: { reason: `Restored version ${versionId}` } });
    return { versionId: Number(created.insertId), restoredFromVersionId: versionId };
  });
}

// The legacy Site settings PATCH still edits content immediately. Record it as a
// published version inside its existing transaction, leaving an older unsaved
// draft intact so the editor detects the conflict instead of silently losing it.
export async function recordImmediateContentSettings(connection, next, changedKeys, adminId) {
  if (!changedKeys.some(key => contentKeys.includes(key))) return;
  const previous = await currentVersion(connection, true);
  const content = validatePatch(normalizeExtendedContent({ ...parseObject(previous.snapshot_json), ...Object.fromEntries(contentKeys.filter(key => Object.hasOwn(next, key)).map(key => [key, String(next[key])])) }));
  await connection.execute(`INSERT INTO site_content_versions (snapshot_json,reason,source_version_id,created_by)
    VALUES (?,'DIRECT_EDIT',?,?)`, [JSON.stringify(content), previous.id, adminId]);
}

export async function handleContentCms(db, request, response, path, input, auth) {
  if (!path.startsWith('/api/admin/content')) return false;
  if (path === '/api/admin/content' && request.method === 'GET') {
    json(response, 200, { data: await contentStatus(db) }); return true;
  }
  if (path === '/api/admin/content/preview' && request.method === 'GET') {
    const status = await contentStatus(db);
    json(response, 200, { data: { content: status.draft.content, revision: status.draft.revision } }); return true;
  }
  if (path === '/api/admin/content/draft' && request.method === 'POST') {
    json(response, 200, { data: await saveContentDraft(db, input, auth.id) }); return true;
  }
  if (path === '/api/admin/content/publish' && request.method === 'POST') {
    json(response, 200, { data: await publishContentDraft(db, input, auth) }); return true;
  }
  if (path === '/api/admin/content/reset' && request.method === 'POST') {
    json(response, 200, { data: await resetContentDraft(db, input, auth.id) }); return true;
  }
  if (path === '/api/admin/content/rollback' && request.method === 'POST') {
    json(response, 200, { data: await rollbackContent(db, input, auth) }); return true;
  }
  throw new HttpError(404, 'NOT_FOUND', 'Content action not found.');
}
