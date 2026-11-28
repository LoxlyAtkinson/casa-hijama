import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_enquiry_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const admin = await mysql.createConnection({ host, port, user: 'root', password });
await admin.query(`CREATE DATABASE \`${database}\``);
const appPort = Number(process.env.TEST_APP_PORT || 4189);
const base = `http://127.0.0.1:${appPort}`;
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password },
  stdio: 'ignore',
});
async function post(payload, expected = 201) {
  const response = await fetch(base + '/api/enquiries', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(payload),
  });
  const result = await response.json();
  assert.equal(response.status, expected, JSON.stringify(result));
  return result;
}
try {
  let ready = false;
  for (let n = 0; n < 40; n++) {
    try { const response = await fetch(base + '/api/health'); if (response.ok) { ready = true; break; } } catch { /* Startup. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Local test server did not start');
  const input = { requestId: randomUUID(), name: 'Enquiry Guest', email: 'guest@example.com', phone: '0712345678',
    category: 'consultation', message: 'Please explain the appointment process.', consent: true };
  const first = (await post(input)).data;
  assert.match(first.reference, /^CHE-\d+$/);
  assert.equal(first.status, 'NEW');
  const url = new URL(first.whatsappUrl);
  assert.equal(url.hostname, 'wa.me');
  assert.match(url.searchParams.get('text'), /Enquiry Guest/);
  assert.match(url.searchParams.get('text'), /guest@example.com/);
  assert.match(url.searchParams.get('text'), /Treatment consultation/);
  assert.equal((await post(input)).data.id, first.id);
  const replay = (await post({ ...input, name: 'Edited Guest', category: 'products', message: 'Edited after a lost response.' })).data;
  assert.equal(replay.id, first.id);
  assert.deepEqual(replay.savedContact, { name: input.name, email: input.email, phone: input.phone });
  assert.equal(replay.savedCategory, input.category);
  assert.equal(replay.savedMessage, input.message);
  assert.match(new URL(replay.whatsappUrl).searchParams.get('text'), /Enquiry Guest/);
  assert.doesNotMatch(new URL(replay.whatsappUrl).searchParams.get('text'), /Edited Guest/);
  const db = await mysql.createConnection({ host, port, user: 'root', password, database });
  try {
    const [rows] = await db.execute('SELECT * FROM enquiries');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].customer_email, input.email);
    assert.equal(rows[0].category, input.category);
    assert.equal(rows[0].status, 'NEW');
  } finally { await db.end(); }
  await post({ ...input, requestId: randomUUID(), consent: false }, 400);
  await post({ ...input, requestId: randomUUID(), email: 'bad-email' }, 400);
  await post({ ...input, requestId: randomUUID(), category: 'unsupported' }, 400);
  console.log('Casa WhatsApp enquiry integration: saved lead, prefilled URL, idempotency, and validation passed');
} finally {
  child.kill();
  await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await admin.end();
}
