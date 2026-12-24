import { createHash } from 'node:crypto';
import { HttpError, requestClientIp } from './api-utils.mjs';

const windowMinutes = 15;
const maxAttempts = 8;
const trustedPeerAttempts = 40;
const unidentifiedPeerAttempts = 1000;

export async function ensureAdminLoginLimitSchema(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS admin_login_limits (
    subject_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    attempts SMALLINT UNSIGNED NOT NULL,
    window_started_at DATETIME(6) NOT NULL,
    INDEX idx_login_limit_window (window_started_at)
  ) ENGINE=InnoDB`);
  await connection.execute('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', ['014-admin-login-limit']);
  await connection.query(`DELETE FROM admin_login_limits
    WHERE window_started_at < DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 DAY) LIMIT 5000`);
}

export async function pruneAdminLoginLimits(db) {
  const [result] = await db.query(`DELETE FROM admin_login_limits
    WHERE window_started_at < DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 DAY) LIMIT 5000`);
  return Number(result.affectedRows || 0);
}

export function startAdminLoginLimitCleanup(readyDb) {
  const run = async () => {
    try { await pruneAdminLoginLimits(await readyDb()); }
    catch (error) { console.error('Casa login-limit cleanup error:', error?.code || error?.name || 'unknown'); }
  };
  const timer = setInterval(run, 60 * 60 * 1000);
  timer.unref?.();
  return timer;
}

// The database row is the shared authority across workers and restarts. The
// caller supplies an already-validated, normalized email address.
export async function countAdminLoginAttempt(db, normalizedEmail, request) {
  const { ip, trustedForwarded } = requestClientIp(request);
  const buckets = [
    { subject: createHash('sha256').update(normalizedEmail).digest('hex'), limit: maxAttempts },
    { subject: createHash('sha256').update(`peer:${ip}`).digest('hex'),
      limit: trustedForwarded ? trustedPeerAttempts : unidentifiedPeerAttempts },
  ].sort((left, right) => left.subject.localeCompare(right.subject));
  const connection = await db.getConnection();
  let exceeded = false;
  try {
    await connection.beginTransaction();
    // Sort both hashes before taking row locks. A single upsert per row avoids
    // the INSERT IGNORE / SELECT FOR UPDATE lock-upgrade deadlock.
    for (const bucket of buckets) {
      await connection.execute(`INSERT INTO admin_login_limits
        (subject_hash,attempts,window_started_at) VALUES (?,1,UTC_TIMESTAMP(6))
        ON DUPLICATE KEY UPDATE
          attempts=IF(window_started_at <= DATE_SUB(UTC_TIMESTAMP(6), INTERVAL ? MINUTE),1,LEAST(attempts+1,65535)),
          window_started_at=IF(window_started_at <= DATE_SUB(UTC_TIMESTAMP(6), INTERVAL ? MINUTE),UTC_TIMESTAMP(6),window_started_at)`,
      [bucket.subject, windowMinutes, windowMinutes]);
      const [[row]] = await connection.execute('SELECT attempts FROM admin_login_limits WHERE subject_hash=?', [bucket.subject]);
      if (Number(row.attempts) > bucket.limit) exceeded = true;
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
  if (exceeded) throw new HttpError(429, 'TOO_MANY_REQUESTS', 'Please wait 15 minutes and try again.');
}
