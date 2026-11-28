import { bad, HttpError, integer, string } from './api-utils.mjs';
import { settings } from './db.mjs';
import { candidateTimes, clock, isClosedDate, localToday, minutes, serviceLength, slotIndexes, validateDate, windowsFor } from './public-api.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';
import { enqueueConfirmationNotices, invalidateStateBoundNotices } from './notifications.mjs';
import { recordAdminAudit } from './operations.mjs';

const activeStatuses = ['REQUESTED', 'CONFIRMED'];

async function lockedTransaction(db, callback) {
  const connection = await db.getConnection();
  let locked = false;
  let inTransaction = false;
  try {
    await acquireScheduleLock(connection);
    locked = true;
    await connection.beginTransaction();
    inTransaction = true;
    const result = await callback(connection);
    await connection.commit();
    inTransaction = false;
    return result;
  } catch (error) {
    if (inTransaction) await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'SLOT_TAKEN', 'This time overlaps another appointment. Choose another time.');
    throw error;
  } finally {
    if (locked) await releaseScheduleLock(connection);
    connection.release();
  }
}

function checkedQuarterHours(value, label, minimum, maximum) {
  const result = integer(value, label, minimum, maximum);
  if (result % 15 !== 0) throw bad(`${label} must use 15-minute increments.`);
  return result;
}

async function activeService(connection, id) {
  const [rows] = await connection.execute('SELECT * FROM services WHERE id = ? AND active = 1', [id]);
  if (!rows.length) throw bad('Choose an available treatment.');
  return rows[0];
}

async function activeTherapist(connection, id) {
  const [rows] = await connection.execute('SELECT * FROM therapists WHERE id = ? AND active = 1', [id]);
  if (!rows.length) throw bad('Choose an available therapist.');
  return rows[0];
}

export async function updateServiceSchedule(db, id, input, actor) {
  return lockedTransaction(db, async connection => {
    const [rows] = await connection.execute('SELECT * FROM services WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Treatment not found.');
    const previous = rows[0];
    const name = string(input.name ?? previous.name, 'Treatment name', 140);
    const duration = checkedQuarterHours(input.durationMinutes ?? previous.duration_minutes, 'Duration', 15, 240);
    const buffer = checkedQuarterHours(input.bufferMinutes ?? previous.buffer_minutes, 'Gap', 0, 180);
    const active = input.active === undefined ? Boolean(previous.active) : input.active === true;
    if (previous.active && !active) {
      const config = await settings(connection);
      if (config.booking_enabled) {
        const [[other]] = await connection.execute('SELECT COUNT(*) AS n FROM services WHERE active = 1 AND id <> ?', [id]);
        if (!Number(other.n)) throw new HttpError(409, 'LAST_ACTIVE_SERVICE', 'Keep at least one active treatment while live booking is enabled. Turn live booking off first.');
      }
    }
    const next = { duration_minutes: duration, buffer_minutes: buffer };
    const lengthChanged = duration !== previous.duration_minutes || buffer !== previous.buffer_minutes;
    let affected = [];
    if (lengthChanged) {
      const [bookings] = await connection.execute(`SELECT id, reference, status, customer_name, customer_email, service_name,
        therapist_id, booking_date, start_minute, notification_version
        FROM bookings WHERE service_id = ? AND status IN ('REQUESTED','CONFIRMED') AND booking_date >= ?
        ORDER BY booking_date, start_minute, id FOR UPDATE`, [id, localToday()]);
      const now = Date.now();
      affected = bookings.filter(row => Date.parse(`${row.booking_date}T${clock(row.start_minute)}:00+02:00`) > now);
      if (affected.length) {
        const affectedBookings = affected.map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: clock(row.start_minute) }));
        const reviewed = input.reviewedBookingIds;
        const expectedIds = new Set(affected.map(row => Number(row.id)));
        const confirmed = Array.isArray(reviewed) && reviewed.length === expectedIds.size
          && reviewed.every(value => Number.isSafeInteger(value) && expectedIds.has(value))
          && new Set(reviewed).size === expectedIds.size;
        if (!confirmed) throw new HttpError(409, 'REVIEW_REQUIRED',
          `${affected.length} future appointment${affected.length === 1 ? '' : 's'} will have revised end times. Review every reference and contact the clients before saving.`,
          { affectedBookings });
        const config = await settings(connection);
        const dates = [...new Set(affected.map(row => row.booking_date))];
        const [existing] = await connection.query(`SELECT therapist_id, booking_date, slot_index, booking_id FROM booking_slots
          WHERE booking_date IN (${dates.map(() => '?').join(',')}) FOR UPDATE`, dates);
        const moved = new Set(affected.map(row => Number(row.id)));
        const held = new Set(existing.filter(row => !moved.has(Number(row.booking_id)))
          .map(row => `${row.therapist_id}|${row.booking_date}|${row.slot_index}`));
        for (const booking of affected) {
          if (booking.start_minute + serviceLength(next) > 1440 || !windowsFor(config.opening_hours, booking.booking_date)
            .some(([start, end]) => booking.start_minute >= start && booking.start_minute + serviceLength(next) <= end)) {
            throw new HttpError(409, 'SCHEDULE_CONFLICT', `The new length falls outside opening hours for ${booking.reference}.`, { affectedBookings });
          }
          booking.indexes = slotIndexes(booking.start_minute, serviceLength(next));
          for (const index of booking.indexes) {
            const key = `${booking.therapist_id}|${booking.booking_date}|${index}`;
            if (held.has(key)) throw new HttpError(409, 'SCHEDULE_CONFLICT', `The new gap overlaps another appointment near ${booking.reference}. Reschedule that request first.`, { affectedBookings });
            held.add(key);
          }
        }
      }
    }
    await connection.execute('UPDATE services SET name=?, duration_minutes=?, buffer_minutes=?, active=? WHERE id=?', [name, duration, buffer, active ? 1 : 0, id]);
    for (const booking of affected) {
      await connection.execute('DELETE FROM booking_slots WHERE booking_id = ?', [booking.id]);
      const notificationVersion = Number(booking.notification_version) + 1;
      await connection.execute('UPDATE bookings SET end_minute = ?, notification_version = ? WHERE id = ?', [booking.start_minute + serviceLength(next), notificationVersion, booking.id]);
      await invalidateStateBoundNotices(connection, booking.id);
      for (const index of booking.indexes) await connection.execute('INSERT INTO booking_slots (therapist_id, booking_date, slot_index, booking_id) VALUES (?, ?, ?, ?)', [booking.therapist_id, booking.booking_date, index, booking.id]);
      if (booking.status === 'CONFIRMED') await enqueueConfirmationNotices(connection, { ...booking, notification_version: notificationVersion });
    }
    await recordAdminAudit(connection, { actor, action: 'SERVICE_UPDATED', subjectType: 'SERVICE', subjectId: id,
      details: { changedFields: Object.keys(input).filter(key => key !== 'reviewedBookingIds') } });
    return { id, saved: true, durationMinutes: duration, bufferMinutes: buffer, adjustedFutureBookings: affected.length,
      affectedBookings: affected.map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: clock(row.start_minute) })),
      clientUpdateNeeded: lengthChanged && affected.length > 0 };
  });
}

