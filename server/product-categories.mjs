import { bad, HttpError, integer, string } from './api-utils.mjs';

const defaults = [
  ['supplements', 'Supplements'], ['oils', 'Oils'], ['skincare', 'Skincare'],
  ['tablets', 'Tablets'], ['soaps', 'Soaps'], ['zamzam', 'ZamZam'], ['equipment', 'Equipment'],
];

export async function ensureProductCategoriesSchema(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS product_categories (
    slug VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    label VARCHAR(80) NOT NULL,
    description VARCHAR(240) NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_product_categories_order (active, sort_order, slug)
  ) ENGINE=InnoDB`);
  const [columns] = await connection.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'photo_alt'`);
  if (!columns.length) await connection.query("ALTER TABLE products ADD COLUMN photo_alt VARCHAR(160) NOT NULL DEFAULT '' AFTER image");
  for (const [index, [slug, label]] of defaults.entries()) {
    await connection.execute(`INSERT INTO product_categories (slug,label,sort_order) VALUES (?,?,?)
      ON DUPLICATE KEY UPDATE slug=slug`, [slug, label, index * 10]);
  }
  const [existing] = await connection.query('SELECT DISTINCT category FROM products');
  for (const [index, row] of existing.entries()) {
    const slug = String(row.category || '');
    if (!/^[a-z][a-z0-9-]{1,39}$/.test(slug)) continue;
    await connection.execute(`INSERT INTO product_categories (slug,label,sort_order) VALUES (?,?,?)
      ON DUPLICATE KEY UPDATE slug=slug`, [slug, slug.replace(/(^|-)([a-z])/g, (_, space, char) => `${space ? ' ' : ''}${char.toUpperCase()}`), 100 + index * 10]);
  }
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', ['014-product-categories']);
}

export async function listProductCategories(db, includeInactive = false) {
  const [rows] = await db.query(`SELECT c.slug, c.label, c.description, c.sort_order, c.active,
    (SELECT COUNT(*) FROM products p WHERE p.category = c.slug AND p.active = 1) AS public_count,
    (SELECT COUNT(*) FROM products p WHERE p.category = c.slug) AS product_count
    FROM product_categories c ${includeInactive ? '' : 'WHERE c.active = 1'} ORDER BY c.sort_order, c.label`);
  return rows.map(row => ({ slug: row.slug, label: row.label, description: row.description,
    sortOrder: Number(row.sort_order), active: Boolean(row.active),
    publicCount: Number(row.public_count), productCount: Number(row.product_count) }));
}

export function categorySlug(value) {
  const slug = string(value, 'Category identifier', 40);
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(slug)) throw bad('Use lowercase letters, numbers and hyphens for the category identifier.');
  return slug;
}

export function categoryDetails(input) {
  const label = string(input.label, 'Category name', 80);
  const description = string(input.description ?? '', 'Category description', 240, false);
  const sortOrder = integer(input.sortOrder ?? 0, 'Display order', 0, 10000);
  if (typeof input.active !== 'boolean') throw bad('Choose whether the category is shown.');
  return { label, description, sortOrder, active: input.active };
}

export async function assertProductCategory(connection, slug, previousSlug = '') {
  const [rows] = await connection.execute('SELECT active FROM product_categories WHERE slug=? FOR UPDATE', [categorySlug(slug)]);
  if (!rows.length) throw bad('Choose a saved product category.');
  if (!rows[0].active && slug !== previousSlug) throw bad('Choose a category that is currently shown.');
}

export async function assertCategoryMayHide(connection, slug) {
  const [[row]] = await connection.execute('SELECT COUNT(*) AS n FROM products WHERE category=? AND active=1', [slug]);
  if (Number(row.n)) throw new HttpError(409, 'CATEGORY_IN_USE', 'Move or hide visible products in this category before hiding the category.');
}
