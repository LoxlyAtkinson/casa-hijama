import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { version, statements } from './migrations/001-init.mjs';

const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const required = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
let pool;
let initialization;

export function databaseConfigured() {
  return required.every(key => Boolean(process.env[key]));
}

export function getPool() {
  if (!databaseConfigured()) return null;
  if (!pool) pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 20,
    dateStrings: true,
    charset: 'utf8mb4',
    multipleStatements: false,
  });
  return pool;
}

export async function readyDb() {
  const db = getPool();
  if (!db) return null;
  if (!initialization) initialization = initialize(db).catch(error => {
    initialization = undefined;
    throw error;
  });
  await initialization;
  return db;
}

async function initialize(db) {
  const connection = await db.getConnection();
  try {
    const [[lock]] = await connection.query('SELECT GET_LOCK(?, 15) AS acquired', ['casa_cms_schema']);
    if (lock.acquired !== 1) throw new Error('Could not acquire Casa CMS schema lock');
    for (const sql of statements) await connection.query(sql);
    const [existing] = await connection.query('SELECT version FROM schema_migrations WHERE version = ?', [version]);
    if (!existing.length) await connection.query('INSERT INTO schema_migrations (version) VALUES (?)', [version]);
    await seed(connection);
    await bootstrapAdmin(connection);
  } finally {
    try { await connection.query('SELECT RELEASE_LOCK(?)', ['casa_cms_schema']); } catch { /* Connection may have failed. */ }
    connection.release();
  }
}

async function seed(connection) {
  const products = JSON.parse(await readFile(resolve(base, 'products.json'), 'utf8'));
  for (const product of products) {
    const image = `/assets/product-${product.id}.${[24, 25].includes(product.id) ? 'png' : 'jpg'}`;
    await connection.execute(`INSERT INTO products
      (id, name, category, description, price_cents, price_label, image, active, featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON DUPLICATE KEY UPDATE id = id`, [product.id, product.name, product.cat, product.desc, product.price == null ? null : Math.round(product.price * 100), product.priceLabel, image, product.featured ? 1 : 0]);
  }
  for (const [id, name, duration] of [[1, 'Wet Cupping / Hijama', 75], [2, 'Dry Cupping', 60], [3, 'Massage', 60], [4, 'Hijama + Massage', 90]]) {
    await connection.execute('INSERT INTO services (id, name, duration_minutes, buffer_minutes, sort_order) VALUES (?, ?, ?, 15, ?) ON DUPLICATE KEY UPDATE id = id', [id, name, duration, id]);
  }
  for (const [id, name] of [[1, 'Female therapist'], [2, 'Male therapist']]) {
    await connection.execute('INSERT INTO therapists (id, name, sort_order) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id = id', [id, name, id]);
  }
  const defaults = {
    whatsapp_phone: '27838738292',
    booking_enabled: false,
    opening_hours: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] },
    home_hero_title: 'Feel at home.',
    home_hero_body: 'Thoughtful cupping and massage therapy. A space to pause, reconnect, and begin again.',
    shop_intro: 'Explore the collection, then ask our team about availability via WhatsApp.',
    team_title: 'The people | you talk to.',
    team_body: 'From your first question to the time you visit, a real conversation helps you feel at ease. Casa Hijama will help you choose a treatment and confirm the details with you.',
    team_caption_1: 'A first question',
    team_caption_2: 'Finding your fit',
    team_caption_3: 'A private welcome',
    team_caption_4: 'Your treatment',
    team_caption_5: 'A thoughtful follow-up',
  };
  for (const [key, value] of Object.entries(defaults)) {
    await connection.execute('INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_key = setting_key', [key, JSON.stringify(value)]);
  }
}

async function bootstrapAdmin(connection) {
  const email = process.env.CMS_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const hash = process.env.CMS_BOOTSTRAP_PASSWORD_HASH?.trim();
  if (!email || !hash || !/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash)) return;
  const [rows] = await connection.execute('SELECT id FROM admin_users LIMIT 1');
  if (rows.length) return;
  await connection.execute('INSERT INTO admin_users (email, password_hash, display_name) VALUES (?, ?, ?)', [email, hash, 'Casa Hijama Admin']);
}

export async function settings(db) {
  const [rows] = await db.query('SELECT setting_key, setting_value FROM site_settings');
  return Object.fromEntries(rows.map(row => {
    try { return [row.setting_key, JSON.parse(row.setting_value)]; }
    catch { return [row.setting_key, row.setting_value]; }
  }));
}
