import { HttpError } from './api-utils.mjs';
import { bumpRevision } from './service-facts.mjs';
import { recordAdminAudit } from './operations.mjs';
import { southAfricaDate } from './service-facts.mjs';
import { calendarReady, hasBookableWindow } from './therapist-calendar.mjs';
import { notificationReadiness } from './notifications.mjs';

// This table is deliberately separate from generic site settings. A migrated
// booking_enabled=true has no activation token and remains inert.
export async function ensureBookingCapacitySchema(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS booking_capacity (
    id TINYINT PRIMARY KEY, capacity_rooms INT NULL,
    capacity_revision BIGINT NOT NULL DEFAULT 0,
    activation_latch TINYINT(1) NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  await db.query('INSERT INTO booking_capacity (id,capacity_rooms,capacity_revision,activation_latch) VALUES (1,NULL,0,NULL) ON DUPLICATE KEY UPDATE id=id');
  await db.execute("INSERT INTO schema_migrations (version) VALUES ('012-booking-capacity-v1') ON DUPLICATE KEY UPDATE version=version");
}

export async function capacityState(db, lock = false) {
  const [[migration]] = await db.execute("SELECT version FROM schema_migrations WHERE version='012-booking-capacity-v1'");
  if (!migration) throw new HttpError(503, 'CAPACITY_SCHEMA_NOT_READY', 'Online times are temporarily unavailable. Please contact Casa Hijama.');
  const [[row]] = await db.query(`SELECT capacity_rooms,capacity_revision,activation_latch FROM booking_capacity WHERE id=1${lock ? ' FOR UPDATE' : ''}`);
  if (!row) throw new HttpError(503, 'CAPACITY_UNAVAILABLE', 'Online times are temporarily unavailable. Please contact Casa Hijama.');
  return { capacityRooms: row.capacity_rooms == null ? null : Number(row.capacity_rooms),
    capacityRevision: Number(row.capacity_revision), activationLatch: row.activation_latch === 1 };
}

const dateValue = value => value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
const ref = row => ({ id: Number(row.id), reference: row.reference, date: dateValue(row.booking_date),
  time: `${String(Math.floor(Number(row.start_minute) / 60)).padStart(2, '0')}:${String(Number(row.start_minute) % 60).padStart(2, '0')}` });
const nowSast = () => new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 16);
const heldEnd = row => `${dateValue(row.booking_date)}T${String(Math.floor(Number(row.end_minute) / 60)).padStart(2, '0')}:${String(Number(row.end_minute) % 60).padStart(2, '0')}`;

export async function capacitySnapshot(db) {
  const [bookings] = await db.query(`SELECT id,reference,status,booking_date,therapist_id,start_minute,end_minute
    FROM bookings WHERE status IN ('REQUESTED','CONFIRMED') AND booking_date >= DATE_SUB(CURDATE(), INTERVAL 1 DAY)
    ORDER BY booking_date,start_minute,id`);
  const active = bookings.filter(row => heldEnd(row) > nowSast());
  const [slots] = await db.query(`SELECT s.booking_id,s.therapist_id,s.booking_date,s.slot_index
    FROM booking_slots s JOIN bookings b ON b.id=s.booking_id
    WHERE b.status IN ('REQUESTED','CONFIRMED') AND b.booking_date >= DATE_SUB(CURDATE(), INTERVAL 1 DAY)`);
  const byBooking = new Map();
  for (const slot of slots) {
    const id = Number(slot.booking_id);
    if (!byBooking.has(id)) byBooking.set(id, []);
    byBooking.get(id).push(slot);
  }
  const indexes = new Map();
  const defects = [];
  for (const booking of active) {
    const start = Number(booking.start_minute), end = Number(booking.end_minute);
    const held = byBooking.get(Number(booking.id)) || [];
    const expected = [];
    if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= 1440 && start < end && start % 15 === 0 && end % 15 === 0)
      for (let minute = start; minute < end; minute += 15) expected.push(minute / 15);
    const actual = held.map(row => Number(row.slot_index)).sort((a, b) => a - b);
    if (!expected.length || actual.length !== expected.length || actual.some((index, i) => index !== expected[i]) ||
      held.some(row => dateValue(row.booking_date) !== dateValue(booking.booking_date) || Number(row.therapist_id) !== Number(booking.therapist_id))) {
      defects.push(ref(booking));
      continue;
    }
    for (const index of expected) {
      const key = `${dateValue(booking.booking_date)}|${index}`;
      if (!indexes.has(key)) indexes.set(key, new Map());
      indexes.get(key).set(Number(booking.id), ref(booking));
    }
  }
  return { active, indexes, defects };
}

