const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const iso = date => date.toISOString().slice(0, 10);
const fromIso = value => new Date(`${value}T00:00:00Z`);
const addDays = (value, days) => { const date = fromIso(value); date.setUTCDate(date.getUTCDate() + days); return iso(date); };
const clock = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const dateLabel = (value, options) => new Intl.DateTimeFormat('en-ZA', { timeZone: 'UTC', ...options }).format(fromIso(value));
const statusLabel = value => ({ REQUESTED: 'Requested', CONFIRMED: 'Confirmed', CANCELLED: 'Cancelled', REJECTED: 'Rejected' })[value] || 'Requested';

export function calendarRange(anchor, view) {
  const date = fromIso(anchor);
  if (view === 'day') return { from: anchor, to: anchor, dates: [anchor] };
  if (view === 'month') {
    const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    const dates = Array.from({ length: last.getUTCDate() }, (_, index) => addDays(iso(first), index));
    return { from: iso(first), to: iso(last), dates };
  }
  const monday = addDays(anchor, -((date.getUTCDay() + 6) % 7));
  return { from: monday, to: addDays(monday, 6), dates: Array.from({ length: 7 }, (_, index) => addDays(monday, index)) };
}

export function moveCalendar(anchor, view, step, preferredDay) {
  if (view === 'day') return addDays(anchor, step);
  if (view === 'week') return addDays(anchor, 7 * step);
  const date = fromIso(anchor);
  const day = Math.min(31, Math.max(1, Number(preferredDay) || date.getUTCDate()));
  const moved = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + step, 1));
  const last = new Date(Date.UTC(moved.getUTCFullYear(), moved.getUTCMonth() + 1, 0)).getUTCDate();
  moved.setUTCDate(Math.min(day, last));
  return iso(moved);
}

function timeOf(booking, services) {
  const match = /^(\d{2}):(\d{2})/.exec(String(booking.time || ''));
  const start = match ? Number(match[1]) * 60 + Number(match[2]) : 0;
  const saved = booking.submittedFacts || {};
  const service = services.find(item => Number(item.id) === Number(booking.serviceId));
  const snapshotDuration = Number(saved.originalDurationMinutes);
  const currentDuration = Number(service?.durationMinutes);
  const held = Number(booking.currentHeldEndMinute);
  const active = ['REQUESTED', 'CONFIRMED'].includes(booking.status);
  const nowParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const now = Object.fromEntries(nowParts.map(part => [part.type, part.value]));
  const today = `${now.year}-${now.month}-${now.day}`;
  const nowMinute = Number(now.hour) * 60 + Number(now.minute);
  const futureActive = active && (booking.date > today || (booking.date === today && start > nowMinute));
  const duration = futureActive && currentDuration > 0 ? currentDuration : snapshotDuration > 0 ? snapshotDuration : currentDuration || 0;
  const end = Math.min(1440, start + duration);
  const gap = active && Number.isFinite(held) && held > end ? Math.min(180, held - end) : 0;
  return { start, end, duration, gap, verified: (futureActive && currentDuration > 0) || snapshotDuration > 0 };
}

function appointmentButton(booking, services, startHour, lane, lanes) {
  const t = timeOf(booking, services);
  const active = ['REQUESTED', 'CONFIRMED'].includes(booking.status);
  const top = Math.max(0, (t.start - startHour * 60) * 1.2);
  const sessionHeight = Math.max(18, t.duration * 1.2);
  const gapHeight = t.gap * 1.2;
  const endText = t.duration ? clock(t.end) : 'end to verify';
  const namedStatus = statusLabel(booking.status);
  const label = `${booking.reference || `Booking ${booking.id}`}, ${booking.therapistName || 'therapist to assign'}, ${booking.name || 'Client'}, ${booking.serviceName || 'treatment'}, ${clock(t.start)} to ${endText}, ${namedStatus}${t.gap ? `, ${t.gap} minute studio gap after` : ''}`;
  return `<button type="button" class="admin-calendar-booking admin-calendar-booking--${esc(String(booking.status || 'REQUESTED').toLowerCase())}${active ? '' : ' is-released'}" data-calendar-booking="${Number(booking.id)}" style="--cal-top:${top}px;--cal-session:${sessionHeight}px;--cal-gap:${gapHeight}px;--cal-lane:${lane};--cal-lanes:${lanes}" aria-label="${esc(label)}" title="${esc(label)}"><span class="admin-calendar-session"><strong>${esc(clock(t.start))}–${esc(endText)}</strong><em>${esc(booking.reference || `Booking ${booking.id}`)}</em><small>${esc(namedStatus)} · ${esc(booking.therapistName || 'Therapist to assign')}</small></span>${t.gap ? `<span class="admin-calendar-gap" aria-hidden="true">${t.gap}m gap</span>` : ''}</button>`;
}

