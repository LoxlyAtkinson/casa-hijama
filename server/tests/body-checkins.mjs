import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { passwordHash } from '../api-utils.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_body_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const admin = await mysql.createConnection({ host, port, user: 'root', password });
await admin.query(`CREATE DATABASE \`${database}\``);
const appPort = Number(process.env.TEST_APP_PORT || 4188);
const base = `http://127.0.0.1:${appPort}`;
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database,
    DB_USER: 'root', DB_PASSWORD: password, CMS_BOOTSTRAP_EMAIL: 'body@casahijama.local',
    CMS_BOOTSTRAP_PASSWORD_HASH: passwordHash('BodyTest12345!') },
  stdio: 'ignore',
});
let cookie = '';
let csrf = '';
async function call(path, method = 'GET', payload, expected = 200, auth = false, token = csrf) {
  const headers = { Accept: 'application/json' };
  if (payload !== undefined) { headers['Content-Type'] = 'application/json'; headers.Origin = base; }
  if (auth) { headers.Cookie = cookie; if (token) headers['X-CSRF-Token'] = token; }
  const response = await fetch(base + path, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  return { response, result };
}
try {
  let ready = false;
  for (let n = 0; n < 80; n++) {
    try { const response = await fetch(base + '/api/health'); if (response.ok) { ready = true; break; } } catch { /* Startup. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Local test server did not start');
  const input = {
    requestId: randomUUID(), region: 'lower_back',
    answers: { duration: '1–4 weeks', symptoms: 'Aches or stiffness', goal: 'Speak with a therapist first', safety: 'Unsure / prefer not to say' },
    firstName: 'Test', surname: 'Visitor', email: 'visitor@example.com', phone: '0712345678', consentHealth: true,
  };
  await call('/api/body-checkins', 'POST', { ...input, consentHealth: false }, 400);
  await call('/api/body-checkins', 'POST', { ...input, region: 'head' }, 400);
  await call('/api/admin/body-checkins', 'GET', undefined, 401);
  const first = (await call('/api/body-checkins', 'POST', input, 201)).result.data;
  assert.match(first.reference, /^CHC-\d+$/);
  assert.equal(first.status, 'NEW');
  const sameReplay = (await call('/api/body-checkins', 'POST', input, 201)).result.data;
  assert.equal(sameReplay.reference, first.reference);
  assert.equal(sameReplay.repeated, true);
  assert.equal(sameReplay.changesNotSaved, false);
  const changedReplay = (await call('/api/body-checkins', 'POST', {
    ...input, firstName: 'Edited', answers: { ...input.answers, goal: 'Understand my options' },
  }, 201)).result.data;
  assert.equal(changedReplay.reference, first.reference);
  assert.equal(changedReplay.changesNotSaved, true);
  const db = await mysql.createConnection({ host, port, user: 'root', password, database });
  try {
    const [rows] = await db.execute('SELECT * FROM body_checkins');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].region, input.region);
    assert.equal(rows[0].safety, input.answers.safety);
    assert(rows[0].consent_health_at);
  } finally { await db.end(); }
  const login = await call('/api/admin/login', 'POST', { email: 'body@casahijama.local', password: 'BodyTest12345!' });
  cookie = login.response.headers.get('set-cookie').split(';')[0];
  csrf = login.result.data.csrfToken;
  const list = (await call('/api/admin/body-checkins', 'GET', undefined, 200, true)).result.data.checkins;
  assert.equal(list.length, 1);
  assert.equal(list[0].answers.goal, input.answers.goal);
  assert.equal(list[0].email, input.email);
  await call(`/api/admin/body-checkins/${first.id}`, 'PATCH', { status: 'CONTACTED' }, 403, true, '');
  const updated = (await call(`/api/admin/body-checkins/${first.id}`, 'PATCH', { status: 'CONTACTED' }, 200, true)).result.data;
  assert.equal(updated.status, 'CONTACTED');
  await call(`/api/admin/body-checkins/${first.id}`, 'PATCH', { status: 'DIAGNOSED' }, 400, true);
  console.log('Casa body check-in integration: consent, options, persistence, idempotency, private admin access and CSRF passed');
} finally {
  child.kill();
  await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await admin.end();
}