export function capacityConflicts(snapshot, date, indexes, limit, excluded = new Set()) {
  const conflicts = new Map();
  for (const index of indexes) {
    const held = [...(snapshot.indexes.get(`${date}|${index}`)?.values() || [])].filter(row => !excluded.has(row.id));
    if (held.length >= limit) for (const row of held) conflicts.set(row.id, row);
  }
  return [...conflicts.values()];
}

export function assertCapacityIntegrity(snapshot) {
  if (snapshot.defects.length) throw new HttpError(409, 'BOOKING_HOLD_RECONCILIATION_REQUIRED',
    'Appointment holds need staff reconciliation before online booking can open.', { affectedBookings: snapshot.defects });
}

export async function assertExistingBookingHold(db, booking) {
  const [rows] = await db.execute('SELECT therapist_id,booking_date,slot_index FROM booking_slots WHERE booking_id=?', [booking.id]);
  const start = Number(booking.start_minute), end = Number(booking.end_minute);
  const expected = [];
  if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= 1440 && start < end && start % 15 === 0 && end % 15 === 0)
    for (let minute = start; minute < end; minute += 15) expected.push(minute / 15);
  const actual = rows.map(row => Number(row.slot_index)).sort((a, b) => a - b);
  if (!expected.length || actual.length !== expected.length || actual.some((index, i) => index !== expected[i]) ||
      rows.some(row => dateValue(row.booking_date) !== dateValue(booking.booking_date) || Number(row.therapist_id) !== Number(booking.therapist_id)))
    throw new HttpError(409, 'BOOKING_HOLD_RECONCILIATION_REQUIRED', 'Review this appointment’s held time before changing it.',
      { affectedBookings: [ref(booking)] });
}

export function assertRoomAvailable(snapshot, date, indexes, limit, excluded = new Set()) {
  const affectedBookings = capacityConflicts(snapshot, date, indexes, limit, excluded);
  if (affectedBookings.length) throw new HttpError(409, 'ROOM_CAPACITY_FULL',
    'The studio is full for part of this appointment and gap. Choose another time.', { affectedBookings });
}

