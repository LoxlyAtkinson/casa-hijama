import './booking.css';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const manualWindows = ['Morning (09:00–12:00)', 'Afternoon (12:00–15:00)', 'Late afternoon (15:00–18:00)'];

export function initBooking({ whatsapp }) {
  const form = document.querySelector('#booking-form');
  if (!form) return;
  const treatment = form.elements.treatment;
  const therapist = form.elements.therapist;
  const date = form.elements.date;
  const time = form.elements.time;
  const people = form.elements.people;
  const status = form.querySelector('.form-status');
  const submit = form.querySelector('.form-submit');
  const heading = form.querySelector('.form-heading');
  heading.insertAdjacentHTML('afterend', `<div class="booking-flow-note" role="status">Choose your preferred care and time. Casa Hijama confirms every appointment.</div><div class="booking-availability" hidden><div class="booking-picker-head"><span class="eyebrow">CHOOSE A DAY</span><span>South Africa time · SAST</span></div><div class="booking-month-card"><div class="booking-date-nav"><button type="button" class="booking-date-prev" aria-label="Previous month">←</button><strong class="booking-date-range"></strong><button type="button" class="booking-date-next" aria-label="Next month">→</button></div><div class="booking-day-grid" role="group" aria-label="Choose a date"></div></div><div class="booking-time-heading"><span class="eyebrow">AVAILABLE TIMES</span><p class="booking-availability-status" role="status" aria-live="polite">Choose a treatment and date to see available times.</p></div><div class="booking-time-grid" role="group" aria-label="Choose a time"></div></div>`);
  const flowNote = form.querySelector('.booking-flow-note');
  const livePanel = form.querySelector('.booking-availability');
  const slotStatus = form.querySelector('.booking-availability-status');
  const dayGrid = form.querySelector('.booking-day-grid');
  const timeGrid = form.querySelector('.booking-time-grid');
  const rangeLabel = form.querySelector('.booking-date-range');
  const contactRow = form.querySelector('.field-row');
  const emailLabel = form.elements.email.closest('label');
  const treatmentRow = treatment.closest('.field-row');
  const timeRow = time.closest('.field-row');
  const peopleLabel = people.closest('label');
  const stepOne = document.createElement('div');
  stepOne.className = 'booking-step';
  stepOne.innerHTML = '<span>01</span><div><strong>Choose your care.</strong><small>Start with a treatment, then find a time that works.</small></div>';
  const stepTwo = document.createElement('div');
  stepTwo.className = 'booking-step booking-step--contact';
  stepTwo.innerHTML = '<span>02</span><div><strong>Tell us about yourself.</strong><small>We will use these details to confirm your request.</small></div>';
  const selection = document.createElement('div');
  selection.className = 'booking-selection';
  selection.setAttribute('role', 'status');
  selection.setAttribute('aria-live', 'polite');
  selection.hidden = true;
  flowNote.after(stepOne, treatmentRow);
  treatmentRow.after(livePanel);
  livePanel.after(timeRow, peopleLabel);
  peopleLabel.after(selection, stepTwo, contactRow, emailLabel);
  let enabled = false;
  let canReserve = false;
  let services = [];
  let slotsVersion = 0;
  let requestId = null;
  let minDate = '';
  let maxDate = '';
  let visibleMonth = '';

  const changeMonth = (month, step) => {
    const [year, index] = month.split('-').map(Number);
    const moved = new Date(Date.UTC(year, index - 1 + step, 1));
    return `${moved.getUTCFullYear()}-${String(moved.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const longDate = value => new Intl.DateTimeFormat('en-ZA', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${value}T00:00:00Z`));
  const renderSelection = () => {
    timeGrid.querySelectorAll('[data-booking-time]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.bookingTime === time.value)));
    if (!treatment.value || !date.value || !time.value) { selection.hidden = true; return; }
    const treatmentName = treatment.selectedOptions[0]?.textContent || 'Treatment';
    selection.hidden = false;
    selection.innerHTML = `<span class="booking-selection-mark" aria-hidden="true">✓</span><span><strong>${escapeHtml(treatmentName)} · ${escapeHtml(longDate(date.value))} · ${escapeHtml(time.value)}</strong><small>${canReserve && people.value === '1' ? 'South Africa time (SAST). This will be a pending request until Casa Hijama confirms it.' : 'Preferred time only. Our team will arrange availability with you on WhatsApp.'}</small></span>`;
  };
  const renderTimeButtons = values => {
    timeGrid.innerHTML = values.length ? values.map(value => `<button type="button" class="booking-time-choice" data-booking-time="${escapeHtml(value)}" aria-pressed="${String(time.value === value)}">${escapeHtml(value)}</button>`).join('') : '';
    renderSelection();
  };
  const renderDays = () => {
    if (!visibleMonth) return;
    const [year, month] = visibleMonth.split('-').map(Number);
    const first = new Date(Date.UTC(year, month - 1, 1));
    const firstWeekday = first.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    rangeLabel.textContent = new Intl.DateTimeFormat('en-ZA', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(first);
    const headers = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(name => `<span class="booking-weekday" aria-hidden="true">${name}</span>`).join('');
    const cells = Array.from({ length: totalCells }, (_, index) => {
      const number = index - firstWeekday + 1;
      if (number < 1 || number > daysInMonth) return '<span class="booking-day-spacer" aria-hidden="true"></span>';
      const day = `${visibleMonth}-${String(number).padStart(2, '0')}`;
      const unavailable = day < minDate || day > maxDate;
      return `<button type="button" class="booking-day-choice${day === minDate ? ' is-today' : ''}" data-booking-day="${day}" aria-label="${escapeHtml(longDate(day))}${unavailable ? ', unavailable' : ''}" aria-pressed="${String(date.value === day)}" ${unavailable ? 'disabled' : ''}><strong>${number}</strong></button>`;
    }).join('');
    dayGrid.innerHTML = headers + cells;
    form.querySelector('.booking-date-prev').disabled = visibleMonth <= minDate.slice(0, 7);
    form.querySelector('.booking-date-next').disabled = visibleMonth >= maxDate.slice(0, 7);
  };

  const fallbackMessage = fields => `Assalamu alaikum Casa Hijama, I would like to request an appointment.\n\nName: ${fields.get('name')}\nPhone / WhatsApp: ${fields.get('phone')}\nEmail: ${fields.get('email') || 'Not provided'}\nTreatment: ${enabled ? services.find(service => String(service.id) === String(fields.get('treatment')))?.name || fields.get('treatment') : fields.get('treatment')}\nPreferred date: ${fields.get('date')}\nPreferred time: ${fields.get('time')}\nPreferred therapist: ${enabled ? therapist.selectedOptions[0]?.textContent || 'No preference' : fields.get('therapist')}\nNumber of people: ${fields.get('people')}\nAdditional information: ${fields.get('notes') || 'None'}\n\nI understand this is a request until confirmed.`;
  const addStatusLink = (message, url, label, autoOpen = false) => {
    status.textContent = `${message} `;
    const link = document.createElement('a');
    link.href = url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = label;
    status.append(link);
    if (autoOpen) link.click();
  };
  const manualTimeOptions = () => {
    time.innerHTML = '<option value="">Select a preferred time</option>' + manualWindows.map(window => `<option>${escapeHtml(window)}</option>`).join('');
    time.disabled = false;
    renderTimeButtons(manualWindows);
  };

  async function loadSlots() {
    const version = ++slotsVersion;
    canReserve = false;
    time.value = '';
    renderSelection();
    if (!enabled) { renderTimeButtons(manualWindows); return; }
    if (people.value !== '1') {
      manualTimeOptions();
      slotStatus.textContent = 'Group appointments are arranged by our team. Select a preferred time window and send a WhatsApp request.';
      flowNote.textContent = 'For two or more people, the team will arrange times directly. No slot is held by this form.';
      return;
    }
    flowNote.textContent = 'Times below come from the Casa Hijama calendar. Your selection becomes a pending request until the team confirms it.';
    if (!treatment.value || !date.value) {
      time.innerHTML = '<option value="">Choose treatment and date first</option>';
      time.disabled = true;
      slotStatus.textContent = 'Choose a treatment and date to see available times.';
      renderTimeButtons([]);
      return;
    }
    time.innerHTML = '<option value="">Loading available times…</option>';
    time.disabled = true;
    slotStatus.textContent = 'Checking available times…';
    renderTimeButtons([]);
    try {
      const query = new URLSearchParams({ date: date.value, serviceId: treatment.value, therapistId: therapist.value || 'any' });
      const response = await fetch(`/api/booking/availability?${query}`, { headers: { Accept: 'application/json' } });
      const result = await response.json();
      if (!response.ok || !Array.isArray(result.data?.slots)) throw new Error(result.error?.message || 'Times are unavailable.');
      if (version !== slotsVersion) return;
      const available = result.data.slots.filter(slot => slot.available);
      if (available.length) {
        time.innerHTML = '<option value="">Select an available time</option>' + available.map(slot => `<option value="${escapeHtml(slot.time)}">${escapeHtml(slot.time)}</option>`).join('');
        time.disabled = false;
        canReserve = true;
        slotStatus.textContent = `${available.length} ${available.length === 1 ? 'time' : 'times'} available on ${date.value}.`;
        renderTimeButtons(available.map(slot => slot.time));
      } else {
        manualTimeOptions();
        slotStatus.textContent = 'No online times are available on this date. Choose another date or send a preferred time window to our team on WhatsApp.';
        flowNote.textContent = 'A preferred time window is an enquiry only. No slot is held by this form.';
      }
    } catch {
      if (version !== slotsVersion) return;
      manualTimeOptions();
      slotStatus.textContent = 'We cannot check live times right now. Use the WhatsApp request below and the team will help you.';
      flowNote.textContent = 'Live availability is temporarily unavailable. Your WhatsApp request will not reserve a slot.';
    }
  }

  fetch('/api/booking/options', { headers: { Accept: 'application/json' } }).then(async response => {
    if (!response.ok) throw new Error('Booking options unavailable');
    const result = await response.json();
    const options = result.data;
    if (!options?.enabled || !Array.isArray(options.services) || !options.services.length) return;
    enabled = true;
    services = options.services;
    livePanel.hidden = false;
    treatment.innerHTML = '<option value="">Select a treatment</option>' + services.map(service => `<option value="${escapeHtml(service.id)}">${escapeHtml(service.name)} · ${Number(service.durationMinutes) || 60} min</option>`).join('');
    therapist.innerHTML = '<option value="any">No preference</option>' + (options.therapists || []).map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}${item.gender ? ` (${escapeHtml(item.gender)})` : ''}</option>`).join('');
    if (options.minDate) date.min = minDate = options.minDate;
    if (options.maxDate) date.max = maxDate = options.maxDate;
    visibleMonth = minDate.slice(0, 7);
    renderDays();
    time.innerHTML = '<option value="">Choose treatment and date first</option>';
    time.disabled = true;
    flowNote.textContent = 'Choose a treatment, date and time. Times shown are in South Africa time; the team confirms every request.';
    loadSlots();
  }).catch(() => { flowNote.textContent = 'Live times are unavailable. You can still send a preferred date and time by WhatsApp; the team will confirm what is possible.'; });

  form.addEventListener('click', event => {
    const dayButton = event.target.closest('[data-booking-day]');
    if (dayButton) { date.value = dayButton.dataset.bookingDay; date.dispatchEvent(new Event('change', { bubbles: true })); return; }
    const timeButton = event.target.closest('[data-booking-time]');
    if (timeButton) { time.value = timeButton.dataset.bookingTime; time.dispatchEvent(new Event('change', { bubbles: true })); return; }
    if (event.target.closest('.booking-date-prev')) { visibleMonth = changeMonth(visibleMonth, -1); renderDays(); }
    if (event.target.closest('.booking-date-next')) { visibleMonth = changeMonth(visibleMonth, 1); renderDays(); }
  });
  [treatment, therapist, date, people].forEach(field => field.addEventListener('change', () => {
    requestId = null;
    if (field === date && date.value && visibleMonth !== date.value.slice(0, 7)) visibleMonth = date.value.slice(0, 7);
    if (field === date) renderDays();
    loadSlots();
  }));
  time.addEventListener('change', () => { requestId = null; renderSelection(); });
  form.addEventListener('input', () => { if (!submit.disabled && status.textContent) status.textContent = ''; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const fields = new FormData(form);
    const manualUrl = whatsapp(fallbackMessage(fields));
    if (!enabled || people.value !== '1' || !canReserve) {
      addStatusLink('Your preferred time is ready to send. No slot has been reserved.', manualUrl, 'Open WhatsApp here ↗', true);
      return;
    }
    if (submit.disabled) return;
    requestId ||= crypto.randomUUID();
    submit.disabled = true;
    const original = submit.innerHTML;
    submit.innerHTML = 'Saving your request… <span aria-hidden="true">↗</span>';
    status.textContent = 'Saving your appointment request…';
    try {
      const response = await fetch('/api/booking/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, name: String(fields.get('name') || '').trim(), phone: String(fields.get('phone') || '').trim(), email: String(fields.get('email') || '').trim(), serviceId: Number(fields.get('treatment')), therapistId: fields.get('therapist') === 'any' ? 'any' : Number(fields.get('therapist')), date: String(fields.get('date')), time: String(fields.get('time')), people: 1, notes: String(fields.get('notes') || '').trim(), consent: true }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) { await loadSlots(); throw new Error('That time has just been requested by someone else. Please choose another available time.'); }
        throw new Error(result.error?.message || 'We could not save your request.');
      }
      if (!result.data?.reference) throw new Error('We could not verify the saved request.');
      const url = /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(String(result.data.whatsappUrl || '')) ? result.data.whatsappUrl : manualUrl;
      addStatusLink(`Request ${result.data.reference} is saved and waiting for confirmation.`, url, 'Continue on WhatsApp ↗', true);
      submit.innerHTML = 'Request saved <span aria-hidden="true">✓</span>';
      return;
    } catch (error) {
      addStatusLink(`${error.message} If you use WhatsApp instead, no online slot will be held.`, manualUrl, 'Ask the team on WhatsApp ↗');
      submit.disabled = false;
      submit.innerHTML = original;
    }
  });
}
