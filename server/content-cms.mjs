import { bad, denied, HttpError, integer, json, string } from './api-utils.mjs';
import { recordAdminAudit } from './operations.mjs';
import { extendedContentDefaults, extendedContentFields, extendedContentKeys, extendedContentLimits, newlyEditableKeys, normalizeExtendedContent, pageFieldKeys, protectedEditorialKeys, treatmentHeroAltForImage } from '../shared/content-fields.mjs';
import { assertMediaReference, mediaPathParts } from './media-cms.mjs';
import { changedContentSources, contentSourceSnapshot } from './content-sources.mjs';

export const contentKeys = [
  'home_hero_title', 'home_hero_body', 'shop_intro', 'team_title', 'team_body',
  'team_caption_1', 'team_caption_2', 'team_caption_3', 'team_caption_4', 'team_caption_5',
  ...extendedContentKeys,
];
const reviewTypes = new Set(['EDITORIAL','MEDICAL','HISTORICAL','RELIGIOUS','EFFICACY','SERVICE_INCLUSION','POLICY']);
const faqQuestion = /^faq_(treatments|location|booking|therapist|prices)_question$/;
const faqNote = /^faq_(treatments|location|booking|therapist|prices)_note$/;
const homeBridgeField = /^home_(quote|reviews|pricing)_/;
const homeBridgeClaimCopy = /\b(?:\d[\d,.]*\s*(?:stars?|reviews?|visitors?|patients?|years?|sessions?)|rated|ratings?|five[- ]star|verified|testimonials?|success\s+stor(?:y|ies)|said|says|reported|miracle|prophet|hadith|qur'?an|sunnah|from\s+R\s?\d+|prices?\s+(?:is|are|starts?|from|at|include|includes|remain|always|final|fixed|on request)|includes?\s+(?:\d|massage|cups?)|same[- ]day|always\s+available|all\s+prices\s+final)\b/i;
const faqFactCopy = /\d|\b(?:rands?|prices?\s+(?:are|start|from)|address|road|street|athlone|cape town|call|phone|whatsapp|wet cupping|dry cupping|hijama|massage|therapists?\s+(?:are|available)|cures?|heals?|prevents?|treats?|diagnos\w*|symptoms?|pain|disease|clinical|medical|guarantees?|detox\w*|blood|inflammation|immun\w*|sunnah|includes?|minutes?|cups?)\b/i;
const faqContradictionCopy = /\b(?:no|not|never|cannot|can't|won't|without|only|always|guaranteed?|definitely|immediately|automatically)\b/i;
// This catches clear factual/clinical promises before the human reviewer can
// attest ordinary editorial copy. It is intentionally conservative; the
// separate per-field attestation remains required for semantic judgment.
const unsupportedClaimCopy = /\b(?:cure(?:s|d)?|heal(?:s|ed|ing)?|prevent(?:s|ed|ing)?|guarantee(?:s|d)?|detox\w*|treat(?:s|ed|ing)?|eliminat\w*\s+toxins?|remov\w*\s+toxins?|toxins?|male and female therapists|sunnah healing|inflammation|anti[- ]inflammatory|chronic pain|pain relief|medical(?:ly)? proven|clinically proven|immunity|immune (?:system|response)|headaches?|migraines?|lower back|discomfort|blood flow|blood pressure|circulation|fatigue|symptoms?|boosts?|soothes?|alleviates?|good for (?:back )?pain|includes?\s+(?:a\s+)?(?:free\s+)?massage)\b|\b(?:reliev\w*|reduc\w*|alleviat\w*|eas\w*|improv\w*|helps? with|supports?)\s+(?:(?:\w+\s+){0,3})(?:pain|symptoms?|inflammation|stress|anxiety|illness|disease|injur\w*|immun\w*|headache\w*|discomfort|circulation|recovery)\b|\b(?:R|ZAR)\s*\d[\d, .]*\b|\b\d[\d, .]*\s*(?:rands?|cups?|minutes? of massage)\b/i;
const hasUnsupportedClaim = value => unsupportedClaimCopy.test(String(value || '').normalize('NFKC').replace(/\s+/gu, ' '));
const safeRootDefaults = {
  home_hero_title: 'Feel at home.', home_hero_body: 'Thoughtful cupping and massage therapy. A space to pause, reconnect, and begin again.',
  shop_intro: 'Explore the current collection and ask the team about availability.',
  team_title: 'The people you talk to', team_body: 'Get in touch with the Casa Hijama team about your visit.',
  team_caption_1: 'A first question', team_caption_2: 'Finding your fit',
  team_caption_3: 'A private welcome', team_caption_4: 'Your treatment', team_caption_5: 'A thoughtful follow-up',
};

/** What visitors see when published content cannot be read. */
export const publicContentDefaults = Object.freeze(normalizeExtendedContent(safeRootDefaults));

const limits = { home_hero_title: 140, home_hero_body: 400, shop_intro: 400,
  team_title: 140, team_body: 500, team_caption_1: 100, team_caption_2: 100,
  team_caption_3: 100, team_caption_4: 100, team_caption_5: 100, ...extendedContentLimits };
const requiredAtPublish = new Set(contentKeys);
const mediaFields = new Map(extendedContentFields.filter(field => field.options).map(field => [field.key, new Set(field.options.map(([path]) => path))]));
const approvedFramingFields = new Map(extendedContentFields.filter(field => field.kind === 'choice').map(field => [field.key, new Set(field.choices)]));

function parseObject(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try { const value = JSON.parse(raw); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  catch { return {}; }
}

function validateHomeBridgeCards(content) {
  for (const action of ['read', 'write']) {
    const card = ['eyebrow', 'heading', 'body', 'link'].map(part => content[`home_reviews_${action}_${part}`] || '').join(' ');
    if (!/\bGoogle\b/i.test(card)) throw bad(`The ${action} reviews card must identify Google as its action destination.`);
    if (action === 'read' && !/\b(?:read|see|hear|explore)\b/i.test(card)) throw bad('The first reviews card must invite reading existing Google reviews.');
    if (action === 'write' && !/\b(?:review|feedback|share|tell|experience)\b/i.test(card)) throw bad('The second reviews card must invite leaving a Google review.');
  }
}

function validatePatch(input, complete = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Choose content fields to save.');
  const keys = Object.keys(input);
  if ((!keys.length && !complete) || keys.some(key => !contentKeys.includes(key))) throw bad('Choose valid content fields.');
  if (!complete && keys.some(key => protectedEditorialKeys.has(key) || key === 'footer_contact_blurb')) {
    throw bad('Treatment guidance and appointment facts need a separate review before publishing.');
  }
  const result = {};
  for (const key of keys) {
    let text = input[key];
    // Page titles, labels and introductions are one line; only the booking heading may break once.
    if (typeof text === 'string' && pageFieldKeys.includes(key)) text = key === 'booking_heading' ? text.replace(/\r\n?/g, '\n') : text.replace(/\s*[\r\n]+\s*/g, ' ');
    if (typeof text !== 'string' || text.length > limits[key]) throw bad(`${key} must be text of at most ${limits[key]} characters.`);
    result[key] = text.trim();
    if (key === 'booking_heading' && result[key].split('\n').length > 2) throw bad('The booking heading can use one line break at most.');
    if (key === 'film_choice' && !approvedFramingFields.get(key).has(result[key])) throw bad('Choose one of the films that come with the website.');
    if (faqQuestion.test(key) && !approvedFramingFields.get(key)?.has(result[key])) throw bad(`${key} must use an approved question for its assigned topic.`);
    if (faqNote.test(key) && (faqFactCopy.test(result[key]) || faqContradictionCopy.test(result[key]))) throw bad(`${key} must be a general line consistent with the generated answer. Business, service and clinical facts come from their own reviewed sources.`);
    if (homeBridgeField.test(key) && (hasUnsupportedClaim(result[key]) || homeBridgeClaimCopy.test(result[key]))) throw bad(`${key} must be ordinary framing, not a review, religious, treatment or price claim. Use the reviewed fact source instead.`);
    if (key === 'treatment_hero_image' && !mediaFields.get(key).has(result[key])) throw bad('Choose an approved built-in treatment image. Uploaded images need a separate review.');
    if (mediaFields.has(key) && !mediaFields.get(key).has(result[key]) && !mediaPathParts(result[key])) throw bad(`Choose an approved image for ${key.replaceAll('_', ' ')}.`);
    if (approvedFramingFields.has(key) && !approvedFramingFields.get(key).has(result[key])) throw bad(`Choose an approved phrase for ${key.replaceAll('_', ' ')}.`);
    if (key === 'treatment_hero_image_alt' && !new Set(extendedContentFields.find(field => field.key === 'treatment_hero_image').options.map(([, alt]) => alt)).has(result[key])) throw bad('Choose the approved description for the treatment image.');
  }
  if (complete) {
    for (const key of requiredAtPublish) {
      if (!result[key] && !faqNote.test(key)) throw bad(`Add ${key.replaceAll('_', ' ')} before publishing.`);
    }
    validateHomeBridgeCards(result);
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
  const [[row]] = await connection.query(`SELECT id,snapshot_json,reason,review_evidence_json,created_at FROM site_content_versions ORDER BY id DESC LIMIT 1${lock ? ' FOR UPDATE' : ''}`);
  return row;
}

async function draftRow(connection, lock = false) {
  const [[row]] = await connection.query(`SELECT base_version_id,revision,draft_json,source_snapshot_json,previewed_revision,previewed_sources_json,updated_by,field_authors_json,updated_at FROM site_content_drafts WHERE id=1${lock ? ' FOR UPDATE' : ''}`);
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
  for (const key of mediaFields.keys()) {
    const media = mediaPathParts(content[key]);
    if (!media) continue;
    await assertMediaReference(connection, content[key]);
    const maxBytes = key.startsWith('brand_logo_') ? 300_000
      : key === 'home_hero_image_mobile' ? 300_000
      : key === 'home_hero_image_desktop' ? 450_000
      : ['home_hero_detail_image', 'home_film_poster_image'].includes(key) ? 650_000 : null;
    if (maxBytes) {
      const [[row]] = await connection.execute('SELECT bytes FROM site_media WHERE id=? AND sha256=?', [media.id, media.sha256]);
      if (!row || Number(row.bytes) > maxBytes) throw bad(`${key.replaceAll('_', ' ')} must be a smaller WebP image (under ${Math.round(maxBytes / 1000)} KB).`);
    }
  }
}

/** Old wording that nobody reviewed or changed shows as the safe default. Anything staff changed shows exactly as saved. */
function visibleContent(raw, published, fieldAuthors = {}) {
  const content = normalizeExtendedContent(parseObject(raw));
  const live = normalizeExtendedContent(parseObject(published.snapshot_json));
  const reviewed = parseObject(published.review_evidence_json);
  const authors = parseObject(fieldAuthors);
  for (const key of newlyEditableKeys) if (!reviewed[key] && (!authors[key] || content[key] === live[key])) content[key] = extendedContentDefaults[key];
  return content;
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
    review_evidence_json JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_content_created (created_at)
  ) ENGINE=InnoDB`);
  const [reviewColumn] = await connection.query("SHOW COLUMNS FROM site_content_versions LIKE 'review_evidence_json'");
  if (!reviewColumn.length) await connection.query('ALTER TABLE site_content_versions ADD COLUMN review_evidence_json JSON NULL');
  await connection.query(`CREATE TABLE IF NOT EXISTS site_content_drafts (
    id TINYINT PRIMARY KEY,
    base_version_id BIGINT NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1,
    draft_json LONGTEXT NOT NULL,
    source_snapshot_json JSON NULL,
    previewed_revision BIGINT NULL,
    previewed_sources_json JSON NULL,
    updated_by INT NULL,
    field_authors_json JSON NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  const [sourceColumn] = await connection.query("SHOW COLUMNS FROM site_content_drafts LIKE 'source_snapshot_json'");
  if (!sourceColumn.length) await connection.query('ALTER TABLE site_content_drafts ADD COLUMN source_snapshot_json JSON NULL');
  const [authorsColumn] = await connection.query("SHOW COLUMNS FROM site_content_drafts LIKE 'field_authors_json'");
  if (!authorsColumn.length) await connection.query('ALTER TABLE site_content_drafts ADD COLUMN field_authors_json JSON NULL');
  const [previewRevisionColumn] = await connection.query("SHOW COLUMNS FROM site_content_drafts LIKE 'previewed_revision'");
  if (!previewRevisionColumn.length) await connection.query('ALTER TABLE site_content_drafts ADD COLUMN previewed_revision BIGINT NULL');
  const [previewSourceColumn] = await connection.query("SHOW COLUMNS FROM site_content_drafts LIKE 'previewed_sources_json'");
  if (!previewSourceColumn.length) await connection.query('ALTER TABLE site_content_drafts ADD COLUMN previewed_sources_json JSON NULL');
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
  const currentSources = await contentSourceSnapshot(db);
  const reviewedSources = draft.source_snapshot_json ? parseObject(draft.source_snapshot_json) : null;
  const changedSources = changedContentSources(reviewedSources, currentSources);
  return {
    published: { versionId: Number(published.id), updatedAt: published.created_at,
      content: visibleContent(published.snapshot_json, published) },
    draft: { content: visibleContent(draft.draft_json, published, draft.field_authors_json), revision: Number(draft.revision), baseVersionId: Number(draft.base_version_id), previewedRevision: draft.previewed_revision == null ? null : Number(draft.previewed_revision), updatedAt: draft.updated_at },
    sources: { current: currentSources, reviewed: reviewedSources, changed: changedSources, needsReview: changedSources.length > 0 },
    history: history.map(row => ({ id: Number(row.id), reason: row.reason, sourceVersionId: row.source_version_id == null ? null : Number(row.source_version_id), createdAt: row.created_at, actor: row.actor || 'System' })),
  };
}

const publicCacheMs = 30_000;
let publicCache = new WeakMap();
/** Call after anything that changes published content. Another server process catches up within 30 seconds. */
export function clearPublicContentCache() { publicCache = new WeakMap(); }

export async function safePublicContent(db) {
  const cache = publicCache;
  const held = cache.get(db);
  if (held && held.until > Date.now()) return { ...held.content };
  const version = await currentVersion(db);
  const raw = parseObject(version.snapshot_json);
  const reviewed = parseObject(version.review_evidence_json);
  const safe = {};
  for (const key of contentKeys) {
    const unsafeImportedCopy = newlyEditableKeys.has(key) && !mediaFields.has(key) && hasUnsupportedClaim(raw[key]);
    safe[key] = reviewed[key] && !unsafeImportedCopy ? raw[key] : publicContentDefaults[key];
  }
  const content = normalizeExtendedContent(safe);
  // A read that began before a publish lands in the discarded map, so it can never be served afterwards.
  cache.set(db, { content, until: Date.now() + publicCacheMs });
  return { ...content };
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
    const before = visibleContent(draft.draft_json, published, draft.field_authors_json);
    const content = { ...before, ...patch };
    const authors = parseObject(draft.field_authors_json);
    for (const key of Object.keys(patch)) if (content[key] !== before[key]) authors[key] = Number(adminId);
    validateHomeBridgeCards(content);
    const sourceSnapshot = draft.source_snapshot_json
      ? JSON.stringify(parseObject(draft.source_snapshot_json))
      : JSON.stringify(await contentSourceSnapshot(connection));
    if (Object.hasOwn(patch, 'treatment_hero_image_alt') && patch.treatment_hero_image_alt !== treatmentHeroAltForImage(content.treatment_hero_image)) throw bad('Choose the approved description for the selected treatment image.');
    content.treatment_hero_image_alt = treatmentHeroAltForImage(content.treatment_hero_image);
    await assertUploadedMedia(connection, content);
    await connection.execute('UPDATE site_content_drafts SET draft_json=?,source_snapshot_json=?,previewed_revision=NULL,previewed_sources_json=NULL,revision=revision+1,updated_by=?,field_authors_json=? WHERE id=1',
      [JSON.stringify(content), sourceSnapshot, adminId, JSON.stringify(authors)]);
    return { content, revision: Number(draft.revision) + 1, baseVersionId: Number(published.id) };
  });
}

export async function refreshContentSources(db, input, actor) {
  if (input?.acknowledgeLinkedReview !== true) throw bad('Confirm that you will review the current business, treatment and product facts with this saved draft.');
  return transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(draft.revision) !== revision(input) || Number(draft.base_version_id) !== Number(published.id)) {
      throw new HttpError(409, 'CONTENT_CONFLICT', 'The saved draft or published content changed. Reload the editor before refreshing linked data.');
    }
    const currentSources = await contentSourceSnapshot(connection);
    await connection.execute('UPDATE site_content_drafts SET source_snapshot_json=?,previewed_revision=NULL,previewed_sources_json=NULL,revision=revision+1 WHERE id=1',
      [JSON.stringify(currentSources)]);
    await recordAdminAudit(connection, { actor, action: 'CONTENT_SOURCES_REVIEW_REFRESHED',
      subjectType: 'SITE_CONTENT', subjectId: published.id });
    return { revision: Number(draft.revision) + 1, sources: currentSources };
  });
}

