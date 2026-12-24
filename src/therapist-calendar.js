const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const dateLimit = today => {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 60);
  return date.toISOString().slice(0, 10);
};
const hasWorkingHours = calendar => Boolean(calendar?.configured && (
  Object.values(calendar.weeklyHours || {}).some(windows => Array.isArray(windows) && windows.length) ||
  (calendar.overrides || []).some(item => Array.isArray(item.windows) && item.windows.length)
));

function windowRows(windows, disabled = false) {
  return `<div class="admin-calendar-windows">${(windows.length ? windows : [['', '']]).map(([start, end], index) => `<div class="admin-window-row" data-calendar-window><label>From<input data-calendar-start type="time" value="${escapeHtml(start)}" ${disabled ? 'disabled' : 'required'}></label><label>Until<input data-calendar-end type="text" inputmode="numeric" pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]|24:00" placeholder="HH:MM or 24:00" value="${escapeHtml(end)}" ${disabled ? 'disabled' : 'required'}></label>${windows.length > 1 ? `<button type="button" class="admin-window-remove" data-calendar-action="remove-window" data-index="${index}" aria-label="Remove time window ${index + 1}">Remove</button>` : ''}</div>`).join('')}</div>${windows.length < 3 ? `<button type="button" class="admin-window-add" data-calendar-action="add-window" ${disabled ? 'disabled' : ''}>+ Add time window</button>` : ''}`;
}

function overrideCard(item) {
  const open = Array.isArray(item.windows) && item.windows.length > 0;
  return `<fieldset class="admin-calendar-override" data-calendar-override="${escapeHtml(item.date)}"><legend>${escapeHtml(item.date)}</legend><div class="admin-calendar-override-head"><label>On this date<select data-calendar-mode><option value="off" ${open ? '' : 'selected'}>Therapist off</option><option value="hours" ${open ? 'selected' : ''}>Different hours</option></select></label><button type="button" class="admin-window-remove" data-calendar-action="remove-override" aria-label="Remove exception on ${escapeHtml(item.date)}">Remove date</button></div><label>Reason for your team<input data-calendar-reason maxlength="160" value="${escapeHtml(item.reason || '')}" placeholder="Leave, special hours…"></label><div data-calendar-window-area ${open ? '' : 'hidden'}>${windowRows(open ? item.windows : [['', '']], !open)}</div></fieldset>`;
}

function therapistForm(therapist, today) {
  const calendar = therapist.calendar || { configured: false, revision: 0, weeklyHours: {}, overrides: [] };
  const configured = hasWorkingHours(calendar);
  return `<form class="admin-panel admin-booking-section admin-therapist-calendar" data-therapist-calendar="${Number(therapist.id)}" data-revision="${Number(calendar.revision) || 0}" data-dirty="false"><div class="admin-panel-heading"><span class="admin-kicker">THERAPIST CALENDAR</span><h3>${escapeHtml(therapist.name)}</h3><p>Set this therapist's own working hours. Studio hours and closures still apply. Saving an absence will not move an existing appointment.</p></div><p class="admin-calendar-state ${configured ? 'is-ready' : 'is-unconfigured'}" role="status">${configured ? 'Working hours configured' : calendar.configured ? 'All days off. No online times can be offered for this therapist.' : 'Not configured. This therapist cannot supply an online time yet.'}</p><div class="admin-calendar-days">${days.map((day, index) => { const windows = calendar.weeklyHours?.[index] || []; const open = windows.length > 0; return `<fieldset class="admin-calendar-day" data-calendar-day="${index}"><legend>${day}</legend><label class="admin-day-switch"><input type="checkbox" data-calendar-open ${open ? 'checked' : ''}><span>Working</span><small>${open ? 'On' : 'Off'}</small></label><div data-calendar-window-area ${open ? '' : 'hidden'}>${windowRows(windows, !open)}</div></fieldset>`; }).join('')}</div><div class="admin-calendar-exceptions"><div class="admin-panel-heading"><span class="admin-kicker">DATED EXCEPTIONS</span><h4>Days off or different hours</h4><p>A dated exception replaces this therapist's normal hours on that date, within the next 60 days.</p></div><div class="admin-calendar-override-add"><label>Date<input data-calendar-new-date type="date" min="${today}" max="${dateLimit(today)}"></label><button type="button" class="admin-outline" data-calendar-action="add-override">Add date</button></div><div data-calendar-overrides>${(calendar.overrides || []).map(overrideCard).join('')}</div></div><p class="admin-section-state" role="status">${calendar.configured ? 'Saved calendar loaded' : 'Calendar not yet configured'}</p><div class="admin-section-feedback" role="alert" hidden></div><button class="admin-primary admin-section-save" type="submit">Save ${escapeHtml(therapist.name)}'s calendar <span aria-hidden="true">↗</span></button></form>`;
}

