import { readFile, stat } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { readyDb } from '../server/db.mjs';
import { restoreBusinessData, validateBusinessExport } from '../server/business-restore.mjs';

async function main() {
  const file = process.argv[2];
  const { DB_HOST: host, DB_PORT: rawPort, DB_NAME: database, DB_USER: user, DB_PASSWORD: password,
    CONFIRM_RESTORE_DB: confirmation, RESTORE_ADMIN_EMAIL: recoveryEmail,
    RESTORE_ADMIN_PASSWORD: recoveryPassword } = process.env;
  if (!file) throw new Error('Pass the local Casa business export JSON file path.');
  if (!['127.0.0.1', 'localhost', '::1'].includes(host) || !/^casa_restore_[a-z0-9_]+$/.test(database || '') || confirmation !== database) {
    throw new Error('Restore refused: use a loopback MySQL host, a casa_restore_* database, and exact CONFIRM_RESTORE_DB.');
  }
  if (process.env.CASA_EMAIL_ENABLED === 'true') throw new Error('Restore refused while Casa email delivery is enabled.');
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !user || !password) throw new Error('Local MySQL connection settings are incomplete.');
  if ((await stat(file)).size > 250 * 1024 * 1024) throw new Error('Export is too large for this guarded restore tool.');
  const document = JSON.parse(await readFile(file, 'utf8'));
  validateBusinessExport(document);
  if (!recoveryEmail || !recoveryPassword) throw new Error('Set a fresh RESTORE_ADMIN_EMAIL and RESTORE_ADMIN_PASSWORD in the local environment.');

  // Never accept a populated target, even if it happens to have an allowed name.
  const probe = await mysql.createConnection({ host, port, database, user, password, dateStrings: true });
  try {
    const [[row]] = await probe.query(`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`);
    if (Number(row.n) !== 0) throw new Error('Restore refused: target database is not empty. Create a new isolated local database.');
  } finally { await probe.end(); }
  // readyDb creates the current schema and default seed rows before the atomic
  // replacement. The module does not read any production connection settings.
  const db = await readyDb();
  try {
    const connection = await db.getConnection();
    try {
      const result = await restoreBusinessData(connection, document, { recoveryEmail, recoveryPassword });
      console.log(JSON.stringify({ restored: true, database, exportedAt: document.exportedAt, ...result,
        note: 'Local recovery only. Sessions, old passwords, and provider credentials were not restored. CMS images in site_media were restored.' }));
    } finally { connection.release(); }
  } finally { await db.end(); }
}

main().catch(error => { console.error(`Casa local restore failed: ${error.message}`); process.exitCode = 1; });