function timelineDay(date, records, services, startHour, height, view) {
  const ordered = [...records].sort((a, b) => timeOf(a, services).start - timeOf(b, services).start || Number(a.id) - Number(b.id));
  const laneEnds = [];
  const placed = ordered.map(booking => {
    const t = timeOf(booking, services);
    const end = t.end + t.gap;
    let lane = laneEnds.findIndex(last => last <= t.start);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(end); } else laneEnds[lane] = end;
    return { booking, lane };
  });
  const lanes = Math.max(1, laneEnds.length);
  const heading = esc(dateLabel(date, { weekday: 'short', day: 'numeric' }));
  const openDay = view === 'week'
    ? `<button type="button" class="admin-calendar-day-link" data-calendar-day="${date}" aria-label="Open ${esc(dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' }))} day view">${heading}</button>`
    : `<strong>${heading}</strong>`;
  return `<section class="admin-calendar-day" aria-label="${esc(dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' }))}"><div class="admin-calendar-day-head">${openDay}<span>${records.length} ${records.length === 1 ? 'appointment' : 'appointments'}</span></div><div class="admin-calendar-track" style="--cal-height:${height}px">${placed.map(({ booking, lane }) => appointmentButton(booking, services, startHour, lane, lanes)).join('')}</div></section>`;
}

function timeline(range, records, services, view) {
  const times = records.map(item => timeOf(item, services)).filter(item => item.duration > 0);
  const startHour = Math.max(0, Math.min(8, ...times.map(item => Math.floor(item.start / 60))));
  const endHour = Math.min(24, Math.max(18, ...times.map(item => Math.ceil((item.end + item.gap) / 60))));
  const height = (endHour - startHour) * 72;
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, index) => startHour + index);
  const weekList = view === 'week' ? `<section class="admin-calendar-week-list" aria-labelledby="admin-calendar-week-list-title"><h3 id="admin-calendar-week-list-title">Appointments this week</h3><p>Open an appointment here when its time block is narrow.</p><ol>${[...records].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time).localeCompare(String(b.time))).map(item => `<li><button type="button" data-calendar-booking="${Number(item.id)}" aria-label="Open ${esc(statusLabel(item.status))} appointment ${esc(item.reference || `Booking ${item.id}`)} on ${esc(dateLabel(item.date, { weekday: 'long', day: 'numeric', month: 'long' }))} at ${esc(item.time || '')}"><span>${esc(dateLabel(item.date, { weekday: 'short', day: 'numeric' }))} · ${esc(item.time || '')}</span><strong>${esc(item.reference || `Booking ${item.id}`)} · ${esc(item.serviceName || 'Treatment')}</strong><small>${esc(statusLabel(item.status))} · ${esc(item.therapistName || 'Therapist to assign')}</small></button></li>`).join('')}</ol></section>` : '';
  const grid = `<div class="admin-calendar-scroll" role="region" aria-label="Appointment ${view} calendar" tabindex="0"><div class="admin-calendar-timeline admin-calendar-timeline--${view}"><div class="admin-calendar-hours"><div class="admin-calendar-day-head" aria-hidden="true">TIME</div><div class="admin-calendar-hour-track" style="--cal-height:${height}px">${hours.map(hour => `<span style="top:${(hour - startHour) * 72}px">${clock(hour * 60)}</span>`).join('')}</div></div>${range.dates.map(date => timelineDay(date, records.filter(item => item.date === date), services, startHour, height, view)).join('')}</div></div>`;
  return view === 'week' ? `<div class="admin-calendar-week-content">${weekList}${grid}</div>` : grid;
}

function monthGrid(range, records, services) {
  const first = (fromIso(range.from).getUTCDay() + 6) % 7;
  const blanks = Array.from({ length: first }, () => '<div class="admin-calendar-month-empty" aria-hidden="true"></div>').join('');
  return `<div class="admin-calendar-month" role="region" tabindex="0" aria-label="${esc(dateLabel(range.from, { month: 'long', year: 'numeric' }))} appointments"><div class="admin-calendar-month-weekdays" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => `<span>${day}</span>`).join('')}</div><div class="admin-calendar-month-cells">${blanks}${range.dates.map(date => {
    const day = records.filter(item => item.date === date).sort((a, b) => timeOf(a, services).start - timeOf(b, services).start);
    return `<section class="admin-calendar-month-day" aria-label="${esc(dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' }))}, ${day.length} appointments"><button type="button" data-calendar-day="${date}" class="admin-calendar-month-date" aria-label="Open ${esc(dateLabel(date, { day: 'numeric', month: 'long' }))} day view">${Number(date.slice(-2))}</button>${day.length ? `<span class="admin-calendar-month-count" aria-hidden="true">${day.length}</span>` : ''}${day.slice(0, 3).map(item => `<button type="button" data-calendar-booking="${Number(item.id)}" class="admin-calendar-month-event admin-calendar-month-event--${esc(String(item.status || 'REQUESTED').toLowerCase())}" aria-label="Open ${esc(statusLabel(item.status))} ${esc(item.name || 'client')} appointment at ${esc(item.time || '')}"><strong>${esc(item.time || '')}</strong> ${esc(statusLabel(item.status))} · ${esc(item.serviceName || 'Treatment')}</button>`).join('')}${day.length > 3 ? `<button type="button" data-calendar-day="${date}" class="admin-calendar-more" aria-label="Open all ${day.length} appointments on ${esc(dateLabel(date, { day: 'numeric', month: 'long' }))} in day view">+${day.length - 3} more · open day</button>` : ''}</section>`;
  }).join('')}</div></div>`;
}

