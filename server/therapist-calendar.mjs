import { bad, HttpError, integer, string } from './api-utils.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';
import { recordAdminAudit } from './operations.mjs';
import { appointmentOfferSupported, bumpRevision, southAfricaDate } from './service-facts.mjs';
import { lockContentSourceReview } from './content-sources.mjs';

const emptyWeek = () => Object.fromEntries(Array.from({ length: 7 }, (_, day) => [day, []]));
const today = southAfricaDate;
const addDays = (date, days) => { const value = new Date(`${date}T00:00:00Z`); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10); };
const weekday = date => new Date(`${date}T00:00:00Z`).getUTCDay();
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
const minute = value => { const [hour, part] = value.split(':').map(Number); return hour * 60 + part; };
const label = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

function validWindows(rows, name) {
  if (!Array.isArray(rows) || rows.length > 3) throw bad(`${name} must have no more than three working windows.`);
  let priorEnd = -1;
  return rows.map(pair => {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string'
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(pair[0]) || !/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(pair[1]))
      throw bad(`Enter valid ${name} times. 24:00 is allowed only as an end.`);
    const start = minute(pair[0]); const end = minute(pair[1]);
    if (start >= end || start < priorEnd) throw bad(`${name} windows must be ordered and must not overlap.`);
    priorEnd = end;
    return [pair[0], pair[1]];
  });
}

function validWeek(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('Enter weekly therapist hours.');
  const result = emptyWeek();
  for (let day = 0; day < 7; day++) result[day] = validWindows(value[day] ?? value[String(day)] ?? [], `Day ${day}`);
  if (Object.keys(value).some(key => !/^[0-6]$/.test(key))) throw bad('Choose valid weekdays.');
  return result;
}