function rowsFrom(container) {
  return [...container.querySelectorAll(':scope > .admin-calendar-windows > [data-calendar-window]')].map(row => [row.querySelector('[data-calendar-start]').value, row.querySelector('[data-calendar-end]').value.trim()]);
}

function validatedWindows(windows, label) {
  if (windows.length > 3) throw new Error(`${label}: use no more than three time windows.`);
  let previousEnd = '';
  for (const [start, end] of windows) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(end) || start >= end) throw new Error(`${label}: enter complete HH:MM windows with an end after the start. Use 24:00 only to end a day.`);
    if (previousEnd && start < previousEnd) throw new Error(`${label}: sort time windows without overlap.`);
    previousEnd = end;
  }
  return windows;
}

function readCalendar(form) {
  const weeklyHours = {};
  for (const row of form.querySelectorAll('[data-calendar-day]')) {
    const day = Number(row.dataset.calendarDay);
    weeklyHours[day] = row.querySelector('[data-calendar-open]').checked ? validatedWindows(rowsFrom(row.querySelector('[data-calendar-window-area]')), days[day]) : [];
  }
  const overrides = [...form.querySelectorAll('[data-calendar-override]')].map(row => ({
    date: row.dataset.calendarOverride,
    windows: row.querySelector('[data-calendar-mode]').value === 'hours' ? validatedWindows(rowsFrom(row.querySelector('[data-calendar-window-area]')), row.dataset.calendarOverride) : [],
    reason: row.querySelector('[data-calendar-reason]').value.trim(),
  }));
  return { expectedRevision: Number(form.dataset.revision) || 0, weeklyHours, overrides };
}

function showError(form, error) {
  const feedback = form.querySelector('.admin-section-feedback');
  feedback.replaceChildren(document.createTextNode(error.message || 'Calendar could not be saved. Please try again.'));
  for (const item of error.details?.affectedBookings || []) {
    const row = document.createElement('p');
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'admin-conflict-booking'; button.dataset.adminAction = 'view-affected-booking'; button.dataset.id = String(item.id);
    button.textContent = `${item.reference || `Booking #${item.id}`} — ${item.date || ''} ${item.time || ''}`.trim();
    row.append(button); feedback.append(row);
  }
  if (error.details?.affectedBookings?.length) {
    const detail = document.createElement('div'); detail.className = 'admin-conflict-detail'; detail.setAttribute('role', 'status'); feedback.append(detail);
    const action = document.createElement('button'); action.type = 'button'; action.className = 'admin-outline'; action.dataset.adminView = 'bookings'; action.textContent = 'Review appointments ↗'; feedback.append(action);
  }
  if (error.code === 'CALENDAR_CONFLICT') {
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'admin-outline'; retry.dataset.calendarAction = 'reload'; retry.textContent = 'Reload saved calendar'; feedback.append(retry);
  }
  feedback.hidden = false;
  form.querySelector('.admin-section-state').textContent = 'Not saved';
  form.dataset.dirty = 'true';
}

