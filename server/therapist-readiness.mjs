import { settings } from './db.mjs';
import { capacityState, runtimeCapacity } from './booking-capacity.mjs';
import { notificationReadiness } from './notifications.mjs';
import { publicServiceFacts, southAfricaDate } from './service-facts.mjs';
import { calendarReady, hasBookableWindow } from './therapist-calendar.mjs';

// This is explanatory CMS state, not a second public slot engine. Public choices
// come from publicServiceFacts and a possible span comes from hasBookableWindow.
// Occupancy and the selected date are still decided by the public availability API.
export async function therapistReadiness(db, rows, calendarFor) {
  const result = new Map();
  if (!rows.length) return result;
  const [config, capacity, notices, reconciled, facts] = await Promise.all([
    settings(db), capacityState(db), notificationReadiness(db), calendarReady(db), publicServiceFacts(db),
  ]);
  const globalBlockers = [];
  if (!config.booking_enabled || !capacity.activationLatch) globalBlockers.push('Open live requests after reviewing setup');
  if (!capacity.capacityRooms) globalBlockers.push('Set studio treatment-space capacity');
  if (!Object.values(config.opening_hours || {}).some(hours => Array.isArray(hours) && hours.length)) globalBlockers.push('Set studio weekly hours');
  if (!reconciled) globalBlockers.push('Reconcile therapist calendars');
  if (!notices.ready) globalBlockers.push('Restore booking email readiness');
  const room = !globalBlockers.length ? await runtimeCapacity(db, config.booking_enabled) : { ready: false };
  if (!room.ready && !globalBlockers.length) globalBlockers.push('Review studio capacity and booking setup');
  const ids = rows.map(row => Number(row.id));
  const marks = ids.map(() => '?').join(',');
  const today = southAfricaDate();
  const [eligible] = await db.execute(`SELECT DISTINCT e.therapist_id,s.id AS service_id
    FROM therapist_service_eligibility e
    JOIN services s ON s.id=e.service_id AND s.active=1
    JOIN service_offers o ON o.service_id=s.id AND o.active=1
      AND (o.effective_from IS NULL OR o.effective_from<=?)
      AND (o.effective_to IS NULL OR o.effective_to>=?)
    WHERE e.therapist_id IN (${marks})`, [today, today, ...ids]);
  const offeredByTherapist = new Map(ids.map(id => [id, new Set()]));
  for (const row of eligible) offeredByTherapist.get(Number(row.therapist_id))?.add(Number(row.service_id));
  for (const row of rows) {
    const id = Number(row.id);
    const active = Boolean(row.active);
    const offered = offeredByTherapist.get(id);
    const calendar = calendarFor(id);
    const workingCalendar = Object.values(calendar.weeklyHours || {}).some(hours => Array.isArray(hours) && hours.length)
      || calendar.overrides.some(item => Array.isArray(item.windows) && item.windows.length);
    const publicServices = facts.services.filter(service => offered.has(Number(service.id))
      && service.offer && service.therapists.some(person => Number(person.id) === id));
    const intersectsStudio = active && workingCalendar && publicServices.length
      ? await hasBookableWindow(db, config.opening_hours, config.closed_dates,
        publicServices.map(service => ({ ...service, therapists: service.therapists.filter(person => Number(person.id) === id) }))) : false;
    const missing = [];
    if (!active) missing.push('Set Active on team when ready');
    if (!offered.size) missing.push('Get treatment eligibility and a current offer approved');
    if (!workingCalendar) missing.push('Set this therapist’s working calendar');
    if (active && offered.size && workingCalendar && !intersectsStudio)
      missing.push('Find an overlapping studio and therapist window in the next 60 days');
    result.set(id, { activeOnTeam: active, approvedOfferedTreatment: Boolean(offered.size),
      workingCalendar, publicChoice: Boolean(publicServices.length), intersectsStudio,
      potentialPublicTimes: Boolean(intersectsStudio && room.ready && !globalBlockers.length),
      missing, globalBlockers });
  }
  return result;
}