function validOverrides(value) {
  if (!Array.isArray(value) || value.length > 60) throw bad('Choose no more than 60 dated therapist changes.');
  const start = today(); const end = addDays(start, 60); const dates = new Set();
  return value.map(item => {
    const date = item?.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
      || date < start || date > end || dates.has(date)) throw bad('Choose unique dates within the next 60 days.');
    dates.add(date);
    return { date, windows: validWindows(item.windows, `${date} hours`), reason: string(item.reason ?? '', 'Reason', 240, false) || '' };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

function model(row, overrides = []) {
  return { configured: Boolean(row), revision: Number(row?.revision || 0),
    weeklyHours: row ? parse(row.weekly_hours) : emptyWeek(), overrides };
}

export async function ensureTherapistCalendarSchema(db) {
  const [[applied]] = await db.execute("SELECT version FROM schema_migrations WHERE version='011-therapist-calendar-notices'");
  if (applied) return;
  const [[live]] = await db.execute("SELECT setting_value FROM site_settings WHERE setting_key='booking_enabled'");
  if (live && parse(live.setting_value) === true) {
    throw new Error('Pause live booking with the old CMS and drain old app/worker instances before therapist-calendar migration.');
  }
  await db.query(`CREATE TABLE IF NOT EXISTS therapist_calendars (
    therapist_id INT PRIMARY KEY, weekly_hours JSON NOT NULL, revision BIGINT NOT NULL DEFAULT 1,
    updated_by INT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (therapist_id) REFERENCES therapists(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await db.query(`CREATE TABLE IF NOT EXISTS therapist_date_overrides (
    therapist_id INT NOT NULL, work_date DATE NOT NULL, windows_json JSON NOT NULL, reason VARCHAR(240) NOT NULL DEFAULT '',
    updated_by INT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (therapist_id,work_date), FOREIGN KEY (therapist_id) REFERENCES therapists(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  const [fingerprintColumn] = await db.query("SHOW COLUMNS FROM bookings LIKE 'request_fingerprint'");
  if (!fingerprintColumn.length) await db.query('ALTER TABLE bookings ADD COLUMN request_fingerprint CHAR(64) NULL');
  await db.query("ALTER TABLE notification_outbox MODIFY event_type ENUM('REQUEST','CONFIRM','REMINDER','ENQUIRY','STATUS_CHANGED') NOT NULL");
  await db.execute("INSERT INTO site_settings (setting_key,setting_value) VALUES ('therapist_calendar_reconciled','false') ON DUPLICATE KEY UPDATE setting_key=setting_key");
  await db.execute('INSERT INTO schema_migrations (version) VALUES (?) ON DUPLICATE KEY UPDATE version=version', ['011-therapist-calendar-notices']);
}

export async function calendarReady(db) {
  const [[migration]] = await db.execute("SELECT version FROM schema_migrations WHERE version='011-therapist-calendar-notices'");
  if (!migration) return false;
  const [[row]] = await db.execute("SELECT setting_value FROM site_settings WHERE setting_key='therapist_calendar_reconciled'");
  return row ? parse(row.setting_value) === true : false;
}

export async function hasCalendarWorkingHours(db, therapistIds = null) {
  const ids = therapistIds == null ? null : [...new Set(therapistIds.map(Number).filter(Number.isSafeInteger))];
  if (ids && !ids.length) return false;
  const filter = ids ? ` AND therapist_id IN (${ids.map(() => '?').join(',')})` : '';
  const [weekly] = await db.execute(`SELECT weekly_hours FROM therapist_calendars WHERE 1=1${filter}`, ids || []);
  if (weekly.some(row => Object.values(parse(row.weekly_hours)).some(windows => Array.isArray(windows) && windows.length))) return true;
  const [[dated]] = await db.execute(`SELECT COUNT(*) AS n FROM therapist_date_overrides
    WHERE work_date>=? AND work_date<=? AND JSON_LENGTH(windows_json)>0${filter}`,
  [today(), addDays(today(), 60), ...(ids || [])]);
  return Number(dated.n) > 0;
}

// The live switch needs a real studio/therapist/treatment intersection within the public horizon.
export async function hasBookableWindow(db, openingHours, closedDates, services, now = new Date()) {
  const offered = services.filter(row => row.offer && row.therapists?.length);
  const ids = [...new Set(offered.flatMap(row => row.therapists.map(person => Number(person.id))))];
  if (!ids.length) return false;
  const marks = ids.map(() => '?').join(',');
  const startDate = southAfricaDate(now); const lastDate = addDays(startDate, 60);
  const [calendars] = await db.execute(`SELECT therapist_id,weekly_hours FROM therapist_calendars WHERE therapist_id IN (${marks})`, ids);
  const [dated] = await db.execute(`SELECT therapist_id,work_date,windows_json FROM therapist_date_overrides
    WHERE work_date>=? AND work_date<=? AND therapist_id IN (${marks})`, [startDate,lastDate,...ids]);
  const weeks = new Map(calendars.map(row => [Number(row.therapist_id), parse(row.weekly_hours)]));
  const overrides = new Map(dated.map(row => [`${row.therapist_id}:${row.work_date}`, parse(row.windows_json)]));
  const closures = new Set(closedDates || []);
  for (let offset = 0; offset <= 60; offset++) {
    const date = addDays(startDate, offset);
    if (closures.has(date)) continue;
    const studio = openingHours?.[weekday(date)] || [];
    if (!studio.length) continue;
    const studioWindows = studio.map(([open,close]) => [minute(open),minute(close)]);
    for (const service of offered) {
      const length = Math.ceil((Number(service.durationMinutes ?? service.duration_minutes) +
        Number(service.bufferMinutes ?? service.buffer_minutes)) / 15) * 15;
      if (!Number.isFinite(length) || length <= 0) continue;
      for (const person of service.therapists) {
        const id = Number(person.id); const week = weeks.get(id);
        if (!week) continue;
        const therapist = overrides.get(`${id}:${date}`) ?? week[weekday(date)] ?? [];
        const working = therapist.map(([open,close]) => [minute(open),minute(close)]);
        for (const [open,close] of studioWindows) {
          for (let start = Math.ceil(open / 30) * 30; start + length <= close; start += 30) {
            if (Date.parse(`${date}T${label(start)}:00+02:00`) < now.getTime() + 12 * 60 * 60 * 1000) continue;
            if (wholeHeldSpanFits(working,start,start+length)) return true;
          }
        }
      }
    }
  }
  return false;
}

export async function therapistWindowsFor(db, date, therapistIds) {
  const ids = [...new Set(therapistIds.map(Number).filter(Number.isSafeInteger))];
  const result = new Map(ids.map(id => [id, []]));
  if (!ids.length) return result;
  const marks = ids.map(() => '?').join(',');
  const [calendars] = await db.execute(`SELECT therapist_id,weekly_hours FROM therapist_calendars WHERE therapist_id IN (${marks})`, ids);
  const [overrides] = await db.execute(`SELECT therapist_id,windows_json FROM therapist_date_overrides WHERE work_date=? AND therapist_id IN (${marks})`, [date, ...ids]);
  const override = new Map(overrides.map(row => [Number(row.therapist_id), parse(row.windows_json)]));
  for (const row of calendars) {
    const id = Number(row.therapist_id);
    const week = parse(row.weekly_hours);
    const windows = override.has(id) ? override.get(id) : week?.[weekday(date)] ?? [];
    result.set(id, windows.map(([start, end]) => [minute(start), minute(end)]));
  }
  return result;
}

export function wholeHeldSpanFits(windows, start, end) {
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= 1440 && end > start
    && (windows || []).some(([open, close]) => start >= open && end <= close);
}

export async function listTherapistCalendars(db) {
  const [calendars] = await db.query('SELECT therapist_id,weekly_hours,revision FROM therapist_calendars');
  const [overrides] = await db.query('SELECT therapist_id,work_date,windows_json,reason FROM therapist_date_overrides WHERE work_date>=? AND work_date<=? ORDER BY work_date', [today(), addDays(today(), 60)]);
  const byId = new Map(calendars.map(row => [Number(row.therapist_id), row]));
  const exceptionMap = new Map();
  for (const row of overrides) {
    const id = Number(row.therapist_id); if (!exceptionMap.has(id)) exceptionMap.set(id, []);
    exceptionMap.get(id).push({ date: row.work_date, windows: parse(row.windows_json), reason: row.reason });
  }
  return id => model(byId.get(Number(id)), exceptionMap.get(Number(id)) || []);
}

async function affectedFutureBookings(db, id, proposedWeek, proposedOverrides) {
  const [rows] = await db.execute(`SELECT id,reference,booking_date,start_minute,end_minute FROM bookings
    WHERE therapist_id=? AND status IN ('REQUESTED','CONFIRMED') AND booking_date>=?
    ORDER BY booking_date,start_minute,id FOR UPDATE`, [id, today()]);
  const overrides = new Map(proposedOverrides.map(row => [row.date, row.windows]));
  return rows.filter(row => {
    if (Date.parse(`${row.booking_date}T${label(row.start_minute)}:00+02:00`) <= Date.now()) return false;
    const windows = overrides.has(row.booking_date) ? overrides.get(row.booking_date) : proposedWeek[weekday(row.booking_date)] || [];
    return !wholeHeldSpanFits(windows.map(([start,end]) => [minute(start),minute(end)]), Number(row.start_minute), Number(row.end_minute));
  }).map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: label(row.start_minute) }));
}

async function allFutureBookingsCovered(db) {
  const businessDate = today();
  const [candidates] = await db.query(`SELECT b.id,b.therapist_id,b.service_id,b.booking_date,b.start_minute,b.end_minute,b.submitted_fact_snapshot_json,
    s.active AS service_active,t.active AS therapist_active,e.therapist_id AS eligible,
    EXISTS(SELECT 1 FROM service_offers o WHERE o.service_id=b.service_id AND o.active=1
      AND (o.effective_from IS NULL OR o.effective_from<=?)
      AND (o.effective_to IS NULL OR o.effective_to>=?)) AS offer_ready
    FROM bookings b JOIN services s ON s.id=b.service_id JOIN therapists t ON t.id=b.therapist_id
    LEFT JOIN therapist_service_eligibility e ON e.therapist_id=b.therapist_id AND e.service_id=b.service_id
    WHERE b.status IN ('REQUESTED','CONFIRMED') AND b.booking_date>=?`, [businessDate,businessDate,businessDate]);
  const now = Date.now();
  const rows = candidates.filter(row => Date.parse(`${row.booking_date}T${label(row.start_minute)}:00+02:00`) > now);
  for (const row of rows) row.supported = Boolean(row.offer_ready)
    || await appointmentOfferSupported(db, row, Number(row.service_id));
  const [[hoursSetting]] = await db.execute("SELECT setting_value FROM site_settings WHERE setting_key='opening_hours'");
  const [[closuresSetting]] = await db.execute("SELECT setting_value FROM site_settings WHERE setting_key='closed_dates'");
  const studio = hoursSetting ? parse(hoursSetting.setting_value) : emptyWeek();
  const closures = closuresSetting ? parse(closuresSetting.setting_value) : [];
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.booking_date)) grouped.set(row.booking_date, new Set());
    grouped.get(row.booking_date).add(Number(row.therapist_id));
  }
  const cache = new Map();
  for (const [date, ids] of grouped) cache.set(date, await therapistWindowsFor(db, date, [...ids]));
  return rows.every(row => {
    const start = Number(row.start_minute); const end = Number(row.end_minute);
    const dayWindows = studio?.[weekday(row.booking_date)] || [];
    return !closures.includes(row.booking_date) && Boolean(row.service_active) && Boolean(row.therapist_active)
      && row.eligible != null && row.supported
      && wholeHeldSpanFits(dayWindows.map(([open, close]) => [minute(open),minute(close)]), start, end)
      && wholeHeldSpanFits(cache.get(row.booking_date).get(Number(row.therapist_id)), start, end);
  });
}