export async function runtimeCapacity(db, bookingEnabled) {
  const state = await capacityState(db);
  const snapshot = await capacitySnapshot(db);
  const reason = snapshot.defects.length ? 'Appointment holds need reconciliation before requests can open.'
    : !bookingEnabled ? 'Live requests are switched off.'
    : !state.activationLatch ? 'Previous live setting saved; requests paused until a fresh off-to-on activation.'
    : !state.capacityRooms ? 'Enter Casa’s verified simultaneous treatment-space capacity.'
    : [...snapshot.indexes.values()].some(held => held.size > state.capacityRooms) ? 'Existing appointments exceed the saved treatment-space capacity.' : null;
  const basic = Boolean(bookingEnabled && state.activationLatch && state.capacityRooms > 0 && !snapshot.defects.length
    && [...snapshot.indexes.values()].every(held => held.size <= state.capacityRooms));
  if (!basic) return { ...state, snapshot, ready: false, reason };
  const { settings } = await import('./db.mjs');
  const config = await settings(db);
  const today = southAfricaDate();
  const [eligible] = await db.execute(`SELECT DISTINCT s.id,s.duration_minutes,s.buffer_minutes,t.id AS therapist_id
    FROM services s JOIN therapist_service_eligibility e ON e.service_id=s.id
    JOIN therapists t ON t.id=e.therapist_id AND t.active=1
    JOIN service_offers o ON o.service_id=s.id AND o.active=1
      AND (o.effective_from IS NULL OR o.effective_from<=?)
      AND (o.effective_to IS NULL OR o.effective_to>=?)
    WHERE s.active=1`, [today,today]);
  const byService = new Map();
  for (const row of eligible) {
    if (!byService.has(row.id)) byService.set(row.id, { offer: true, duration_minutes: row.duration_minutes,
      buffer_minutes: row.buffer_minutes, therapists: [] });
    byService.get(row.id).therapists.push({ id: row.therapist_id });
  }
  const services = [...byService.values()];
  const hasHours = Object.values(config.opening_hours || {}).some(rows => Array.isArray(rows) && rows.length);
  const ready = hasHours && services.length > 0 && (await calendarReady(db)) && (await notificationReadiness(db)).ready
    && (await hasBookableWindow(db, config.opening_hours, config.closed_dates, services));
  return { ...state, snapshot, ready: Boolean(ready), reason: ready ? null : 'Review studio hours, therapist calendars, approved treatment offers and booking email readiness.' };
}

export async function saveCapacity(db, input, actor) {
  if (!input || Object.keys(input).sort().join('|') !== 'capacityRooms|expectedCapacityRevision' ||
    !Number.isSafeInteger(input.capacityRooms) || input.capacityRooms < 1 || input.capacityRooms > 100 ||
    !Number.isSafeInteger(input.expectedCapacityRevision) || input.expectedCapacityRevision < 0)
    throw new HttpError(400, 'INVALID_CAPACITY', 'Enter a whole treatment-space capacity from 1 to 100 and its saved revision.',
      { current: await capacityState(db) });
  const { acquireScheduleLock, releaseScheduleLock } = await import('./schedule-lock.mjs');
  const connection = await db.getConnection();
  let locked = false, transaction = false;
  try {
    await acquireScheduleLock(connection); locked = true;
    await connection.beginTransaction(); transaction = true;
    const current = await capacityState(connection, true);
    if (current.capacityRevision !== input.expectedCapacityRevision) throw new HttpError(409, 'CAPACITY_REVISION_STALE',
      'Capacity changed in another tab. Review the saved value before retrying.', { current });
    const snapshot = await capacitySnapshot(connection);
    try { assertCapacityIntegrity(snapshot); }
    catch (error) { error.details = { ...error.details, current }; throw error; }
    for (const [key, held] of snapshot.indexes) if (held.size > input.capacityRooms) {
      const [date, index] = key.split('|');
      throw new HttpError(409, 'ROOM_CAPACITY_CONFLICT',
        'Review, reschedule or cancel the listed appointments before reducing capacity.',
        { current, date, time: `${String(Math.floor(Number(index) * 15 / 60)).padStart(2, '0')}:${String(Number(index) * 15 % 60).padStart(2, '0')}`, affectedBookings: [...held.values()] });
    }
    await connection.execute('UPDATE booking_capacity SET capacity_rooms=?,capacity_revision=capacity_revision+1 WHERE id=1', [input.capacityRooms]);
    await recordAdminAudit(connection, { actor, action: 'BOOKING_CAPACITY_UPDATED', subjectType: 'BOOKING_CAPACITY', subjectId: 1,
      details: { before: current.capacityRooms, after: input.capacityRooms, capacityRevision: current.capacityRevision + 1 } });
    const publicFactsRevision = await bumpRevision(connection);
    await connection.commit(); transaction = false;
    return { capacityRooms: input.capacityRooms, capacityRevision: current.capacityRevision + 1, publicFactsRevision };
  } catch (error) { if (transaction) await connection.rollback(); throw error; }
  finally { if (locked) await releaseScheduleLock(connection); connection.release(); }
}
