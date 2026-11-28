export async function assertNotRestoredCopy(connection) {
  const [[table]] = await connection.query(`SELECT COUNT(*) AS n FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='site_settings'`);
  if (!Number(table.n)) return;
  const [[marker]] = await connection.query(`SELECT setting_value FROM site_settings
    WHERE setting_key='recovery_inspection_only' LIMIT 1`);
  if (marker?.setting_value !== 'true') return;
  const error = new Error('This restored database is inspection-only. The public application and workers cannot start until recovery is reviewed and explicitly released.');
  error.code = 'RESTORE_INSPECTION_ONLY';
  throw error;
}
