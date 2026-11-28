import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseEnvironment, restoreFullBackup } from './full-mysql-backup.mjs';

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await restoreFullBackup(databaseEnvironment(), process.argv[2], process.env.CONFIRM_RESTORE_DB);
  console.log(JSON.stringify(result));
}
