export async function assertNotRestoredCopy(connection) {
  const inspection = process.env.CASA_RECOVERY_INSPECTION === '1';
  const [[table]] = await connection.query(`SELECT COUNT(*) AS n FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='site_settings'`);
  if (!Number(table.n)) {
    if (inspection) throw new Error('Recovery inspection requires a quarantined restored database.');
    return false;
  }
  const [[marker]] = await connection.query(`SELECT setting_value FROM site_settings
    WHERE setting_key='recovery_inspection_only' LIMIT 1`);
  if (marker?.setting_value !== 'true') {
    if (inspection) throw new Error('Recovery inspection requires a quarantined restored database.');
    return false;
  }
  if (inspection) {
    if (!['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST)
      || !/^casa_restore_[a-z0-9_]+$/i.test(process.env.DB_NAME || '')
      || process.env.CASA_EMAIL_ENABLED === 'true') {
      throw new Error('Recovery inspection requires a disposable loopback database and email delivery off.');
    }
    return true;
  }
  const error = new Error('This restored database is inspection-only. The public application and workers cannot start until recovery is reviewed and explicitly released.');
  error.code = 'RESTORE_INSPECTION_ONLY';
  throw error;
}
