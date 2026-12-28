import './admin-booking-create.css';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const monthLabel = month => new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
const shiftMonth = (month, shift) => { const [year, number] = month.split('-').map(Number); return new Date(Date.UTC(year, number - 1 + shift, 1)).toISOString().slice(0, 7); };
const sessionEnd = (start, duration) => { const [hour, minute] = start.split(':').map(Number); const end = hour * 60 + minute + Number(duration); return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`; };

export function mountStaffBookingCreate({ root, api, onSaved }) {
  const trigger = root.querySelector('[data-staff-booking-open]');
  if (!trigger) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'admin-create-booking';
  dialog.setAttribute('aria-labelledby', 'admin-create-booking-title');
  dialog.innerHTML = `<div class="admin-create-booking-head"><div><span class="admin-kicker">STUDIO CALENDAR</span><h2 id="admin-create-booking-title">Add an appointment.</h2><p>Choose the treatment first. The session time and studio gap are shown separately. New appointments wait for confirmation.</p></div><button type="button" class="admin-create-close" aria-label="Close add appointment">×</button></div><form class="admin-create-booking-form"><label>Treatment<select name="serviceId" required><option value="">Loading treatments…</option></select></label><p class="admin-create-treatment" role="status">Choose a treatment to see days and times.</p><div class="admin-create-days"><div class="admin-create-month"><strong></strong><div><button type="button" data-month-shift="-1" aria-label="Previous month">←</button><button type="button" data-month-shift="1" aria-label="Next month">→</button></div></div><div class="admin-create-day-grid" aria-label="Choose a day"></div></div><input type="hidden" name="date"><fieldset class="admin-create-times" disabled><legend>Available session starts</legend><p class="admin-create-time-status" role="status">Choose a treatment and day first.</p><div class="admin-create-time-grid"></div></fieldset><input type="hidden" name="time"><div class="admin-create-contact"><label>Client name<input name="name" autocomplete="name" maxlength="160" required></label><label>WhatsApp number<input name="phone" type="tel" autocomplete="tel" required></label><label>Email address<input name="email" type="email" autocomplete="email" required></label></div><label>Notes for the team (optional)<textarea name="notes" maxlength="500" rows="2"></textarea></label><p class="admin-create-result" role="alert" aria-live="polite"></p><div class="admin-create-actions"><button type="button" class="admin-outline admin-create-cancel">Cancel</button><button type="submit" class="admin-primary">Save pending appointment</button></div></form>`;
  root.append(dialog);
  const form = dialog.querySelector('form');
  const markerKey = 'casa-staff-uncertain-booking-v1';
  const readMarker = () => { try { const raw = sessionStorage.getItem(markerKey); if (!raw) return null; const value = JSON.parse(raw); if (/^[0-9a-f-]{36}$/i.test(value?.requestId || '') && Number.isFinite(value.at)) return value; sessionStorage.removeItem(markerKey); return null; } catch { return null; } };
  const remember = key => { try { sessionStorage.setItem(markerKey, JSON.stringify({ requestId: key, at: Date.now() })); } catch { /* Same-page recovery remains available. */ } };
  const forget = () => { try { sessionStorage.removeItem(markerKey); } catch { /* Storage may be unavailable. */ } };
  const recovery = document.createElement('section');
  recovery.className = 'admin-create-reload'; recovery.hidden = true;
  recovery.innerHTML = '<h3>Resolve an unfinished save.</h3><p>A previous appointment request had an unknown result. Resolve it before making another request for the same client.</p><p class="admin-create-reload-status" role="status"></p><div class="admin-create-reload-actions"><button type="button" class="admin-primary" data-reload-check>Resolve saved request</button><button type="button" class="admin-outline" data-reload-new hidden>Start a new request</button></div>';
  form.before(recovery);
  const reloadStatus = recovery.querySelector('.admin-create-reload-status');
  const reloadHeading = recovery.querySelector('h3');
  const reloadDescription = recovery.querySelector('h3 + p');
  const reloadCheck = recovery.querySelector('[data-reload-check]');
  const reloadNew = recovery.querySelector('[data-reload-new]');
  form.querySelector('.admin-create-result').insertAdjacentHTML('beforebegin', '<label class="admin-create-ack"><input type="checkbox" name="staffAcknowledgement" required><span>I have explained to the client that this is a pending appointment request. Casa Hijama will confirm the session.</span></label>');
  const treatment = form.elements.serviceId;
  const dayInput = form.elements.date;
  const timeInput = form.elements.time;
  const result = form.querySelector('.admin-create-result');
  const resolveSave = document.createElement('button');
  resolveSave.type = 'button';
  resolveSave.className = 'admin-primary';
  resolveSave.textContent = 'Verify or finish this save';
  resolveSave.hidden = true;
  form.querySelector('.admin-create-actions').append(resolveSave);
  const timeStatus = form.querySelector('.admin-create-time-status');
  const times = form.querySelector('.admin-create-time-grid');
  const days = form.querySelector('.admin-create-day-grid');
  const monthTitle = form.querySelector('.admin-create-month strong');
  let options;
  let visibleMonth;
  let availabilityVersion = 0;
  let requestKey;
  let requestFingerprint;
  let uncertainSave = null;
  let saveInFlight = false;
  const freezeIntent = frozen => {
    form.querySelectorAll('input, select, textarea').forEach(control => { control.disabled = frozen; });
    form.querySelector('.admin-create-days').inert = frozen;
    form.querySelector('.admin-create-times').inert = frozen;
    form.querySelector('[type="submit"]').disabled = frozen;
    form.querySelector('[type="submit"]').hidden = frozen;
    resolveSave.hidden = !frozen;
    if (frozen) resolveSave.focus();
  };
  const selected = () => options?.services.find(item => String(item.id) === treatment.value);
  const feedback = message => { result.textContent = message; };
  const renderDays = () => {
    if (!options) return;
    monthTitle.textContent = monthLabel(visibleMonth);
    const [year, month] = visibleMonth.split('-').map(Number);
    const first = new Date(Date.UTC(year, month - 1, 1));
    const firstWeekday = first.getUTCDay();
    const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    days.innerHTML = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(text => `<span class="admin-create-weekday">${text}</span>`).join('') + Array.from({ length: firstWeekday }, () => '<span></span>').join('') + Array.from({ length: count }, (_, index) => {
      const date = `${visibleMonth}-${String(index + 1).padStart(2, '0')}`;
      const closed = options.closedDates.includes(date) || options.weeklyOffDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay());
      const disabled = !treatment.value || !options.enabled || date < options.minDate || date > options.maxDate || closed;
      return `<button type="button" data-create-day="${date}" aria-pressed="${date === dayInput.value}" aria-label="${date}${closed ? ', closed' : ''}" ${disabled ? 'disabled' : ''}>${index + 1}</button>`;
    }).join('');
    form.querySelector('[data-month-shift="-1"]').disabled = visibleMonth <= options.minDate.slice(0, 7);
    form.querySelector('[data-month-shift="1"]').disabled = visibleMonth >= options.maxDate.slice(0, 7);
  };
  const refreshTimes = async () => {
    const version = ++availabilityVersion;
    timeInput.value = '';
    times.replaceChildren();
    form.querySelector('.admin-create-times').disabled = true;
    if (!treatment.value || !dayInput.value) { timeStatus.textContent = 'Choose a treatment and day first.'; return; }
    timeStatus.textContent = 'Checking current appointment starts…';
    try {
      const query = new URLSearchParams({ serviceId: treatment.value, therapistId: 'any', date: dayInput.value, publicFactsRevision: String(options.publicFactsRevision) });
      const response = await api(`/api/booking/availability?${query}`);
      if (version !== availabilityVersion || !dialog.open) return;
      if (response.publicFactsRevision !== options.publicFactsRevision) throw new Error('Treatment details changed. Close and reopen to refresh them.');
      const service = selected();
      const slots = response.slots || [];
      times.innerHTML = slots.map(slot => `<button type="button" data-create-time="${escape(slot.time)}" aria-pressed="false" ${slot.available ? '' : 'disabled'}><strong>${escape(slot.time)}–${escape(sessionEnd(slot.time, service.durationMinutes))}</strong><span>${slot.available ? 'Available' : 'Full'} · ${Number(service.durationMinutes)} min care</span></button>`).join('');
      form.querySelector('.admin-create-times').disabled = !slots.some(slot => slot.available);
      timeStatus.textContent = response.message || (slots.some(slot => slot.available) ? `${service.durationMinutes} minute treatment; ${service.bufferMinutes} minute studio gap follows. Choose a start.` : 'No complete session is available on this day. Choose another day.');
    } catch (error) {
      if (version !== availabilityVersion) return;
      timeStatus.textContent = `Could not check times: ${error.message} Choose another day or reopen this form.`;
    }
  };
  const close = () => { availabilityVersion++; dialog.close(); trigger.focus(); };
  reloadCheck.addEventListener('click', async () => {
    const marker = readMarker(); if (!marker) { reloadStatus.textContent = 'This saved request is no longer available in this tab. Review Calendar before starting again.'; return; }
    reloadCheck.disabled = true; reloadStatus.textContent = 'Resolving the saved request…';
    try {
      const { state, booking } = await api('/api/admin/bookings/resolve-request', { method: 'POST', body: JSON.stringify({ requestId: marker.requestId }) });
      if (state === 'booked' && booking) {
        forget(); recovery.hidden = true; form.hidden = false;
        const shown = await onSaved(booking, booking.date);
        if (shown !== false && dialog.open) dialog.close();
      } else if (state === 'closed') {
        reloadHeading.textContent = 'Request closed.';
        reloadDescription.hidden = true;
        reloadStatus.textContent = 'The earlier request ID is closed and cannot create an appointment now. Review Calendar if needed, then start a new request.';
        reloadCheck.hidden = true;
        reloadNew.hidden = false;
        reloadNew.classList.replace('admin-outline', 'admin-primary');
        reloadNew.focus();
      } else throw new Error('The request status was unclear.');
    } catch (error) { reloadStatus.textContent = error.status === 401 ? 'Your Staff session ended. Sign in again, then check this request before creating another.' : `Could not check this request: ${error.message} Try again or review Calendar.`; }
    finally { reloadCheck.disabled = false; }
  });
  reloadNew.addEventListener('click', () => { forget(); recovery.hidden = true; form.hidden = false; reloadNew.hidden = true; reloadNew.classList.replace('admin-primary', 'admin-outline'); reloadCheck.hidden = false; reloadHeading.textContent = 'Resolve an unfinished save.'; reloadDescription.hidden = false; reloadStatus.textContent = ''; close(); trigger.click(); });
  trigger.addEventListener('click', async () => {
    if (uncertainSave) { dialog.showModal(); resolveSave.focus(); return; }
    if (readMarker()) { recovery.hidden = false; form.hidden = true; dialog.showModal(); (reloadNew.hidden ? reloadCheck : reloadNew).focus(); return; }
    recovery.hidden = true; form.hidden = false;
    freezeIntent(false); uncertainSave = null;
    form.reset(); requestKey = null; requestFingerprint = null; feedback('');
    dayInput.value = ''; timeInput.value = '';
    treatment.innerHTML = '<option value="">Loading treatments…</option>';
    dialog.showModal();
    treatment.focus();
    try {
      options = await api('/api/booking/options');
      if (!dialog.open) return;
      visibleMonth = options.minDate.slice(0, 7);
      treatment.innerHTML = '<option value="">Choose a treatment</option>' + options.services.map(service => `<option value="${Number(service.id)}">${escape(service.name)} · ${Number(service.durationMinutes)} min</option>`).join('');
      form.querySelector('.admin-create-treatment').textContent = options.enabled ? 'Choose a treatment before a day.' : 'Exact booking is not ready. Review Booking setup, treatment offers, therapist calendars and email notices.';
      renderDays();
    } catch (error) { feedback(`Could not load booking choices: ${error.message} Close and try again.`); }
  });
  dialog.querySelector('.admin-create-close').addEventListener('click', close);
  dialog.querySelector('.admin-create-cancel').addEventListener('click', close);
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  treatment.addEventListener('change', () => {
    dayInput.value = ''; timeInput.value = '';
    const service = selected();
    form.querySelector('.admin-create-treatment').textContent = service ? `${service.name}: ${service.durationMinutes} minute treatment, then ${service.bufferMinutes} minute studio gap. The gap is not treatment time.` : 'Choose a treatment before a day.';
    renderDays(); refreshTimes();
  });
  form.querySelectorAll('[data-month-shift]').forEach(button => button.addEventListener('click', () => { visibleMonth = shiftMonth(visibleMonth, Number(button.dataset.monthShift)); renderDays(); }));
  days.addEventListener('click', event => { const button = event.target.closest('[data-create-day]'); if (!button || button.disabled) return; dayInput.value = button.dataset.createDay; renderDays(); refreshTimes(); });
  times.addEventListener('click', event => { const button = event.target.closest('[data-create-time]'); if (!button || button.disabled) return; timeInput.value = button.dataset.createTime; times.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button))); feedback(`${timeInput.value}–${sessionEnd(timeInput.value, selected().durationMinutes)} selected. The ${selected().bufferMinutes} minute studio gap follows.`); });
  const saveIntent = async (payload, key) => {
    if (saveInFlight) return;
    saveInFlight = true;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true; resolveSave.disabled = true; feedback('Saving the pending appointment…');
    let saved;
    try {
      remember(key);
      saved = await api('/api/admin/bookings', { method: 'POST', body: JSON.stringify({ ...payload, requestId: key }) });
      forget(); uncertainSave = null; freezeIntent(false);
      const presented = await onSaved(saved, payload.date);
      if (presented !== false && dialog.isConnected && dialog.open) dialog.close();
    } catch (error) {
      if (saved) {
        const visible = root.querySelector('.admin-feedback');
        if (visible) { visible.hidden = false; visible.dataset.type = 'error'; visible.textContent = `Appointment ${saved.reference} was saved, but Calendar did not open. Reopen Appointments to find it before creating another request.`; }
        return;
      }
      if (error.code === 'BOOKING_REQUEST_CLOSED') {
        forget(); uncertainSave = null; requestKey = null; requestFingerprint = null; freezeIntent(false);
        feedback('This earlier request was closed after its result was checked. It cannot save now. Review Calendar, then choose an available start for a new request.');
        await refreshTimes();
      } else if (error.status === 409 || error.status === 400) {
        forget();
        uncertainSave = null; freezeIntent(false);
        feedback(error.status === 409 ? `${error.message} Refreshing current times; choose a free start. Your client details remain here.` : error.message);
        if (error.status === 409) await refreshTimes();
      } else {
        uncertainSave = { payload, key };
        freezeIntent(true);
        feedback('The save result is unknown. Your original appointment details are held here. Use “Verify or finish this save” to check safely with the same request ID. Do not start another request for this client yet.');
      }
    } finally { saveInFlight = false; resolveSave.disabled = false; if (!uncertainSave) submit.disabled = false; }
  };
  resolveSave.addEventListener('click', () => { if (uncertainSave) void saveIntent(uncertainSave.payload, uncertainSave.key); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (uncertainSave) return;
    if (!treatment.value || !dayInput.value || !timeInput.value) { feedback('Choose a treatment, day and available start before saving.'); return; }
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    const service = selected();
    const payload = { name: String(values.get('name')).trim(), phone: String(values.get('phone')).trim(), email: String(values.get('email')).trim(), notes: String(values.get('notes') || '').trim(), serviceId: Number(treatment.value), therapistId: 'any', date: dayInput.value, time: timeInput.value, people: 1, staffAcknowledgement: values.has('staffAcknowledgement'), consent: values.has('staffAcknowledgement'), publicFactsRevision: options.publicFactsRevision, offerId: service.offer.id, offerVersion: service.offer.version };
    const fingerprint = JSON.stringify(payload);
    if (fingerprint !== requestFingerprint) { requestKey = crypto.randomUUID(); requestFingerprint = fingerprint; }
    await saveIntent(payload, requestKey);
  });
}