export async function observeContentPreview(db) {
  return transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(draft.base_version_id) !== Number(published.id)) throw new HttpError(409, 'CONTENT_CONFLICT', 'The draft changed since its published base. Reload the editor.');
    const currentSources = await contentSourceSnapshot(connection);
    if (changedContentSources(draft.source_snapshot_json ? parseObject(draft.source_snapshot_json) : null, currentSources).length) {
      throw new HttpError(409, 'CONTENT_SOURCES_STALE', 'Linked facts changed. Refresh them in Website content before opening this preview.');
    }
    await connection.execute('UPDATE site_content_drafts SET previewed_revision=?,previewed_sources_json=? WHERE id=1',
      [Number(draft.revision), JSON.stringify(currentSources)]);
    return { content: visibleContent(draft.draft_json, published, draft.field_authors_json), revision: Number(draft.revision),
      publishedVersionId: Number(published.id), sources: { current: currentSources, reviewed: parseObject(draft.source_snapshot_json) } };
  });
}

export async function publishContentDraft(db, input, actor) {
  if (actor?.role !== 'SUPER_ADMIN') throw denied();
  const result = await transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(draft.revision) !== revision(input) || Number(draft.base_version_id) !== Number(published.id)) {
      throw new HttpError(409, 'CONTENT_CONFLICT', 'Content changed since you opened it. Reload the editor before publishing.');
    }
    const currentSources = await contentSourceSnapshot(connection);
    const changedSources = changedContentSources(draft.source_snapshot_json ? parseObject(draft.source_snapshot_json) : null, currentSources);
    if (changedSources.length) throw new HttpError(409, 'CONTENT_SOURCES_STALE',
      'Business profile, treatment facts or product catalogue changed since this draft was reviewed. Refresh linked data, reopen the private preview, then publish.',
      { changedSources });
    const content = validatePatch(visibleContent(draft.draft_json, published, draft.field_authors_json), true);
    const previous = visibleContent(published.snapshot_json, published);
    const changed = contentKeys.filter(key => content[key] !== previous[key]);
    if (!changed.length) throw bad('There are no changed fields to review.');
    const authors = parseObject(draft.field_authors_json);
    if (changed.some(key => !Number.isSafeInteger(Number(authors[key])) || Number(authors[key]) <= 0 || Number(authors[key]) === Number(actor.id))) {
      throw new HttpError(403, 'DISTINCT_REVIEWER_REQUIRED', 'A different Staff member must propose every changed field before you can publish. Revise and save any older draft field whose author is unknown.');
    }
    if (changed.some(key => homeBridgeField.test(key)) && input?.bridgeContextReviewed !== true) throw bad('Review the complete Home Google cards and pricing frame against current linked facts before publishing.');
    const linkedFrames = changed.some(key => faqQuestion.test(key) || faqNote.test(key) || homeBridgeField.test(key));
    if ((linkedFrames || changed.some(key => newlyEditableKeys.has(key)))
      && (Number(draft.previewed_revision) !== Number(draft.revision)
        || changedContentSources(draft.previewed_sources_json ? parseObject(draft.previewed_sources_json) : null, currentSources).length)) {
      throw new HttpError(409, 'CONTENT_PREVIEW_REQUIRED', linkedFrames
        ? 'Open the private preview for the saved Home or More information revision and current linked facts before publishing.'
        : 'Open the private preview of this saved draft before publishing.');
    }
    const fieldReviews = input?.fieldReviews;
    if (!fieldReviews || typeof fieldReviews !== 'object' || Array.isArray(fieldReviews)) throw bad('Review and source every changed public field before publishing.');
    const evidence = parseObject(published.review_evidence_json);
    for (const key of changed) {
      const review = fieldReviews[key];
      if (!review || !reviewTypes.has(review.claimType)) throw bad(`Classify ${key} before publishing.`);
      if (review.claimFreeAttested !== true) throw bad(`Confirm ${key} contains no factual, medical, religious, efficacy, service or price claim before publishing.`);
      if ((faqQuestion.test(key) || faqNote.test(key)) && (review.factualReviewed !== true || review.clinicalReviewed !== true || review.rightsReviewed !== true || review.consistencyReviewed !== true)) throw bad(`Complete factual, clinical, consistency and wording-rights review for ${key}.`);
      if (!mediaFields.has(key) && hasUnsupportedClaim(content[key])) throw bad(`“${extendedContentFields.find(field => field.key === key)?.label || key.replaceAll('_', ' ')}” contains a treatment, price or inclusion claim. Reword it, or propose the claim in Treatment details for its own review.`);
      if (review.claimType !== 'EDITORIAL') throw bad(`${key} contains a factual claim. Use the reviewed service-facts claim register instead.`);
      evidence[key] = { claimType: 'EDITORIAL', sourceNote: string(review.sourceNote, `${key} source or owner attestation`, 500),
        claimFreeAttested: true, ...(faqQuestion.test(key) || faqNote.test(key) ? { factualReviewed: true, clinicalReviewed: true, rightsReviewed: true, consistencyReviewed: true } : {}), reviewerId: actor.id, proposerId: Number(authors[key]) };
    }
    await writePublished(connection, content);
    const [created] = await connection.execute(`INSERT INTO site_content_versions (snapshot_json,reason,source_version_id,created_by,review_evidence_json)
      VALUES (?,'PUBLISH',?,?,?)`, [JSON.stringify(content), published.id, actor.id, JSON.stringify(evidence)]);
    await connection.execute('UPDATE site_content_drafts SET base_version_id=?,revision=revision+1,draft_json=?,source_snapshot_json=?,previewed_revision=NULL,previewed_sources_json=NULL,updated_by=?,field_authors_json=NULL WHERE id=1',
      [created.insertId, JSON.stringify(content), JSON.stringify(currentSources), actor.id]);
    await recordAdminAudit(connection, { actor, action: 'CONTENT_PUBLISHED', subjectType: 'SITE_CONTENT', subjectId: created.insertId });
    return { versionId: Number(created.insertId), revision: Number(draft.revision) + 1 };
  });
  clearPublicContentCache();
  return result;
}

