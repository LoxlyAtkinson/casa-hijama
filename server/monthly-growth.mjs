import { HttpError } from './api-utils.mjs';

export function monthBounds(month) {
  if (typeof month !== 'string' || !/^(20\d\d|2100)-(0[1-9]|1[0-2])$/.test(month)) {
    throw new HttpError(400, 'INVALID_MONTH', 'Choose a valid month between 2000 and 2100.');
  }
  const [year, number] = month.split('-').map(Number);
  const toUtc = (y, m) => new Date(Date.UTC(y, m, 1) - 2 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
  return { fromUtc: toUtc(year, number - 1), toUtc: toUtc(year, number), fromDate: `${month}-01`, toDate: `${year + (number === 12 ? 1 : 0)}-${String(number === 12 ? 1 : number + 1).padStart(2, '0')}-01` };
}

const counts = rows => Object.fromEntries(rows.map(row => [String(row.status), Number(row.n)]));
const total = values => Object.values(values).reduce((sum, count) => sum + count, 0);

export async function monthlyGrowth(db, month) {
  const bounds = monthBounds(month);
  const connection = await db.getConnection();
  let originalZone;
  try {
    const [[zone]] = await connection.query('SELECT @@session.time_zone AS time_zone');
    originalZone = zone.time_zone;
    // TIMESTAMP comparisons use the connection timezone. Pin it to UTC for exact SAST boundaries.
    await connection.query("SET time_zone = '+00:00'");
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const snapshotAt = new Date().toISOString();
    const [enquiryRows] = await connection.execute('SELECT status, COUNT(*) AS n FROM enquiries WHERE created_at >= ? AND created_at < ? GROUP BY status', [bounds.fromUtc, bounds.toUtc]);
    const [bookingRequestRows] = await connection.execute('SELECT status, COUNT(*) AS n FROM bookings WHERE created_at >= ? AND created_at < ? GROUP BY status', [bounds.fromUtc, bounds.toUtc]);
    const [orderRows] = await connection.execute('SELECT status, COUNT(*) AS n FROM orders WHERE created_at >= ? AND created_at < ? GROUP BY status', [bounds.fromUtc, bounds.toUtc]);
    const [scheduledRows] = await connection.execute('SELECT status, COUNT(*) AS n FROM bookings WHERE booking_date >= ? AND booking_date < ? GROUP BY status', [bounds.fromDate, bounds.toDate]);
    await connection.commit();
    const enquiries = counts(enquiryRows);
    const bookingRequests = counts(bookingRequestRows);
    const orderRequests = counts(orderRows);
    const scheduledAppointments = counts(scheduledRows);
    return {
      month, timezone: 'Africa/Johannesburg', generatedAt: snapshotAt,
      source: 'Casa Hijama first-party CMS database',
      enquiries: { total: total(enquiries), byCurrentStatus: enquiries },
      bookingRequests: { total: total(bookingRequests), byCurrentStatus: bookingRequests },
      orderRequests: { total: total(orderRequests), byCurrentStatus: orderRequests },
      scheduledAppointments: { total: total(scheduledAppointments), byCurrentStatus: scheduledAppointments },
    };
  } catch (error) {
    try { await connection.rollback(); } catch { /* Preserve the original error. */ }
    throw error;
  } finally {
    try { if (originalZone != null) await connection.query('SET time_zone = ?', [originalZone]); }
    finally { connection.release(); }
  }
}
