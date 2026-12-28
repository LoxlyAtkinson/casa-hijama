import { createHash } from 'node:crypto';
import { bad, HttpError, integer, string } from './api-utils.mjs';
import { extraProductImages, productImages } from './media-cms.mjs';
import { reservedStockSql } from './order-stock.mjs';
import { needsFreshPackPhoto, needsProductFactCheck } from '../shared/product-media-truth.mjs';

export async function ensureProductGuidanceSchema(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS shopping_intents (
    id INT AUTO_INCREMENT PRIMARY KEY, slug VARCHAR(40) NOT NULL UNIQUE,
    label VARCHAR(80) NOT NULL, intro VARCHAR(240) NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0, active TINYINT(1) NOT NULL DEFAULT 0,
    revision INT NOT NULL DEFAULT 1, wording_revision INT NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS product_guidance_revisions (
    product_id INT PRIMARY KEY, revision INT NOT NULL DEFAULT 0, facts_revision INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_guidance_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS product_intent_matches (
    product_id INT NOT NULL, intent_id INT NOT NULL,
    explanation VARCHAR(240) NOT NULL, sort_order INT NOT NULL DEFAULT 0,
    approved_at TIMESTAMP NULL DEFAULT NULL, approved_by INT NULL,
    approved_intent_revision INT NULL, approved_facts_sha256 CHAR(64) NULL, approved_facts_revision INT NULL,
    PRIMARY KEY (product_id, intent_id), INDEX idx_guidance_intent (intent_id, sort_order),
    CONSTRAINT fk_match_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    CONSTRAINT fk_match_intent FOREIGN KEY (intent_id) REFERENCES shopping_intents(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  for (const [table, column] of [['product_guidance_revisions','facts_revision'],['product_intent_matches','approved_facts_revision']]) {
    const [found] = await connection.execute('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?', [table,column]);
    if (!found.length) await connection.query(`ALTER TABLE ${table} ADD COLUMN ${column} INT NULL DEFAULT 0`);
  }
}

export function productFactsHash(product, photos) {
  const fields = [product.name, product.category, product.description, product.price_cents,
    product.price_label, product.image, product.photo_alt,
    photos.map(photo => [photo.url, photo.alt])];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

const publiclyEligible = product => Boolean(product.active) && product.price_cents != null &&
  product.stock_status !== 'unavailable' && product.stock_quantity != null &&
  Number(product.stock_quantity) - Number(product.reserved_quantity || 0) > 0 &&
  !needsProductFactCheck(product) && !needsFreshPackPhoto(product);

const intentShape = row => ({ id: Number(row.id), slug: row.slug, label: row.label, intro: row.intro,
  sortOrder: Number(row.sort_order), active: Boolean(row.active), revision: Number(row.revision), wordingRevision: Number(row.wording_revision) });
const matchShape = (row, product, photos, intent) => {
  const approved = Boolean(row.approved_at && intent && intent.active &&
    Number(row.approved_intent_revision) === Number(intent.wordingRevision) &&
    Number(row.approved_facts_revision) === Number(product.facts_revision || 0) &&
    row.approved_facts_sha256 === productFactsHash(product, photos));
  return { intentId: Number(row.intent_id), explanation: row.explanation, sortOrder: Number(row.sort_order),
    approved, requestedApproval: Boolean(row.approved_at), needsReview: Boolean(row.approved_at) && !approved };
};

export async function listGuidanceIntents(db, activeOnly = false) {
  const [rows] = await db.query(`SELECT * FROM shopping_intents ${activeOnly ? 'WHERE active=1' : ''} ORDER BY sort_order,id`);
  return rows.map(intentShape);
}

export async function getProductGuidance(db, productId) {
  const [[product]] = await db.execute(`SELECT p.*, ${reservedStockSql} AS reserved_quantity FROM products p WHERE p.id=?`, [productId]);
  if (!product) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
  const extras = await extraProductImages(db);
  const photos = productImages(product, extras);
  const [revisions] = await db.execute('SELECT revision,facts_revision FROM product_guidance_revisions WHERE product_id=?', [productId]);
  product.facts_revision = revisions[0]?.facts_revision || 0;
  const [matches] = await db.execute('SELECT * FROM product_intent_matches WHERE product_id=? ORDER BY sort_order,intent_id', [productId]);
  const [intentRows] = await db.query('SELECT * FROM shopping_intents ORDER BY sort_order,id');
  const intents = intentRows.map(intentShape);
  const byId = new Map(intents.map(item => [item.id, item]));
  return { productId, revision: Number(revisions[0]?.revision || 0), intents, publicEligible: publiclyEligible(product),
    matches: matches.map(row => matchShape(row, product, photos, byId.get(Number(row.intent_id)))) };
}

export function intentInput(input) {
  const slug = string(input.slug, 'Shopping need identifier', 40).toLowerCase();
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(slug)) throw bad('Use a short identifier with letters, numbers or hyphens.');
  const label = string(input.label, 'Shopping need label', 80);
  if (label.length < 2) throw bad('Use at least two characters for the label.');
  return { slug, label, intro: string(input.intro || '', 'Introduction', 240, false),
    sortOrder: integer(input.sortOrder ?? 0, 'Order', -10000, 10000), active: input.active === true };
}

export function guidanceInput(input) {
  const expectedRevision = integer(input.expectedRevision, 'Saved guidance revision', 0, 1000000000);
  if (!Array.isArray(input.matches) || input.matches.length > 20) throw bad('Choose up to 20 shopping needs.');
  const matches = input.matches.map(item => ({ intentId: integer(item.intentId, 'Shopping need', 1, 1000000),
    explanation: string(item.explanation, 'Explanation', 240),
    sortOrder: integer(item.sortOrder ?? 0, 'Order', -10000, 10000), approve: item.approve === true }));
  if (new Set(matches.map(item => item.intentId)).size !== matches.length) throw bad('Choose each shopping need once.');
  return { expectedRevision, matches };
}

export async function saveProductGuidance(connection, productId, input, actorId) {
  const { expectedRevision, matches } = guidanceInput(input);
  const [[product]] = await connection.execute('SELECT * FROM products WHERE id=? FOR UPDATE', [productId]);
  if (!product) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
  // The product lock serializes first saves even before the revision row exists.
  await connection.execute('INSERT IGNORE INTO product_guidance_revisions (product_id,revision) VALUES (?,0)', [productId]);
  const [[revision]] = await connection.execute('SELECT revision,facts_revision FROM product_guidance_revisions WHERE product_id=? FOR UPDATE', [productId]);
  if (Number(revision.revision) !== expectedRevision) throw new HttpError(409, 'GUIDANCE_STALE', 'Guidance changed since you opened it. Check the saved version before saving again.', { revision: Number(revision.revision) });
  const [intentRows] = matches.length ? await connection.query(`SELECT * FROM shopping_intents WHERE id IN (${matches.map(() => '?').join(',')}) FOR UPDATE`, matches.map(item => item.intentId)) : [[]];
  if (intentRows.length !== matches.length) throw bad('Choose saved shopping needs.');
  const intents = new Map(intentRows.map(row => [Number(row.id), row]));
  const photos = productImages(product, await extraProductImages(connection));
  const factsHash = productFactsHash(product, photos);
  await connection.execute('DELETE FROM product_intent_matches WHERE product_id=?', [productId]);
  for (const match of matches) {
    const intent = intents.get(match.intentId);
    if (match.approve && !intent.active) throw bad('Activate the shopping need before approving an explanation.');
    await connection.execute(`INSERT INTO product_intent_matches
      (product_id,intent_id,explanation,sort_order,approved_at,approved_by,approved_intent_revision,approved_facts_sha256,approved_facts_revision)
      VALUES (?,?,?,?,${match.approve ? 'UTC_TIMESTAMP()' : 'NULL'},?,?,?,?)`,
    [productId, match.intentId, match.explanation, match.sortOrder,
      match.approve ? actorId : null, match.approve ? intent.wording_revision : null, match.approve ? factsHash : null,
      match.approve ? revision.facts_revision : null]);
  }
  await connection.execute('UPDATE product_guidance_revisions SET revision=revision+1 WHERE product_id=?', [productId]);
  return { productId, revision: expectedRevision + 1, matches: matches.map(item => ({ ...item, approved: item.approve })) };
}

export async function publicGuidance(db, products) {
  const intents = await listGuidanceIntents(db, true);
  if (!intents.length || !products.length) return { intents: [], byProduct: new Map() };
  const [rows] = await db.query(`SELECT m.*, i.active AS intent_active, i.wording_revision AS intent_revision, r.facts_revision AS current_facts_revision
    FROM product_intent_matches m JOIN shopping_intents i ON i.id=m.intent_id
    JOIN products p ON p.id=m.product_id JOIN product_guidance_revisions r ON r.product_id=p.id WHERE i.active=1 AND p.active=1
    ORDER BY m.sort_order,m.product_id`);
  const extras = await extraProductImages(db);
  const byRaw = new Map(products.map(row => [Number(row.id), row]));
  const byProduct = new Map();
  for (const row of rows) {
    const product = byRaw.get(Number(row.product_id));
    if (!product || !row.approved_at || Number(row.approved_intent_revision) !== Number(row.intent_revision) ||
      Number(row.approved_facts_revision) !== Number(row.current_facts_revision) ||
      row.approved_facts_sha256 !== productFactsHash(product, productImages(product, extras)) ||
      !publiclyEligible(product)) continue;
    if (!byProduct.has(Number(row.product_id))) byProduct.set(Number(row.product_id), []);
    byProduct.get(Number(row.product_id)).push({ intentId: Number(row.intent_id), explanation: row.explanation });
  }
  return { intents, byProduct };
}
