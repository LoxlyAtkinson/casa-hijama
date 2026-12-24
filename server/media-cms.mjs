import { createHash } from 'node:crypto';
import { bad, HttpError, string } from './api-utils.mjs';
import { recordAdminAudit } from './operations.mjs';

const maxImageBytes = 1_500_000;
const maxUploadBodyBytes = 2_100_000;
const maxPixels = 12_000_000;
const maxDimension = 5000;
const maxLibraryBytes = 80_000_000;
const maxLibraryItems = 250;
export const maxProductPhotos = 5;
const mediaPathPattern = /^\/api\/media\/([1-9]\d{0,14})\/([a-f0-9]{64})\.webp$/;
const allowedChunks = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH']);

export function mediaPath(id, sha256) { return `/api/media/${id}/${sha256}.webp`; }
export function mediaPathParts(path) {
  const match = mediaPathPattern.exec(String(path || ''));
  return match ? { id: Number(match[1]), sha256: match[2] } : null;
}

function dimensions(bytes) {
  if (bytes.length < 32 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP'
    || bytes.readUInt32LE(4) + 8 !== bytes.length) throw bad('Choose a valid still WebP image.');
  let offset = 12;
  let width;
  let height;
  let imageChunks = 0;
  while (offset + 8 <= bytes.length) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + length;
    if (!allowedChunks.has(type) || end > bytes.length || length > maxImageBytes) throw bad('Only still WebP images without embedded metadata are accepted.');
    if (type === 'VP8X') {
      if (length !== 10 || (bytes[start] & 0x2e)) throw bad('WebP with animation or embedded metadata is not accepted.');
      width = 1 + bytes.readUIntLE(start + 4, 3);
      height = 1 + bytes.readUIntLE(start + 7, 3);
    } else if (type === 'VP8 ') {
      if (length < 10 || bytes[start + 3] !== 0x9d || bytes[start + 4] !== 0x01 || bytes[start + 5] !== 0x2a) throw bad('Malformed WebP image data.');
      const frameWidth = bytes.readUInt16LE(start + 6) & 0x3fff;
      const frameHeight = bytes.readUInt16LE(start + 8) & 0x3fff;
      if (width && (width !== frameWidth || height !== frameHeight)) throw bad('WebP dimensions do not match image data.');
      width = frameWidth; height = frameHeight; imageChunks += 1;
    } else if (type === 'VP8L') {
      if (length < 5 || bytes[start] !== 0x2f) throw bad('Malformed lossless WebP image data.');
      const packed = bytes.readUInt32LE(start + 1);
      const frameWidth = (packed & 0x3fff) + 1;
      const frameHeight = ((packed >>> 14) & 0x3fff) + 1;
      if (width && (width !== frameWidth || height !== frameHeight)) throw bad('WebP dimensions do not match image data.');
      width = frameWidth; height = frameHeight; imageChunks += 1;
    }
    offset = end + (length % 2);
  }
  if (offset !== bytes.length || imageChunks !== 1 || !width || !height || width > maxDimension || height > maxDimension || width * height > maxPixels) {
    throw bad('Choose a still image no larger than 5000 pixels per side and 12 megapixels.');
  }
  return { width, height };
}

export function validateMediaUpload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Choose an image to upload.');
  const name = string(input.name, 'Image name', 140);
  const alt = string(input.alt, 'Image description', 160);
  if (input.mimeType !== 'image/webp') throw bad('The image must be normalized to WebP before upload.');
  const encoded = input.dataBase64;
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxImageBytes * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw bad('Choose an image under 1.5 MB.');
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || bytes.length > maxImageBytes || bytes.toString('base64') !== encoded) throw bad('Choose a valid image under 1.5 MB.');
  const { width, height } = dimensions(bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { name, alt, width, height, bytes: bytes.length, sha256, dataBase64: encoded };
}

export async function readMediaUploadBody(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'JSON_REQUIRED', 'Send image upload JSON.');
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxUploadBodyBytes) throw new HttpError(413, 'IMAGE_TOO_LARGE', 'Choose an image under 1.5 MB after conversion.');
    chunks.push(chunk);
  }
  let input;
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw bad('The image upload could not be read.'); }
  return validateMediaUpload(input);
}

