import { bad, HttpError, integer, string } from './api-utils.mjs';
import { settings } from './db.mjs';
import { candidateTimes, clock, isClosedDate, localToday, minutes, serviceLength, slotIndexes, validateDate, windowsFor } from './public-api.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';
import { enqueueStatusChangedNotices, invalidateStateBoundNotices } from './notifications.mjs';
import { recordAdminAudit } from './operations.mjs';
import { bumpRevision, currentRevision, eligibleTherapists, appointmentOfferSupported, southAfricaDate, submittedFacts } from './service-facts.mjs';
import { therapistWindowsFor, wholeHeldSpanFits } from './therapist-calendar.mjs';
import { lockContentSourceReview } from './content-sources.mjs';
import { capacityState, capacitySnapshot, capacityConflicts, assertCapacityIntegrity, assertExistingBookingHold, assertRoomAvailable } from './booking-capacity.mjs';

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

async function activeTherapist(connection, id, serviceId) {
  const rows = await eligibleTherapists(connection, serviceId, id);
  if (!rows.length) throw bad('Choose an available therapist.');
  return rows[0];
}

export async function updateServiceSchedule(db, id, input, actor) {
  return lockedTransaction(db, async connection => {
    await lockContentSourceReview(connection);
    const [rows] = await connection.execute('SELECT * FROM services WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Treatment not found.');
    const previous = rows[0];
    const name = string(input.name ?? previous.name, 'Treatment name', 140);
    const duration = checkedQuarterHours(input.durationMinutes ?? previous.duration_minutes, 'Duration', 15, 240);
    const buffer = checkedQuarterHours(input.bufferMinutes ?? previous.buffer_minutes, 'Gap', 0, 180);
    const active = input.active === undefined ? Boolean(previous.active) : input.active === true;
    const deactivating = Boolean(previous.active) && !active;
    const activating = !previous.active && active;
    if (previous.active && !active) {
      const config = await settings(connection);
      if (config.booking_enabled) {
        const [[other]] = await connection.execute('SELECT COUNT(*) AS n FROM services WHERE active = 1 AND id <> ?', [id]);
        if (!Number(other.n)) throw new HttpError(409, 'LAST_ACTIVE_SERVICE', 'Keep at least one active treatment while live booking is enabled. Turn live booking off first.');
      }
    }
    const next = { duration_minutes: duration, buffer_minutes: buffer };
    const durationChanged = duration !== previous.duration_minutes;
    const lengthChanged = durationChanged || buffer !== previous.buffer_minutes;
    let affected = [];
    if (lengthChanged || deactivating) {
      const [bookings] = await connection.execute(`SELECT id, reference, status, customer_name, customer_email, service_name,
        therapist_id, booking_date, start_minute, end_minute, notification_version
        FROM bookings WHERE service_id = ? AND status IN ('REQUESTED','CONFIRMED') AND booking_date >= ?
        ORDER BY booking_date, start_minute, id FOR UPDATE`, [id, localToday()]);
      const now = Date.now();
      affected = bookings.filter(row => Date.parse(`${row.booking_date}T00:00:00+02:00`) + Number(row.end_minute) * 60000 > now);
      const affectedBookings = affected.map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: clock(row.start_minute) }));
      if (affected.length) {
        const reviewed = input.reviewedBookingIds;
        const expectedIds = new Set(affected.map(row => Number(row.id)));
        const confirmed = Array.isArray(reviewed) && reviewed.length === expectedIds.size
          && reviewed.every(value => Number.isSafeInteger(value) && expectedIds.has(value))
          && new Set(reviewed).size === expectedIds.size;
        if (!confirmed) throw new HttpError(409, 'REVIEW_REQUIRED',
          `${affected.length} future appointment${affected.length === 1 ? '' : 's'} need review. Record the planned client action before saving.`,
          { affectedBookings });
        if (lengthChanged && (!input.resolutionActions || affected.some(row =>
          !(durationChanged ? ['contacted'] : ['honor_existing','contacted']).includes(input.resolutionActions[row.id])))) {
          throw new HttpError(409, 'RESOLUTION_REQUIRED', durationChanged
            ? 'Record contact with every client before changing treatment duration.'
            : 'Record how each affected appointment will be handled.', { affectedBookings });
        }
        if (deactivating && (!input.resolutionActions || affected.some(row => !['honor_existing','contacted','reschedule_required','cancelled'].includes(input.resolutionActions[row.id])))) {
          throw new HttpError(409, 'RESOLUTION_REQUIRED', 'Record how each future appointment will be handled.', { affectedBookings });
        }
      }
      if (lengthChanged && affected.length) {
        const room = await capacityState(connection, true);
        const roomSnapshot = await capacitySnapshot(connection);
        assertCapacityIntegrity(roomSnapshot);
        if (!room.capacityRooms) throw new HttpError(409, 'CAPACITY_NOT_SET', 'Set treatment-space capacity before changing held appointments.');
        const underway = affected.filter(row => Date.parse(`${row.booking_date}T${clock(row.start_minute)}:00+02:00`) <= now);
        if (underway.length) throw new HttpError(409, 'IN_PROGRESS_HOLD', 'Wait until these held appointments and studio gaps end before editing their length.',
          { affectedBookings: underway.map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: clock(row.start_minute) })) });
        const config = await settings(connection);
        const dates = [...new Set(affected.map(row => row.booking_date))];
        const [existing] = await connection.query(`SELECT therapist_id, booking_date, slot_index, booking_id FROM booking_slots
          WHERE booking_date IN (${dates.map(() => '?').join(',')}) FOR UPDATE`, dates);
        const moved = new Set(affected.map(row => Number(row.id)));
        const held = new Set(existing.filter(row => !moved.has(Number(row.booking_id)))
          .map(row => `${row.therapist_id}|${row.booking_date}|${row.slot_index}`));
        const working = new Map();
        for (const date of dates) working.set(date, await therapistWindowsFor(connection, date,
          affected.filter(row => row.booking_date === date).map(row => row.therapist_id)));
        for (const booking of affected) {
          if (booking.start_minute + serviceLength(next) > 1440 || !windowsFor(config.opening_hours, booking.booking_date)
            .some(([start, end]) => booking.start_minute >= start && booking.start_minute + serviceLength(next) <= end)
            || !wholeHeldSpanFits(working.get(booking.booking_date).get(Number(booking.therapist_id)),
              Number(booking.start_minute), Number(booking.start_minute) + serviceLength(next))) {
            throw new HttpError(409, 'SCHEDULE_CONFLICT', `The new length falls outside studio or therapist hours for ${booking.reference}.`, { affectedBookings });
          }
          booking.indexes = slotIndexes(booking.start_minute, serviceLength(next));
          for (const index of booking.indexes) {
            const key = `${booking.therapist_id}|${booking.booking_date}|${index}`;
            if (held.has(key)) throw new HttpError(409, 'SCHEDULE_CONFLICT', `The new gap overlaps another appointment near ${booking.reference}. Reschedule that request first.`, { affectedBookings });
            held.add(key);
          }
        }
        // Evaluate every changed span together, against unaffected held bookings.
        const changedIds = new Set(affected.map(row => Number(row.id)));
        const proposed = new Map();
        for (const [key, rows] of roomSnapshot.indexes) proposed.set(key, new Map([...rows].filter(([bookingId]) => !changedIds.has(bookingId))));
        for (const booking of affected) for (const index of booking.indexes) {
          const key = `${booking.booking_date}|${index}`;
          if (!proposed.has(key)) proposed.set(key, new Map());
          proposed.get(key).set(Number(booking.id), { id: Number(booking.id), reference: booking.reference,
            date: booking.booking_date, time: clock(booking.start_minute) });
          if (proposed.get(key).size > room.capacityRooms) throw new HttpError(409, 'ROOM_CAPACITY_CONFLICT',
            'The new session and gap would exceed treatment-space capacity. Review the listed appointments.',
            { affectedBookings: [...proposed.get(key).values()] });
        }
      }
    }
    await connection.execute('UPDATE services SET duration_minutes=?, buffer_minutes=?, active=? WHERE id=?', [duration, buffer, deactivating ? 0 : previous.active, id]);
    const proposals = [];
    if (name !== previous.name) proposals.push(['SERVICE_NAME', { name }]);
    if (activating) proposals.push(['SERVICE_ACTIVE', { active: true }]);
    for (const [kind, payload] of proposals) await connection.execute(`INSERT INTO service_fact_proposals
      (kind,subject_id,payload_json,proposer_id) VALUES (?,?,?,?)`, [kind,id,JSON.stringify(payload),actor.id]);
    if (deactivating) for (const booking of affected) await connection.execute(`INSERT INTO booking_impact_actions
      (source_type,source_id,booking_id,booking_reference,action,actor_id) VALUES (?,?,?,?,?,?)`,
      ['SERVICE_DEACTIVATION',id,booking.id,booking.reference,input.resolutionActions[booking.id],actor.id]);
    if (lengthChanged) for (const booking of affected) await connection.execute(`INSERT INTO booking_impact_actions
      (source_type,source_id,booking_id,booking_reference,action,actor_id) VALUES (?,?,?,?,?,?)`,
      ['SERVICE_SCHEDULE',id,booking.id,booking.reference,input.resolutionActions[booking.id],actor.id]);
    for (const booking of lengthChanged ? affected : []) {
      await connection.execute('DELETE FROM booking_slots WHERE booking_id = ?', [booking.id]);
      const notificationVersion = Number(booking.notification_version) + (durationChanged ? 1 : 0);
      await connection.execute('UPDATE bookings SET end_minute = ?, notification_version = ?, status = ? WHERE id = ?',
        [booking.start_minute + serviceLength(next), notificationVersion, durationChanged ? 'REQUESTED' : booking.status, booking.id]);
      if (durationChanged) await invalidateStateBoundNotices(connection, booking.id);
      for (const index of booking.indexes) await connection.execute('INSERT INTO booking_slots (therapist_id, booking_date, slot_index, booking_id) VALUES (?, ?, ?, ?)', [booking.therapist_id, booking.booking_date, index, booking.id]);
      if (durationChanged) {
        const [[currentBooking]] = await connection.execute('SELECT * FROM bookings WHERE id=?', [booking.id]);
        await enqueueStatusChangedNotices(connection, currentBooking, booking.status);
      }
    }
    await recordAdminAudit(connection, { actor, action: 'SERVICE_UPDATED', subjectType: 'SERVICE', subjectId: id,
      details: { changedFields: Object.keys(input).filter(key => !['reviewedBookingIds','resolutionActions'].includes(key)) } });
    const revision = lengthChanged || deactivating ? await bumpRevision(connection) : (await currentRevision(connection)).revision;
    return { id, saved: true, durationMinutes: duration, bufferMinutes: buffer, adjustedFutureBookings: affected.length,
      affectedBookings: affected.map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: clock(row.start_minute) })),
      clientUpdateNeeded: lengthChanged && affected.length > 0, pendingReview: proposals.map(([kind]) => kind), publicFactsRevision: revision };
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
    await assertExistingBookingHold(connection, previous);
    const changed = previous.service_id !== serviceId || previous.therapist_id !== therapistId || previous.booking_date !== date || previous.start_minute !== start;
    if (!changed) return { id, changed: false, status: previous.status, reference: previous.reference };
    const service = await activeService(connection, serviceId);
    const therapist = await activeTherapist(connection, therapistId, serviceId);
    const businessDate = southAfricaDate();
    const [[offer]] = await connection.execute(`SELECT id FROM service_offers WHERE service_id=? AND active=1
      AND (effective_from IS NULL OR effective_from<=?)
      AND (effective_to IS NULL OR effective_to>=?) ORDER BY version DESC LIMIT 1`,
      [serviceId, businessDate, businessDate]);
    if (!offer) {
      const supported = Number(previous.service_id) === serviceId && await appointmentOfferSupported(connection, previous, serviceId);
      if (!supported) throw new HttpError(409, 'TREATMENT_OFFER_UNAVAILABLE',
        'This treatment has no current reviewed offer. The appointment was not changed. Review its treatment details before moving it.');
    }
    const selectedTherapist = therapist;
    const config = await settings(connection);
    if (isClosedDate(config, date)) throw bad('Casa Hijama is closed on this date. Choose another day.');
    if (!windowsFor(config.opening_hours, date).length) throw bad('Casa Hijama is closed on this weekday. Choose another day.');
    if (!candidateTimes(config.opening_hours, date, service).includes(start)) throw bad('Choose a time inside current opening hours and at least 12 hours ahead.');
    const working = await therapistWindowsFor(connection, date, [therapistId]);
    if (!wholeHeldSpanFits(working.get(therapistId), start, start + serviceLength(service)))
      throw new HttpError(409, 'THERAPIST_UNAVAILABLE', 'This therapist is not working for the whole appointment and studio gap. Choose another time.');
    const indexes = slotIndexes(start, serviceLength(service));
    const room = await capacityState(connection, true);
    const snapshot = await capacitySnapshot(connection);
    assertCapacityIntegrity(snapshot);
    if (!room.capacityRooms) throw new HttpError(409, 'CAPACITY_NOT_SET', 'Set treatment-space capacity before rescheduling.');
    assertRoomAvailable(snapshot, date, indexes, room.capacityRooms, new Set([Number(id)]));
    const [conflicts] = await connection.query(`SELECT booking_id FROM booking_slots WHERE therapist_id = ? AND booking_date = ?
      AND slot_index IN (${indexes.map(() => '?').join(',')}) AND booking_id <> ? LIMIT 1 FOR UPDATE`, [therapistId, date, ...indexes, id]);
    if (conflicts.length) throw new HttpError(409, 'SLOT_TAKEN', 'This time overlaps another appointment. Choose another time.');
    await connection.execute('DELETE FROM booking_slots WHERE booking_id = ?', [id]);
    await connection.execute(`UPDATE bookings SET service_id=?, service_name=?, therapist_id=?, therapist_name=?, booking_date=?, start_minute=?, end_minute=?, status='REQUESTED', notification_version=notification_version+1 WHERE id=?`,
      [service.id, service.name, selectedTherapist.id, selectedTherapist.name, date, start, start + serviceLength(service), id]);
    // Remember the offer this move was agreed under; the terms the visitor submitted stay untouched.
    if (offer) await connection.execute('UPDATE bookings SET submitted_fact_snapshot_json=? WHERE id=?',
      [JSON.stringify({ ...(submittedFacts(previous) ?? { legacyUnknown: true }), rescheduledOfferId: offer.id }), id]);
    await invalidateStateBoundNotices(connection, id);
    for (const index of indexes) await connection.execute('INSERT INTO booking_slots (therapist_id, booking_date, slot_index, booking_id) VALUES (?, ?, ?, ?)', [therapistId, date, index, id]);
    const [[current]] = await connection.execute('SELECT * FROM bookings WHERE id=?', [id]);
    await enqueueStatusChangedNotices(connection, current, previous.status);
    await recordAdminAudit(connection, { actor, action: 'BOOKING_RESCHEDULED', subjectType: 'BOOKING', subjectId: id,
      details: { bookingDate: date, startMinute: start } });
    return { id, changed: true, reference: previous.reference, status: 'REQUESTED', serviceId, serviceName: service.name, therapistId, therapistName: selectedTherapist.name, date, time: clock(start),
      communication: { queued: true, customer: Boolean(current.customer_email), staff: true, delivered: false } };
  });
}