export async function saveTherapistCalendar(db, id, input, actor) {
  const therapistId = integer(id, 'Therapist', 1, 1000000);
  const week = validWeek(input.weeklyHours);
  const overrides = validOverrides(input.overrides ?? []);
  const expectedRevision = integer(input.expectedRevision, 'Calendar revision', 0, Number.MAX_SAFE_INTEGER);
  const connection = await db.getConnection(); let locked = false; let inTransaction = false;
  try {
    await acquireScheduleLock(connection); locked = true;
    await connection.beginTransaction(); inTransaction = true;
    await lockContentSourceReview(connection);
    const [[therapist]] = await connection.execute('SELECT id FROM therapists WHERE id=? FOR UPDATE', [therapistId]);
    if (!therapist) throw new HttpError(404, 'NOT_FOUND', 'Therapist not found.');
    const [[existing]] = await connection.execute('SELECT revision FROM therapist_calendars WHERE therapist_id=? FOR UPDATE', [therapistId]);
    const current = Number(existing?.revision || 0);
    if (current !== expectedRevision) throw new HttpError(409, 'CALENDAR_CONFLICT', 'This therapist calendar changed. Reload its saved hours before editing again.', { currentRevision: current });
    const affectedBookings = await affectedFutureBookings(connection, therapistId, week, overrides);
    if (affectedBookings.length) throw new HttpError(409, 'THERAPIST_SCHEDULE_CONFLICT',
      `${affectedBookings.length} future appointment${affectedBookings.length === 1 ? '' : 's'} would be outside this therapist's hours. Reschedule or cancel them first.`, { affectedBookings });
    await connection.execute(`INSERT INTO therapist_calendars (therapist_id,weekly_hours,revision,updated_by)
      VALUES (?,?,1,?) ON DUPLICATE KEY UPDATE weekly_hours=VALUES(weekly_hours),revision=revision+1,updated_by=VALUES(updated_by)`,
      [therapistId, JSON.stringify(week), actor.id]);
    await connection.execute('DELETE FROM therapist_date_overrides WHERE therapist_id=?', [therapistId]);
    for (const item of overrides) await connection.execute(`INSERT INTO therapist_date_overrides
      (therapist_id,work_date,windows_json,reason,updated_by) VALUES (?,?,?,?,?)`,
      [therapistId, item.date, JSON.stringify(item.windows), item.reason, actor.id]);
    const covered = await allFutureBookingsCovered(connection);
    await connection.execute(`UPDATE site_settings SET setting_value=? WHERE setting_key='therapist_calendar_reconciled'`, [JSON.stringify(covered)]);
    const revision = await bumpRevision(connection);
    await recordAdminAudit(connection, { actor, action: 'THERAPIST_CALENDAR_UPDATED', subjectType: 'THERAPIST', subjectId: therapistId,
      details: { calendarRevision: current + 1, weeklyHours: week, overrides, allFutureBookingsCovered: covered } });
    await connection.commit(); inTransaction = false;
    return { id: therapistId, saved: true, calendar: model({ weekly_hours: week, revision: current + 1 }, overrides),
      calendarReconciled: covered, publicFactsRevision: revision };
  } catch (error) { if (inTransaction) await connection.rollback(); throw error; }
  finally { if (locked) await releaseScheduleLock(connection); connection.release(); }
}
