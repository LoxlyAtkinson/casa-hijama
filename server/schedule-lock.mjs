import { HttpError } from './api-utils.mjs';

const name = 'casa_booking_schedule';

export async function acquireScheduleLock(connection) {
  const [[row]] = await connection.query('SELECT GET_LOCK(?, 12) AS acquired', [name]);
  if (Number(row?.acquired) !== 1) throw new HttpError(503, 'SCHEDULE_BUSY', 'The calendar is busy. Please try again.');
}

export async function releaseScheduleLock(connection) {
  try { await connection.query('SELECT RELEASE_LOCK(?)', [name]); }
  catch { /* The connection may already have failed. */ }
}