export async function ensureMediaSchema(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS site_media (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(140) NOT NULL,
    alt_text VARCHAR(160) NOT NULL,
    mime_type VARCHAR(20) NOT NULL DEFAULT 'image/webp',
    width INT NOT NULL,
    height INT NOT NULL,
    bytes INT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    data_base64 LONGTEXT NOT NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_media_created (id, created_at)
  ) ENGINE=InnoDB`);
  // products.image and photo_alt stay the main photo; this table adds the order and the other photos.
  await connection.query(`CREATE TABLE IF NOT EXISTS product_images (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_id INT NOT NULL,
    media_path VARCHAR(255) NOT NULL,
    alt_text VARCHAR(160) NOT NULL,
    sort_order SMALLINT NOT NULL,
    is_main TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_product_images_order (product_id, sort_order),
    CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
}

export async function listMedia(db) {
  const [rows] = await db.query(`SELECT id,name,alt_text,width,height,bytes,sha256,created_at FROM site_media ORDER BY id DESC LIMIT 250`);
  const [[used]] = await db.query('SELECT COUNT(*) AS items, COALESCE(SUM(bytes),0) AS bytes FROM site_media');
  return { images: rows.map(row => ({ id: Number(row.id), name: row.name, alt: row.alt_text, width: row.width, height: row.height,
    bytes: row.bytes, url: mediaPath(row.id, row.sha256), createdAt: row.created_at })),
  usage: { items: Number(used.items), maxItems: maxLibraryItems, bytes: Number(used.bytes), maxBytes: maxLibraryBytes } };
}

// The gallery table is absent on inspection-only restored copies, which skip schema setup.
const withoutGallery = error => { if (error.code !== 'ER_NO_SUCH_TABLE') throw error; return [[]]; };

// The main photo stays on the product row. This returns the others in order, by product,
// leaving out any whose uploaded file is no longer in the library.
export async function extraProductImages(db) {
  const [rows] = await db.query(`SELECT i.product_id,i.media_path,i.alt_text FROM product_images i
    LEFT JOIN site_media m ON m.id=CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(i.media_path,'/',4),'/',-1) AS UNSIGNED)
    WHERE i.is_main=0 AND (i.media_path NOT LIKE '/api/media/%' OR m.id IS NOT NULL)
    ORDER BY i.product_id,i.sort_order`).catch(withoutGallery);
  const extras = new Map();
  for (const row of rows) {
    if (!extras.has(row.product_id)) extras.set(row.product_id, []);
    extras.get(row.product_id).push({ url: row.media_path, alt: row.alt_text, main: false });
  }
  return extras;
}

export function productImages(row, extras) {
  return [{ url: row.image, alt: row.photo_alt || row.name, main: true },
    ...(extras.get(row.id) || []).filter(item => item.url !== row.image)];
}

export async function saveProductImages(connection, productId, images) {
  await connection.execute('DELETE FROM product_images WHERE product_id=?', [productId]);
  await connection.query('INSERT INTO product_images (product_id,media_path,alt_text,sort_order,is_main) VALUES ?',
    [images.map((item, index) => [productId, item.url, item.alt, index, item.main ? 1 : 0])]);
}

export async function saveMedia(db, image, actor) {
  const connection = await db.getConnection();
  let locked = false;
  try {
    // A named MySQL lock protects the aggregate quota even when the table is empty.
    const [[quotaLock]] = await connection.query("SELECT GET_LOCK('casa_site_media_quota',5) AS acquired");
    if (Number(quotaLock.acquired) !== 1) throw new HttpError(503, 'MEDIA_BUSY', 'The media library is busy. Try again shortly.');
    locked = true;
    await connection.beginTransaction();
    const [[usage]] = await connection.query('SELECT COUNT(*) AS count, COALESCE(SUM(bytes),0) AS bytes FROM site_media');
    if (Number(usage.count) >= maxLibraryItems || Number(usage.bytes) + image.bytes > maxLibraryBytes) {
      throw new HttpError(409, 'MEDIA_LIBRARY_FULL', 'The media library is full. Delete an unused image here or choose an existing one. Images used by saved versions cannot be deleted.');
    }
    const [result] = await connection.execute(`INSERT INTO site_media
      (name,alt_text,mime_type,width,height,bytes,sha256,data_base64,created_by) VALUES (?,?,?,?,?,?,?,?,?)`,
    [image.name, image.alt, 'image/webp', image.width, image.height, image.bytes, image.sha256, image.dataBase64, actor.id]);
    await recordAdminAudit(connection, { actor, action: 'MEDIA_UPLOADED', subjectType: 'SITE_MEDIA', subjectId: result.insertId });
    await connection.commit();
    return { id: Number(result.insertId), url: mediaPath(result.insertId, image.sha256), name: image.name, alt: image.alt,
      width: image.width, height: image.height, bytes: image.bytes };
  } catch (error) { await connection.rollback(); throw error; }
  finally {
    if (locked) await connection.query("SELECT RELEASE_LOCK('casa_site_media_quota')").catch(() => {});
    connection.release();
  }
}

function referencesPath(value, path) {
  if (value === path) return true;
  if (Array.isArray(value)) return value.some(item => referencesPath(item, path));
  return value !== null && typeof value === 'object' && Object.values(value).some(item => referencesPath(item, path));
}

function parsedReference(value) {
  try { return JSON.parse(value); }
  catch { throw new HttpError(409, 'MEDIA_REFERENCE_UNKNOWN', 'The saved content could not be checked. Nothing was deleted. Ask the site administrator to inspect the content data.'); }
}

export async function deleteUnusedMedia(db, id, actor) {
  const connection = await db.getConnection();
  let locked = false;
  try {
    const [[quotaLock]] = await connection.query("SELECT GET_LOCK('casa_site_media_quota',5) AS acquired");
    if (Number(quotaLock.acquired) !== 1) throw new HttpError(503, 'MEDIA_BUSY', 'The media library is busy. Try again shortly.');
    locked = true;
    await connection.beginTransaction();
    const [[media]] = await connection.execute('SELECT id,sha256 FROM site_media WHERE id=? FOR UPDATE', [id]);
    if (!media) throw new HttpError(404, 'MEDIA_NOT_FOUND', 'That image is no longer in the library. Refresh the editor.');
    const path = mediaPath(media.id, media.sha256);
    // Content writes lock the draft before the latest version. Taking the same
    // locks here prevents a concurrent save/publish from racing this check.
    const [drafts] = await connection.query('SELECT draft_json FROM site_content_drafts ORDER BY id FOR UPDATE');
    const [versions] = await connection.query('SELECT snapshot_json FROM site_content_versions ORDER BY id FOR UPDATE');
    const [settings] = await connection.query('SELECT setting_value FROM site_settings ORDER BY setting_key FOR UPDATE');
    const [products] = await connection.query('SELECT image FROM products ORDER BY id FOR UPDATE');
    const [gallery] = await connection.query('SELECT media_path AS image FROM product_images ORDER BY id FOR UPDATE').catch(withoutGallery);
    if (drafts.some(row => referencesPath(parsedReference(row.draft_json), path))
      || versions.some(row => referencesPath(parsedReference(row.snapshot_json), path))
      || settings.some(row => referencesPath(parsedReference(row.setting_value), path))
      || [...products, ...gallery].some(row => row.image === path)) {
      throw new HttpError(409, 'MEDIA_IN_USE', 'This image is used by saved content, an earlier version, a site setting or a product. Choose another image there before removing it.');
    }
    await connection.execute('DELETE FROM site_media WHERE id=?', [id]);
    await recordAdminAudit(connection, { actor, action: 'MEDIA_DELETED', subjectType: 'SITE_MEDIA', subjectId: id, details: { reason: 'Unused image removed' } });
    await connection.commit();
    return { id, deleted: true };
  } catch (error) { await connection.rollback(); throw error; }
  finally {
    if (locked) await connection.query("SELECT RELEASE_LOCK('casa_site_media_quota')").catch(() => {});
    connection.release();
  }
}

export async function assertMediaReference(db, path) {
  const parts = mediaPathParts(path);
  if (!parts) throw bad('Choose a saved image from the Casa media library.');
  const [[row]] = await db.execute('SELECT sha256 FROM site_media WHERE id=?', [parts.id]);
  if (!row || row.sha256 !== parts.sha256) throw bad('That image is missing from the Casa media library. Choose another image.');
}

export async function serveMedia(db, request, response, path) {
  const parts = mediaPathParts(path);
  if (!parts || !['GET', 'HEAD'].includes(request.method)) throw new HttpError(404, 'NOT_FOUND', 'Image not found.');
  const [[row]] = await db.execute('SELECT mime_type,sha256,bytes,data_base64 FROM site_media WHERE id=?', [parts.id]);
  if (!row || row.sha256 !== parts.sha256 || row.mime_type !== 'image/webp') throw new HttpError(404, 'NOT_FOUND', 'Image not found.');
  const bytes = Buffer.from(row.data_base64, 'base64');
  if (bytes.length !== Number(row.bytes) || createHash('sha256').update(bytes).digest('hex') !== row.sha256) {
    throw new HttpError(503, 'IMAGE_INTEGRITY', 'This image is temporarily unavailable.');
  }
  const headers = { 'Content-Type': 'image/webp', 'Content-Length': String(row.bytes),
    'Cache-Control': 'public, max-age=31536000, immutable', ETag: `"${row.sha256}"`,
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" };
  if (request.headers['if-none-match'] === headers.ETag) { response.writeHead(304, { ...headers, 'Content-Length': '0' }).end(); return; }
  response.writeHead(200, headers);
  if (request.method === 'HEAD') { response.end(); return; }
  response.end(bytes);
}