export async function previewRescheduleStarts(db, id, input) {
  const serviceId = integer(input.serviceId, 'Treatment', 1, 1000000);
  const therapistId = integer(input.therapistId, 'Therapist', 1, 1000000);
  const date = validateDate(input.date);
  const [[booking]] = await db.execute('SELECT * FROM bookings WHERE id=?', [id]);
  if (!booking) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  if (!activeStatuses.includes(booking.status)) throw new HttpError(409, 'INVALID_STATE', 'This appointment is closed and cannot be rescheduled.');
  const service = await activeService(db, serviceId);
  await activeTherapist(db, therapistId, serviceId);
  const config = await settings(db);
  const length = serviceLength(service);
  const empty = message => ({ date, serviceId, therapistId, durationMinutes: Number(service.duration_minutes), bufferMinutes: Number(service.buffer_minutes), slots: [], message });
  if (isClosedDate(config, date) || !windowsFor(config.opening_hours, date).length)
    return empty('Casa Hijama is closed on this day. Choose another day.');
  const businessDate = southAfricaDate();
  const [[offer]] = await db.execute(`SELECT id FROM service_offers WHERE service_id=? AND active=1
    AND (effective_from IS NULL OR effective_from<=?) AND (effective_to IS NULL OR effective_to>=?)
    ORDER BY version DESC LIMIT 1`, [serviceId, businessDate, businessDate]);
  if (!offer && !(Number(booking.service_id) === serviceId && await appointmentOfferSupported(db, booking, serviceId)))
    return empty('This treatment has no current reviewed offer. Review its details before moving the appointment.');
  const room = await capacityState(db);
  if (!room.capacityRooms) return empty('Set treatment-space capacity before rescheduling.');
  const snapshot = await capacitySnapshot(db);
  assertCapacityIntegrity(snapshot);
  const working = await therapistWindowsFor(db, date, [therapistId]);
  const [held] = await db.execute('SELECT slot_index FROM booking_slots WHERE booking_date=? AND therapist_id=? AND booking_id<>?', [date, therapistId, id]);
  const occupied = new Set(held.map(row => Number(row.slot_index)));
  const excluded = new Set([Number(id)]);
  const slots = candidateTimes(config.opening_hours, date, service).map(start => {
    const indexes = slotIndexes(start, length);
    const available = wholeHeldSpanFits(working.get(therapistId), start, start + length)
      && indexes.every(index => !occupied.has(index))
      && !capacityConflicts(snapshot, date, indexes, room.capacityRooms, excluded).length;
    return { time: clock(start), treatmentEnd: clock(start + Number(service.duration_minutes)), available };
  });
  return { date, serviceId, therapistId, durationMinutes: Number(service.duration_minutes), bufferMinutes: Number(service.buffer_minutes), slots,
    message: slots.some(slot => slot.available) ? 'Choose an available session start. The studio gap follows the treatment.' : 'No complete session is available on this day. Choose another day.' };
}
