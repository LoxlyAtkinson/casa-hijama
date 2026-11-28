import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!password || !['127.0.0.1', 'localhost'].includes(host)) throw new Error('Set TEST_DB_PASSWORD for isolated local MySQL.');
const port = Number(process.env.TEST_DB_PORT || 3307);
const database = `casa_first_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const root = await mysql.createConnection({ host, port, user: 'root', password });
await root.query(`CREATE DATABASE \`${database}\``);
const appPort = Number(process.env.TEST_APP_PORT || 4194);
const base = `http://127.0.0.1:${appPort}`;
const setupToken = randomBytes(32).toString('hex');
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../..', import.meta.url),
  env: { ...process.env, PORT: String(appPort), DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: 'root', DB_PASSWORD: password, CMS_SETUP_TOKEN: setupToken },
  stdio: 'ignore',
});
let session = {};
async function call(path, method = 'GET', data, expected = 200) {
  const headers = { Accept: 'application/json' };
  if (data !== undefined) { headers['Content-Type'] = 'application/json'; headers.Origin = base; }
  if (session.cookie) headers.Cookie = session.cookie;
  if (session.csrf) headers['X-CSRF-Token'] = session.csrf;
  const response = await fetch(base + path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
  const payload = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(payload)}`);
  return { response, payload };
}
try {
  let ready = false;
  for (let n = 0; n < 40; n++) {
    try { const result = await fetch(base + '/api/health').then(response => response.json()); if (result.data.database === 'ready') { ready = true; break; } } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Local test database did not start');
  assert.equal((await call('/api/admin/bootstrap-status')).payload.data.available, true);
  await call('/api/admin/bootstrap', 'POST', { setupToken, email: 'owner@example.test', displayName: 'Owner', password: 'TemporarySecret123!' }, 201);
  assert.equal((await call('/api/admin/bootstrap-status')).payload.data.available, false);
  const login = await call('/api/admin/login', 'POST', { email: 'owner@example.test', password: 'TemporarySecret123!', expectedRole: 'SUPER_ADMIN' });
  session = { cookie: login.response.headers.get('set-cookie').split(';')[0], csrf: login.payload.data.csrfToken };
  assert.equal(login.payload.data.admin.mustChangePassword, true);
  await call('/api/admin/dashboard', 'GET', undefined, 403);
  await call('/api/admin/users', 'GET', undefined, 403);
  await call('/api/admin/change-password', 'POST', { currentPassword: 'TemporarySecret123!', newPassword: 'PermanentSecret123!' });
  await call('/api/admin/me', 'GET', undefined, 401);
  session = {};
  await call('/api/admin/login', 'POST', { email: 'owner@example.test', password: 'TemporarySecret123!', expectedRole: 'SUPER_ADMIN' }, 401);
  const again = await call('/api/admin/login', 'POST', { email: 'owner@example.test', password: 'PermanentSecret123!', expectedRole: 'SUPER_ADMIN' });
  session = { cookie: again.response.headers.get('set-cookie').split(';')[0], csrf: again.payload.data.csrfToken };
  assert.equal(again.payload.data.admin.mustChangePassword, false);
  await call('/api/admin/dashboard');
  console.log('First Super Admin login: setup, forced change, old credential revocation and workspace access passed.');
} finally {
  child.kill();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