export async function resetContentDraft(db, input, adminId) {
  if (input?.acknowledgeDiscard !== true) throw bad('Confirm that you want to discard the current draft.');
  return transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(draft.revision) !== revision(input)) throw new HttpError(409, 'CONTENT_CONFLICT', 'The draft changed. Reload before discarding it.');
    await connection.execute('UPDATE site_content_drafts SET base_version_id=?,draft_json=?,source_snapshot_json=?,previewed_revision=NULL,previewed_sources_json=NULL,revision=revision+1,updated_by=?,field_authors_json=NULL WHERE id=1',
      [published.id, JSON.stringify(normalizeExtendedContent(parseObject(published.snapshot_json))),
        JSON.stringify(await contentSourceSnapshot(connection)), adminId]);
    return { revision: Number(draft.revision) + 1, baseVersionId: Number(published.id) };
  });
}

export async function rollbackContent(db, input, actor) {
  if (actor?.role !== 'SUPER_ADMIN') throw denied();
  const reason = string(input?.reason, 'Current owner attestation', 500);
  const versionId = integer(input?.versionId, 'Content version', 1, Number.MAX_SAFE_INTEGER);
  const expected = integer(input?.expectedPublishedVersionId, 'Published version', 1, Number.MAX_SAFE_INTEGER);
  if (input?.acknowledgeDraftDiscard !== true) throw bad('Confirm that rollback replaces the current draft.');
  const result = await transaction(db, async connection => {
    const draft = await draftRow(connection, true);
    const published = await currentVersion(connection, true);
    if (Number(published.id) !== expected || Number(draft.revision) !== revision(input)) {
      throw new HttpError(409, 'CONTENT_CONFLICT', 'Published content or the draft changed. Reload before rolling back.');
    }
    const [[target]] = await connection.execute('SELECT snapshot_json,review_evidence_json FROM site_content_versions WHERE id=?', [versionId]);
    if (!target) throw new HttpError(404, 'VERSION_NOT_FOUND', 'That content version is not available.');
    if (!target.review_evidence_json) throw new HttpError(409,'REVIEW_REQUIRED','Old unreviewed copy cannot be restored. Propose current wording for review.');
    const targetWords = normalizeExtendedContent(parseObject(target.snapshot_json));
    const claims = extendedContentFields.filter(field => newlyEditableKeys.has(field.key) && hasUnsupportedClaim(targetWords[field.key]));
    if (claims.length) throw new HttpError(409, 'CLAIM_COPY_REFUSED', `Version ${versionId} contains treatment, price or inclusion wording in: ${claims.map(field => field.label).join(', ')}.`);
    const currentSources = await contentSourceSnapshot(connection);
    if (changedContentSources(draft.source_snapshot_json ? parseObject(draft.source_snapshot_json) : null, currentSources).length) {
      throw new HttpError(409, 'CONTENT_SOURCES_STALE', 'Linked business, treatment or catalogue facts changed. Review and refresh the current linked information in Website content, then retry restoring this reviewed version. The live version is unchanged.');
    }
    const content = validatePatch(visibleContent(target.snapshot_json, target), true);
    for (const field of extendedContentFields.filter(item => homeBridgeField.test(item.key))) {
      if (content[field.key] !== field.fallback && content[field.key] !== normalizeExtendedContent(parseObject(published.snapshot_json))[field.key]) {
        throw new HttpError(409, 'REVIEW_REQUIRED', 'Older custom Home bridge wording requires current linked-fact review. Propose it as a new draft and preview it for separate publication review.');
      }
    }
    await writePublished(connection, content);
    const [created] = await connection.execute(`INSERT INTO site_content_versions (snapshot_json,reason,source_version_id,created_by,review_evidence_json)
      VALUES (?,'ROLLBACK',?,?,?)`, [JSON.stringify(content), versionId, actor.id, target.review_evidence_json]);
    await connection.execute('UPDATE site_content_drafts SET base_version_id=?,draft_json=?,source_snapshot_json=?,previewed_revision=NULL,previewed_sources_json=NULL,revision=revision+1,updated_by=?,field_authors_json=NULL WHERE id=1',
      [created.insertId, JSON.stringify(content), JSON.stringify(await contentSourceSnapshot(connection)), actor.id]);
    await recordAdminAudit(connection, { actor, action: 'CONTENT_ROLLED_BACK', subjectType: 'SITE_CONTENT', subjectId: created.insertId, details: { reason: `Restored version ${versionId}: ${reason}` } });
    return { versionId: Number(created.insertId), restoredFromVersionId: versionId };
  });
  clearPublicContentCache();
  return result;
}

// The legacy Site settings PATCH still edits content immediately. Record it as a
// published version inside its existing transaction, leaving an older unsaved
// draft intact so the editor detects the conflict instead of silently losing it.
export async function recordImmediateContentSettings(connection, next, changedKeys, adminId) {
  clearPublicContentCache();
  if (!changedKeys.some(key => contentKeys.includes(key))) return;
  throw bad('Website copy must be proposed and reviewed in the Site Content editor.');
}

export async function handleContentCms(db, request, response, path, input, auth) {
  if (!path.startsWith('/api/admin/content')) return false;
  if (path === '/api/admin/content' && request.method === 'GET') {
    json(response, 200, { data: await contentStatus(db) }); return true;
  }
  if (path === '/api/admin/content/preview' && request.method === 'GET') {
    json(response, 200, { data: { ...(await observeContentPreview(db)), editorRoute: auth.role === 'SUPER_ADMIN' ? '/super-admin?content=1' : '/admin?content=1' } }); return true;
  }
  if (path === '/api/admin/content/refresh-sources' && request.method === 'POST') {
    json(response, 200, { data: await refreshContentSources(db, input, auth) }); return true;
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