export function renderBookingCalendar({ items, services, therapists, view, anchor, status, therapist, today }) {
  const range = calendarRange(anchor, view);
  const filtered = items.filter(item => (status === 'all' || item.status === status) && (therapist === 'all' || String(item.therapistId) === therapist));
  const title = view === 'day' ? dateLabel(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : view === 'month' ? dateLabel(range.from, { month: 'long', year: 'numeric' })
      : `${dateLabel(range.from, { day: 'numeric', month: 'short' })} – ${dateLabel(range.to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const activeCount = filtered.filter(item => ['REQUESTED', 'CONFIRMED'].includes(item.status)).length;
  const controls = `<div class="admin-calendar-controls"><div class="admin-calendar-view" role="group" aria-label="Calendar view">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([id, label]) => `<button type="button" data-calendar-view="${id}" class="${view === id ? 'is-current' : ''}" aria-pressed="${view === id}">${label}</button>`).join('')}</div><div class="admin-calendar-navigation"><button type="button" data-calendar-move="-1" aria-label="Previous ${view}">←</button><button type="button" data-calendar-today>Today</button><button type="button" data-calendar-move="1" aria-label="Next ${view}">→</button></div><div class="admin-calendar-filters"><label>Status<select data-calendar-filter="status"><option value="all" ${status === 'all' ? 'selected' : ''}>All statuses</option>${[['REQUESTED', 'Requested'], ['CONFIRMED', 'Confirmed'], ['CANCELLED', 'Cancelled'], ['REJECTED', 'Rejected']].map(([id, label]) => `<option value="${id}" ${status === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label>Therapist<select data-calendar-filter="therapist"><option value="all" ${therapist === 'all' ? 'selected' : ''}>All therapists</option>${therapists.map(person => `<option value="${Number(person.id)}" ${therapist === String(person.id) ? 'selected' : ''}>${esc(person.name)}</option>`).join('')}</select></label></div></div>`;
  const empty = view === 'month'
    ? '<div class="admin-calendar-empty admin-calendar-empty--month" role="status"><strong>No appointments match this month.</strong><p>Choose a date in the calendar to review that day, or try another month or filter.</p></div>'
    : '<div class="admin-calendar-empty" role="status"><strong>No appointments match this view.</strong><p>Try another date, status or therapist. New requests will appear here after they are saved.</p></div>';
  const emptyWeek = `<div class="admin-calendar-empty admin-calendar-empty--week" role="status"><strong>No appointments match this week.</strong><p>Choose a day to review its schedule, or try another week or filter.</p><div class="admin-calendar-week-dates" role="group" aria-label="Days in this week">${range.dates.map(date => `<button type="button" data-calendar-day="${date}" aria-label="Open ${esc(dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' }))} day view"><span>${esc(dateLabel(date, { weekday: 'short' }))}</span><strong>${Number(date.slice(-2))}</strong></button>`).join('')}</div></div>`;
  const body = view === 'month' ? `${filtered.length ? '' : empty}${monthGrid(range, filtered, services)}`
    : filtered.length ? timeline(range, filtered, services, view) : view === 'week' ? emptyWeek : empty;
  return { filtered, range, markup: `<section class="admin-calendar-panel" aria-labelledby="admin-calendar-title"><div class="admin-calendar-intro"><div><span class="admin-kicker">BOOKING WORKSPACE</span><h2 id="admin-calendar-title" tabindex="-1">${esc(title)}</h2><p>${activeCount} active ${activeCount === 1 ? 'appointment' : 'appointments'} shown in this view. Blocks show treatment time; the lighter tail shows the studio gap. Cancelled and rejected requests no longer hold a slot.</p></div><div class="admin-calendar-key" role="group" aria-label="Status legend"><span class="is-requested">Requested</span><span class="is-confirmed">Confirmed</span><span class="is-cancelled">Cancelled</span><span class="is-rejected">Rejected</span></div></div>${controls}${body}<p class="admin-calendar-note">Select a booking to open its details and actions below. The calendar shows saved requests; availability is still calculated by the booking rules.</p></section>` };
}
