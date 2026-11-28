import { execFileSync, spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, open, realpath, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Transform, Writable } from 'node:stream';
import { createGzip, createGunzip } from 'node:zlib';
import mysql from 'mysql2/promise';

const magic = Buffer.from('CASA-FULL-MYSQL-V1\n');
const headerLength = magic.length + 16 + 12;
const tagLength = 16;
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function clientEnvironment() {
  const allowed = new Set(['PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL']);
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
}

function mysqlClient(name) {
  const custom = process.env.CASA_MYSQL_CLIENT_DIR;
  if (custom && !isAbsolute(custom)) throw new Error('CASA_MYSQL_CLIENT_DIR must be an absolute path.');
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    ...(custom ? [join(custom, `${name}${suffix}`)] : []),
    ...(process.platform === 'win32' ? [join('C:\\Program Files\\MySQL\\MySQL Workbench 8.0 CE', `${name}.exe`)] : []),
    name,
  ];
  for (const candidate of candidates) {
    if (isAbsolute(candidate) && !existsSync(candidate)) continue;
    try {
      const version = execFileSync(candidate, ['--version'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
      if (/MySQL Community Server/i.test(version) && /\bVer (?:8|9|[1-9]\d)\./.test(version) && !/MariaDB/i.test(version)) return candidate;
    } catch { /* Try the next installed client. */ }
  }
  throw new Error(`A compatible MySQL 8 or newer ${name} client is required. MariaDB clients on PATH cannot authenticate with this MySQL 8 server.`);
}

function optionValue(value) {
  if (/[\r\n\0]/.test(value)) throw new Error('Database password contains unsupported control characters.');
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

async function clientOptions(config) {
  const base = process.platform === 'win32' ? process.env.LOCALAPPDATA : tmpdir();
  if (!base) throw new Error('A private local application-data directory is required for database client credentials.');
  const folder = await mkdtemp(join(base, 'CasaHijamaMySQL-'));
  const file = join(folder, 'client.cnf');
  try {
    if (process.platform === 'win32') {
      const identity = execFileSync('whoami', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true });
      const sid = identity.match(/S-1-\d+(?:-\d+)+/)?.[0];
      if (!sid) throw new Error('Could not identify the current Windows user for private backup credentials.');
      execFileSync('icacls', [folder, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`], { stdio: 'ignore', windowsHide: true });
    } else await chmod(folder, 0o700);
    await writeFile(file, `[client]\npassword=${optionValue(config.password)}\n`, { flag: 'wx', mode: 0o600 });
    if (process.platform !== 'win32') await chmod(file, 0o600);
    return { file, async cleanup() { await rm(file, { force: true }); await rmdir(folder); } };
  } catch (error) {
    await rm(file, { force: true });
    await rmdir(folder);
    throw error;
  }
}

function requireConfig(config) {
  if (!config || !config.host || !Number.isInteger(Number(config.port)) || Number(config.port) < 1 || Number(config.port) > 65535
    || !config.database || !config.user || !config.password) {
    throw new Error('Database connection settings are incomplete.');
  }
  if (!/^[A-Za-z0-9_]+$/.test(config.database)) throw new Error('Database name contains unsupported characters.');
  if (typeof config.passphrase !== 'string' || config.passphrase.length < 20 || config.passphrase.length > 1024) {
    throw new Error('Use a private backup passphrase of 20–1024 characters.');
  }
}

export function databaseEnvironment() {
  return { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, passphrase: process.env.CASA_BACKUP_PASSPHRASE,
    sslCaPath: process.env.CASA_MYSQL_SSL_CA };
}

function childExit(child, password) {
  return new Promise((done, reject) => {
    let detail = '';
    child.stderr?.on('data', chunk => { if (detail.length < 2000) detail += String(chunk).slice(0, 2000 - detail.length); });
    child.once('error', reject);
    child.once('close', code => code === 0 ? done() : reject(new Error(`Database client exited with code ${code}: ${detail.replaceAll(password, '[redacted]').trim()}`)));
  });
}

function cryptKey(passphrase, salt) {
  return scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

export async function createFullBackup(config, outputPath) {
  requireConfig(config);
  const local = ['127.0.0.1', 'localhost'].includes(config.host);
  if (!local && (!config.sslCaPath || !isAbsolute(config.sslCaPath) || !existsSync(config.sslCaPath))) {
    throw new Error('A nonlocal backup requires an absolute CASA_MYSQL_SSL_CA path for verified TLS, or a local secure tunnel.');
  }
  if (typeof outputPath !== 'string' || !isAbsolute(outputPath) || !outputPath.endsWith('.casa.sql.gz.enc')) throw new Error('Choose an absolute .casa.sql.gz.enc output path.');
  const output = resolve(outputPath);
  if (output === repoRoot || output.startsWith(repoRoot + sep)) throw new Error('Store private backups outside the website repository.');
  await mkdir(dirname(output), { recursive: true, mode: 0o700 });
  const [actualParent, actualRepo] = await Promise.all([realpath(dirname(output)), realpath(repoRoot)]);
  if (actualParent === actualRepo || actualParent.startsWith(actualRepo + sep)) throw new Error('Backup directory resolves inside the website repository.');
  try { await stat(output); throw new Error('The backup file already exists.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const temporary = `${output}.${randomBytes(6).toString('hex')}.part`;
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cryptKey(config.passphrase, salt), iv);
  const encrypt = new Transform({
    transform(chunk, _encoding, callback) { try { callback(null, cipher.update(chunk)); } catch (error) { callback(error); } },
    final(callback) { try { this.push(cipher.final()); this.push(cipher.getAuthTag()); callback(); } catch (error) { callback(error); } },
  });
  const client = mysqlClient('mysqldump');
  const credentials = await clientOptions(config);
  let dump;
  try {
    const dumpArgs = [`--defaults-file=${credentials.file}`, '--protocol=TCP', '--host', config.host, '--port', String(config.port), '--user', config.user,
      ...(local ? [] : ['--ssl-mode=VERIFY_IDENTITY', `--ssl-ca=${config.sslCaPath}`]),
      '--single-transaction', '--quick', '--skip-lock-tables', '--no-tablespaces', '--routines', '--triggers', '--events',
      '--hex-blob', '--set-gtid-purged=OFF', '--default-character-set=utf8mb4', config.database];
    dump = spawn(client, dumpArgs, { env: clientEnvironment(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const outputStream = createWriteStream(temporary, { flags: 'wx', mode: 0o600 });
    outputStream.write(Buffer.concat([magic, salt, iv]));
    await Promise.all([pipeline(dump.stdout, createGzip(), encrypt, outputStream), childExit(dump, config.password)]);
    await rename(temporary, output);
    const digest = createHash('sha256');
    for await (const chunk of createReadStream(output)) digest.update(chunk);
    return { output, bytes: (await stat(output)).size, sha256: digest.digest('hex') };
  } catch (error) {
    dump?.kill();
    await rm(temporary, { force: true });
    throw error;
  } finally { await credentials.cleanup(); }
}

async function backupParts(inputPath, passphrase) {
  if (typeof inputPath !== 'string' || !isAbsolute(inputPath)) throw new Error('Use an absolute backup path.');
  if (typeof passphrase !== 'string' || passphrase.length < 20 || passphrase.length > 1024) throw new Error('Backup passphrase is missing or invalid.');
  const input = resolve(inputPath);
  const file = await open(input, 'r');
  try {
    const { size } = await file.stat();
    if (size <= headerLength + tagLength) throw new Error('Backup is incomplete.');
    const header = Buffer.alloc(headerLength);
    const tag = Buffer.alloc(tagLength);
    if ((await file.read(header, 0, header.length, 0)).bytesRead !== header.length
      || (await file.read(tag, 0, tag.length, size - tagLength)).bytesRead !== tag.length) throw new Error('Backup header is incomplete.');
    if (!header.subarray(0, magic.length).equals(magic)) throw new Error('Backup format is not recognized.');
    return { input, start: headerLength, end: size - tagLength - 1,
      key: cryptKey(passphrase, header.subarray(magic.length, magic.length + 16)),
      iv: header.subarray(magic.length + 16), tag };
  } finally { await file.close(); }
}

function decrypt(parts) {
  const decipher = createDecipheriv('aes-256-gcm', parts.key, parts.iv);
  decipher.setAuthTag(parts.tag);
  return decipher;
}

export async function verifyFullBackup(inputPath, passphrase) {
  const parts = await backupParts(inputPath, passphrase);
  await pipeline(createReadStream(parts.input, { start: parts.start, end: parts.end }), decrypt(parts),
    new Writable({ write(_chunk, _encoding, callback) { callback(); } }));
  return parts;
}

async function restoredTableCounts(connection) {
  const [tables] = await connection.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME');
  const result = {};
  for (const { name } of tables) {
    if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error('Restored table name is unsupported.');
    const [[row]] = await connection.query(`SELECT COUNT(*) AS n FROM \`${name}\``);
    result[name] = Number(row.n);
  }
  return result;
}

async function quarantineRestoredCopy(connection) {
  await connection.beginTransaction();
  try {
    await connection.execute(`INSERT INTO site_settings (setting_key,setting_value) VALUES ('booking_enabled','false')
      ON DUPLICATE KEY UPDATE setting_value='false'`);
    await connection.execute(`INSERT INTO site_settings (setting_key,setting_value) VALUES ('recovery_inspection_only','true')
      ON DUPLICATE KEY UPDATE setting_value='true'`);
    await connection.execute('DELETE FROM admin_sessions');
    await connection.execute(`UPDATE notification_outbox SET status='UNKNOWN', last_error_code='RESTORED_NEEDS_REVIEW',
      claim_token=NULL, claim_expires_at=NULL WHERE status IN ('PENDING','CLAIMED','FAILED')`);
    await connection.execute(`UPDATE notification_test_sends SET receipt_code_hash=NULL,receipt_expires_at=NULL,
      receipt_verified_at=NULL,receipt_attempts=0`);
    await connection.execute("UPDATE notification_worker_state SET last_run_at=NULL,last_error_code='RESTORED_NEEDS_REVIEW'");
    const [[paymentTable]] = await connection.query(`SELECT COUNT(*) AS n FROM information_schema.TABLES
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='payment_attempts'`);
    if (Number(paymentTable.n) > 0) {
      await connection.execute(`UPDATE orders o JOIN payment_attempts p ON p.order_id=o.id
        SET o.status='PAYMENT_REVIEW' WHERE o.status='AWAITING_PAYMENT'
        AND p.state IN ('CREATING','READY','EXPIRY_REVIEW')`);
      await connection.execute(`UPDATE payment_attempts SET state='EXCEPTION',last_error_code='RESTORED_COPY_QUARANTINE',
        redirect_url=NULL WHERE state IN ('CREATING','READY','EXPIRY_REVIEW')`);
    }
    await connection.execute('UPDATE admin_users SET active=0,must_change_password=1');
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
}

export async function restoreFullBackup(config, inputPath, confirmation) {
  requireConfig(config);
  if (!['127.0.0.1', 'localhost'].includes(config.host) || !/^casa_restore_[a-z0-9_]{8,40}$/i.test(config.database)
    || confirmation !== config.database) throw new Error('Full restore is limited to an explicitly confirmed disposable local casa_restore_* database.');
  const connection = await mysql.createConnection({ host: config.host, port: config.port, database: config.database,
    user: config.user, password: config.password });
  try {
    const [[row]] = await connection.query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
    if (Number(row.n) !== 0) throw new Error('Restore target is not empty. Use a new disposable database.');
    const [grants] = await connection.query('SHOW GRANTS');
    const wrongGrant = grants.flatMap(grant => Object.values(grant)).some(value => {
      const line = String(value);
      if (/^GRANT USAGE ON \*\.\*/i.test(line)) return false;
      const scope = /\bON\s+`?([^`\s.]+)`?\.\s*(?:\*|`?[^`\s]+`?)\s+TO\b/i.exec(line)?.[1];
      return scope !== config.database;
    });
    if (wrongGrant) throw new Error('Restore needs a target-only database user with no server-wide, other-database or role grants.');
  } finally { await connection.end(); }
  const parts = await verifyFullBackup(inputPath, config.passphrase);
  const client = mysqlClient('mysql');
  const credentials = await clientOptions(config);
  let restore;
  try {
    const restoreArgs = [`--defaults-file=${credentials.file}`, '--protocol=TCP', '--host', config.host,
      '--port', String(config.port), '--user', config.user, '--binary-mode', '--default-character-set=utf8mb4', config.database];
    restore = spawn(client, restoreArgs, { env: clientEnvironment(), stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    await Promise.all([pipeline(createReadStream(parts.input, { start: parts.start, end: parts.end }), decrypt(parts), createGunzip(), restore.stdin), childExit(restore, config.password)]);
    const restored = await mysql.createConnection({ host: config.host, port: config.port, database: config.database,
      user: config.user, password: config.password });
    try {
      const tableCountsBeforeQuarantine = await restoredTableCounts(restored);
      await quarantineRestoredCopy(restored);
      return { restored: true, target: config.database, tableCountsBeforeQuarantine, quarantined: true };
    } finally { await restored.end(); }
  } catch (error) {
    restore?.kill();
    throw new Error(`Isolated restore failed; discard the target database. ${error.message}`, { cause: error });
  } finally { await credentials.cleanup(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await createFullBackup(databaseEnvironment(), process.argv[2]);
  console.log(JSON.stringify(result));
}