export async function rescheduleBooking(db, id, input, actor) {
  const serviceId = integer(input.serviceId, 'Treatment', 1, 1000000);
  const therapistId = integer(input.therapistId, 'Therapist', 1, 1000000);
  const date = validateDate(input.date);
  const start = minutes(input.time);
  return lockedTransaction(db, async connection => {
    const [rows] = await connection.execute('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
    const previous = rows[0];
    if (!activeStatuses.includes(previous.status)) throw new HttpError(409, 'INVALID_STATE', 'This appointment is closed and cannot be rescheduled.');
    const changed = previous.service_id !== serviceId || previous.therapist_id !== therapistId || previous.booking_date !== date || previous.start_minute !== start;
    if (!changed) return { id, changed: false, status: previous.status, reference: previous.reference };
    const service = await activeService(connection, serviceId);
    const therapist = await activeTherapist(connection, therapistId);
    const config = await settings(connection);
    if (isClosedDate(config, date)) throw bad('Casa Hijama is closed on this date. Choose another day.');
    if (!windowsFor(config.opening_hours, date).length) throw bad('Casa Hijama is closed on this weekday. Choose another day.');
    if (!candidateTimes(config.opening_hours, date, service).includes(start)) throw bad('Choose a time inside current opening hours and at least 12 hours ahead.');
    const indexes = slotIndexes(start, serviceLength(service));
    const [conflicts] = await connection.query(`SELECT booking_id FROM booking_slots WHERE therapist_id = ? AND booking_date = ?
      AND slot_index IN (${indexes.map(() => '?').join(',')}) AND booking_id <> ? LIMIT 1 FOR UPDATE`, [therapistId, date, ...indexes, id]);
    if (conflicts.length) throw new HttpError(409, 'SLOT_TAKEN', 'This time overlaps another appointment. Choose another time.');
    await connection.execute('DELETE FROM booking_slots WHERE booking_id = ?', [id]);
    await connection.execute(`UPDATE bookings SET service_id=?, service_name=?, therapist_id=?, therapist_name=?, booking_date=?, start_minute=?, end_minute=?, status='REQUESTED', notification_version=notification_version+1 WHERE id=?`,
      [service.id, service.name, therapist.id, therapist.name, date, start, start + serviceLength(service), id]);
    await invalidateStateBoundNotices(connection, id);
    for (const index of indexes) await connection.execute('INSERT INTO booking_slots (therapist_id, booking_date, slot_index, booking_id) VALUES (?, ?, ?, ?)', [therapistId, date, index, id]);
    await recordAdminAudit(connection, { actor, action: 'BOOKING_RESCHEDULED', subjectType: 'BOOKING', subjectId: id,
      details: { bookingDate: date, startMinute: start } });
    return { id, changed: true, reference: previous.reference, status: 'REQUESTED', serviceId, serviceName: service.name, therapistId, therapistName: therapist.name, date, time: clock(start), needsClientConfirmation: true };
  });
}
