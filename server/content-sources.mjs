import { createHash } from 'node:crypto';
import { defaultBusinessProfile } from './business-profile.mjs';
import { extraProductImages } from './media-cms.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Source writers and content publication take this lock before changing public
// information. It serializes an independent edit with the publish comparison
// without changing the booking service-facts revision for catalogue edits.
export async function lockContentSourceReview(connection) {
  await connection.query('SELECT id FROM site_content_drafts WHERE id=1 FOR UPDATE');
}

// These are public-content inputs, not customer records. A digest rather than
// TIMESTAMP(0) catches two staff edits made within the same second.
export async function contentSourceSnapshot(db) {
  const [[profile]] = await db.execute("SELECT setting_value,updated_at FROM site_settings WHERE setting_key='business_profile'");
  const [[facts]] = await db.query('SELECT revision,updated_at FROM public_fact_revision WHERE id=1');
  const [categories] = await db.query(`SELECT slug,label,description,sort_order,active
    FROM product_categories ORDER BY slug`);
  const [products] = await db.query(`SELECT id,name,category,description,price_cents,price_label,image,photo_alt,
    active,featured FROM products ORDER BY id`);
  // Only extra photos are added: a catalogue without them keeps the version saved drafts were reviewed against.
  const gallery = [...await extraProductImages(db)];
  const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg',
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [offers] = await db.execute(`SELECT id,service_id,version,effective_from,effective_to FROM service_offers
    WHERE active=1 AND (effective_from IS NULL OR effective_from<=?)
    AND (effective_to IS NULL OR effective_to>=?) ORDER BY service_id,version DESC`, [businessDate,businessDate]);
  const [claims] = await db.execute(`SELECT slot_key,proposal_id,effective_from,effective_to FROM published_fact_text
    WHERE (effective_from IS NULL OR effective_from<=?) AND (effective_to IS NULL OR effective_to>=?) ORDER BY slot_key`,
    [businessDate,businessDate]);
  return {
    observedAt: new Date().toISOString(),
    businessProfile: { version: digest(profile?.setting_value ?? defaultBusinessProfile), updatedAt: profile?.updated_at ?? null },
    serviceFacts: { version: `${facts?.revision ?? 0}:${digest({ offers, claims })}`, updatedAt: facts?.updated_at ?? null },
    catalogue: { version: digest({ products, categories, ...(gallery.length ? { gallery } : {}) }), productCount: products.length,
      categoryCount: categories.length },
  };
}

export const linkedSourceKeys = ['businessProfile', 'serviceFacts', 'catalogue'];
export function changedContentSources(reviewed, current) {
  if (!reviewed) return [...linkedSourceKeys];
  return linkedSourceKeys.filter(key => reviewed[key]?.version !== current[key]?.version);
}