export function mountTherapistCalendars(root, therapists, today, api, onSaved) {
  const host = document.createElement('section');
  host.className = 'admin-therapist-calendars';
  host.setAttribute('aria-labelledby', 'therapist-calendars-title');
  host.innerHTML = `<div class="admin-panel-heading"><span class="admin-kicker">03 / INDIVIDUAL AVAILABILITY</span><h2 id="therapist-calendars-title">When each therapist works.</h2><p>Set real shifts and dated days off for each therapist. A studio-open day alone does not make a therapist available. Save each calendar separately before opening live requests.</p></div>${therapists.length ? `<div class="admin-therapist-calendars-grid">${therapists.map(item => therapistForm(item, today)).join('')}</div>` : '<p>No therapists are set up yet. Add a therapist above before setting working hours.</p>'}`;
  root.querySelector('.admin-booking-setup')?.before(host);
  const dirty = form => { form.dataset.dirty = 'true'; form.querySelector('.admin-section-state').textContent = 'Unsaved changes'; };
  host.addEventListener('input', event => { const form = event.target.closest('[data-therapist-calendar]'); if (form) dirty(form); });
  host.addEventListener('change', event => {
    const form = event.target.closest('[data-therapist-calendar]');
    if (!form) return;
    const dayToggle = event.target.closest('[data-calendar-open]');
    if (dayToggle) {
      const day = dayToggle.closest('[data-calendar-day]');
      const area = day.querySelector('[data-calendar-window-area]');
      area.hidden = !dayToggle.checked;
      area.querySelectorAll('input, button').forEach(control => { control.disabled = !dayToggle.checked; if (control.matches('input')) control.required = dayToggle.checked; });
      day.querySelector('.admin-day-switch small').textContent = dayToggle.checked ? 'On' : 'Off';
    }
    const mode = event.target.closest('[data-calendar-mode]');
    if (mode) {
      const area = mode.closest('[data-calendar-override]').querySelector('[data-calendar-window-area]');
      area.hidden = mode.value !== 'hours';
      area.querySelectorAll('input, button').forEach(control => { control.disabled = area.hidden; if (control.matches('input')) control.required = !area.hidden; });
    }
    dirty(form);
  });
  host.addEventListener('click', async event => {
    const control = event.target.closest('[data-calendar-action]');
    if (!control) return;
    const form = control.closest('[data-therapist-calendar]');
    if (!form) return;
    const action = control.dataset.calendarAction;
    const area = control.closest('[data-calendar-window-area]');
    if (action === 'add-window' || action === 'remove-window') {
      const windows = rowsFrom(area);
      if (action === 'add-window' && windows.length < 3) windows.push(['', '']);
      if (action === 'remove-window' && windows.length > 1) windows.splice(Number(control.dataset.index), 1);
      area.innerHTML = windowRows(windows);
      dirty(form);
      if (action === 'add-window') area.querySelector('[data-calendar-window]:last-child input')?.focus();
    } else if (action === 'add-override') {
      const field = form.querySelector('[data-calendar-new-date]');
      if (!field.value || !field.reportValidity()) { field.focus(); return; }
      if (form.querySelector(`[data-calendar-override="${field.value}"]`)) { showError(form, new Error('That date is already listed for this therapist.')); return; }
      const list = form.querySelector('[data-calendar-overrides]');
      list.insertAdjacentHTML('beforeend', overrideCard({ date: field.value, windows: [], reason: '' }));
      field.value = ''; dirty(form);
      list.lastElementChild.querySelector('[data-calendar-mode]')?.focus();
    } else if (action === 'remove-override') {
      control.closest('[data-calendar-override]').remove(); dirty(form); form.querySelector('[data-calendar-new-date]')?.focus();
    } else if (action === 'reload') {
      const therapist = therapists.find(item => Number(item.id) === Number(form.dataset.therapistCalendar));
      try {
        const data = await api('/api/admin/therapists');
        therapist.calendar = (data.therapists || []).find(item => Number(item.id) === Number(therapist.id))?.calendar;
        form.outerHTML = therapistForm(therapist, today);
      } catch (error) { showError(form, error); }
    }
  });
  host.addEventListener('submit', async event => {
    const form = event.target.closest('[data-therapist-calendar]');
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    form.querySelector('.admin-section-state').textContent = 'Saving calendar…';
    try {
      const payload = readCalendar(form);
      const saved = await api(`/api/admin/therapists/${form.dataset.therapistCalendar}/calendar`, { method: 'PATCH', body: JSON.stringify(payload) });
      const therapist = therapists.find(item => Number(item.id) === Number(form.dataset.therapistCalendar));
      therapist.calendar = saved.calendar;
      form.dataset.revision = String(saved.calendar.revision);
      form.dataset.dirty = 'false';
      form.querySelector('.admin-section-state').textContent = 'Calendar saved';
      form.querySelector('.admin-section-feedback').hidden = true;
      const state = form.querySelector('.admin-calendar-state');
      const working = hasWorkingHours(saved.calendar);
      state.textContent = working ? 'Working hours configured' : 'All days off. No online times can be offered for this therapist.';
      state.className = `admin-calendar-state ${working ? 'is-ready' : 'is-unconfigured'}`;
      await onSaved?.(therapists, saved);
    } catch (error) { showError(form, error); }
    finally { if (button.isConnected) button.disabled = false; }
  });
  return host;
}

export { hasWorkingHours };
