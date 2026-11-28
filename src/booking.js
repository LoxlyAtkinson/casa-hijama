import './booking.css';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const manualWindows = ['Morning (09:00–12:00)', 'Afternoon (12:00–15:00)', 'Late afternoon (15:00–18:00)'];
const sastToday = () => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const addDays = (date, days) => { const value = new Date(`${date}T00:00:00Z`); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10); };
const sessionEnd = (start, duration) => {
  const match = /^(\d{2}):(\d{2})$/.exec(String(start));
  if (!match || !Number.isFinite(Number(duration)) || Number(duration) <= 0) return null;
  const total = Number(match[1]) * 60 + Number(match[2]) + Number(duration);
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export function mountBookingDialog({ bookingMarkup, route }) {
  if (route === '/admin' || route === '/super-admin') return;
  const staging = document.createElement('div');
  staging.innerHTML = bookingMarkup;
  const form = document.querySelector('#booking-form') || staging.querySelector('#booking-form');
  if (!form) return;
  const homeSection = document.querySelector('#book');
  if (homeSection) {
    const action = document.createElement('div');
    action.className = 'booking-teaser-action';
    action.innerHTML = '<span class="eyebrow">YOUR NEXT STEP</span><strong>Choose a day that works for you.</strong><p>Open a focused booking space to explore dates and send your request.</p><a class="button button-primary" href="/?booking=open">Open booking <span aria-hidden="true">↗</span></a>';
    homeSection.querySelector('.booking-grid')?.append(action);
  }
  const dialog = document.createElement('dialog');
  dialog.id = 'booking-dialog';
  dialog.className = 'booking-dialog';
  dialog.setAttribute('aria-labelledby', 'booking-dialog-title');
  dialog.innerHTML = `<div class="booking-dialog-shell"><aside class="booking-dialog-intro"><span class="eyebrow">CASA HIJAMA · ATHLONE</span><h2 id="booking-dialog-title" tabindex="-1">Make space<br><em>for yourself.</em></h2><p>Choose your preferred treatment and day. Casa Hijama reviews every request before confirming an appointment.</p><div class="booking-dialog-assurance"><span>01 &nbsp; Choose a time</span><span>02 &nbsp; Send your details</span><span>03 &nbsp; Hear from our team</span></div><p class="booking-dialog-contact">Prefer a conversation? <a href="tel:0838738292">083 873 8292</a></p></aside><div class="booking-dialog-main"><button type="button" class="booking-dialog-close" aria-label="Close booking">×</button><div class="booking-dialog-form-slot"></div><section class="booking-confirmation" hidden aria-labelledby="booking-confirmation-title"><span class="booking-confirmation-icon" aria-hidden="true">✓</span><span class="eyebrow">APPOINTMENT REQUEST</span><h2 id="booking-confirmation-title" tabindex="-1">Request received.</h2><p class="booking-confirmation-copy">Your requested session time is held for review. The Casa Hijama team will confirm the appointment with you.</p><div class="booking-confirmation-card"><span>YOUR REFERENCE</span><strong data-booking-confirmation="reference"></strong><dl><div><dt>Treatment</dt><dd data-booking-confirmation="treatment"></dd></div><div><dt>Requested session time</dt><dd data-booking-confirmation="when"></dd></div><div><dt>Therapist</dt><dd data-booking-confirmation="therapist"></dd></div><div><dt>Status</dt><dd>Waiting for Casa Hijama to confirm</dd></div></dl></div><a class="button button-primary booking-confirmation-whatsapp" target="_blank" rel="noopener">Continue on WhatsApp <span aria-hidden="true">↗</span></a><p class="booking-confirmation-footnote">Your request is saved. WhatsApp opens only if you choose to continue there.</p><button type="button" class="booking-new-request">Make another request</button></section></div></div>`;
  dialog.querySelector('.booking-dialog-form-slot').append(form);
  document.body.append(dialog);
  let opener = null;
  let oldOverflow = '';
  const open = (element) => {
    if (dialog.open) return;
    opener = element instanceof HTMLElement ? element : document.activeElement;
    oldOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    dialog.querySelector('#booking-dialog-title')?.focus();
  };
  const close = () => {
    if (!dialog.open) return;
    dialog.close();
    document.body.style.overflow = oldOverflow;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  };
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.querySelector('.booking-dialog-close').addEventListener('click', close);
  document.querySelectorAll('a[href="#book"],a[href="/#book"]').forEach(link => link.setAttribute('href', '/?booking=open'));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href="/?booking=open"]');
    if (!link) return;
    event.preventDefault();
    open(link);
  });
  if (new URLSearchParams(location.search).get('booking') === 'open' || location.hash === '#book') {
    if (location.hash === '#book') history.replaceState(null, '', location.pathname + location.search);
    queueMicrotask(() => open(null));
  }
  return { dialog, open, close };
}

export function initBooking({ whatsapp }) {
  const form = document.querySelector('#booking-form');
  if (!form) return;
  const treatment = form.elements.treatment;
  const therapist = form.elements.therapist;
  const date = form.elements.date;
  const time = form.elements.time;
  const people = form.elements.people;
  treatment.querySelectorAll('option').forEach(option => { if (/not sure/i.test(option.textContent || '')) option.remove(); });
  const fallbackTreatmentOptions = treatment.innerHTML;
  treatment.innerHTML = '<option value="">Loading treatments…</option>';
  treatment.disabled = true;
  const status = form.querySelector('.form-status');
  const submit = form.querySelector('.form-submit');
  submit.innerHTML = 'Send to Casa Hijama <span aria-hidden="true">↗</span>';
  form.querySelector('.form-help').textContent = 'We save your appointment request or preferred-time enquiry before you choose whether to continue on WhatsApp. A slot is held only when you select an available exact session time.';
  const heading = form.querySelector('.form-heading');
  heading.insertAdjacentHTML('afterend', `<div class="booking-flow-note" role="status">Choose your preferred care and time. Casa Hijama confirms every appointment.</div><div class="booking-availability" hidden><div class="booking-picker-head"><span class="eyebrow">CHOOSE A DAY</span><span>South Africa time · SAST</span></div><div class="booking-month-card"><div class="booking-date-nav"><button type="button" class="booking-date-prev" aria-label="Previous month">←</button><strong class="booking-date-range"></strong><button type="button" class="booking-date-next" aria-label="Next month">→</button></div><div class="booking-day-grid" role="group" aria-label="Choose a date"></div></div><div class="booking-time-heading"><span class="eyebrow">AVAILABLE TIMES</span><p class="booking-availability-status" role="status" aria-live="polite">Choose a treatment and date to see available times.</p></div><div class="booking-time-grid" role="group" aria-label="Choose a time"></div></div>`);
  const flowNote = form.querySelector('.booking-flow-note');
  const livePanel = form.querySelector('.booking-availability');
  const slotStatus = form.querySelector('.booking-availability-status');
  const dayGrid = form.querySelector('.booking-day-grid');
  const timeGrid = form.querySelector('.booking-time-grid');
  const rangeLabel = form.querySelector('.booking-date-range');
  const timeHeading = form.querySelector('.booking-time-heading .eyebrow');
  const timeLabel = time.closest('label');
  const serviceNote = document.createElement('div');
  serviceNote.className = 'booking-service-note';
  serviceNote.hidden = true;
  const unavailableGrid = document.createElement('div');
  unavailableGrid.className = 'booking-unavailable-slots';
  unavailableGrid.hidden = true;
  timeGrid.after(unavailableGrid);
  const contactRow = form.querySelector('.field-row');
  const emailLabel = form.elements.email.closest('label');
  form.elements.email.required = true;
  emailLabel.firstChild.textContent = 'Email *';
  const emailHelp = document.createElement('small');
  emailHelp.className = 'booking-email-help';
  emailHelp.textContent = 'Casa can use this address to contact you about your request.';
  emailLabel.append(emailHelp);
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
  treatmentRow.after(serviceNote, livePanel);
  livePanel.after(timeRow, peopleLabel);
  peopleLabel.after(selection, stepTwo, contactRow, emailLabel);
  let enabled = false;
  let canReserve = false;
  let services = [];
  let slotsVersion = 0;
  let requestId = null;
  let minDate = sastToday();
  let maxDate = addDays(minDate, 60);
  let visibleMonth = minDate.slice(0, 7);
  let closedDates = new Set();
  let weeklyOffDays = new Set();

  const closedReason = day => {
    if (closedDates.has(day)) return 'studio closed on this date';
    if (weeklyOffDays.has(new Date(`${day}T00:00:00Z`).getUTCDay())) return 'regular studio off day';
    return '';
  };

  const changeMonth = (month, step) => {
    const [year, index] = month.split('-').map(Number);
    const moved = new Date(Date.UTC(year, index - 1 + step, 1));
    return `${moved.getUTCFullYear()}-${String(moved.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const longDate = value => new Intl.DateTimeFormat('en-ZA', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${value}T00:00:00Z`));
  const chosenService = () => services.find(service => String(service.id) === String(treatment.value));
  const hasTreatment = () => Boolean(treatment.value) && !/not sure/i.test(treatment.selectedOptions[0]?.textContent || '');
  const updateDayGate = () => {
    date.disabled = !hasTreatment();
    dayGrid.setAttribute('aria-label', hasTreatment() ? 'Choose a date' : 'Choose a treatment before choosing a date');
  };
  const liveSpan = start => { const end = sessionEnd(start, chosenService()?.durationMinutes); return end ? `${start}–${end}` : start; };
  const setTimeMode = live => {
    timeHeading.textContent = live ? 'EXACT SESSION TIMES' : 'PREFERRED ARRIVAL WINDOW';
    timeLabel.firstChild.textContent = live ? 'Session start *' : 'Preferred arrival window *';
  };
  const renderServiceNote = () => {
    const service = chosenService();
    const duration = Number(service?.durationMinutes);
    const gap = Number(service?.bufferMinutes);
    if (!service || !Number.isFinite(duration) || duration <= 0) { serviceNote.hidden = true; serviceNote.textContent = ''; return; }
    serviceNote.hidden = false;
    serviceNote.innerHTML = `<strong>${escapeHtml(service.name)}: ${duration} minute treatment</strong><span>${Number.isFinite(gap) && gap >= 0 ? `${gap ? `${gap} minute studio gap after the session` : 'No studio gap after the session'} · The gap is not treatment time.` : 'The studio confirms any time needed after the session.'}</span>`;
  };
  const renderSelection = () => {
    timeGrid.querySelectorAll('[data-booking-time]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.bookingTime === time.value)));
    if (!treatment.value || !date.value || !time.value) { selection.hidden = true; return; }
    const treatmentName = treatment.selectedOptions[0]?.textContent || 'Treatment';
    selection.hidden = false;
    const live = canReserve && people.value === '1';
    selection.innerHTML = `<span class="booking-selection-mark" aria-hidden="true">✓</span><span><strong>${escapeHtml(treatmentName)} · ${escapeHtml(longDate(date.value))} · ${escapeHtml(live ? liveSpan(time.value) : `Preferred arrival window: ${time.value}`)}</strong><small>${live ? 'Exact treatment time in South Africa (SAST). The studio gap follows the treatment. This is pending until Casa Hijama confirms it.' : 'This range is not treatment duration. No slot is held; our team will arrange availability with you on WhatsApp.'}</small></span>`;
  };
  const liveCard = slot => `<button type="button" class="booking-time-choice${slot.available ? '' : ' is-unavailable'}" data-booking-time="${escapeHtml(slot.time)}" aria-label="${escapeHtml(liveSpan(slot.time))}, ${slot.available ? 'available' : 'unavailable'}" aria-pressed="${String(time.value === slot.time)}" ${slot.available ? '' : 'disabled'}><strong>${escapeHtml(liveSpan(slot.time))}</strong><span>${slot.available ? `${Number(chosenService()?.durationMinutes) > 0 ? `${Number(chosenService().durationMinutes)} min treatment` : 'Session time'}` : 'Unavailable'}</span></button>`;
  const renderTimeButtons = (values, mode = 'manual') => {
    timeGrid.innerHTML = mode === 'live' ? values.map(liveCard).join('') : values.map(value => `<button type="button" class="booking-time-choice booking-time-choice--arrival" data-booking-time="${escapeHtml(value)}" aria-pressed="${String(time.value === value)}"><strong>${escapeHtml(value.split(' (')[0])}</strong><span>Arrival ${escapeHtml(value.match(/\((.*)\)/)?.[1] || '')}</span></button>`).join('');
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
      const reason = closedReason(day);
      const outsideRange = day < minDate || day > maxDate;
      const gated = !hasTreatment();
      const disabled = outsideRange || gated;
      return `<button type="button" class="booking-day-choice${day === minDate ? ' is-today' : ''}${reason ? ' is-studio-closed' : ''}" data-booking-day="${day}" aria-label="${escapeHtml(longDate(day))}${gated ? ', choose a treatment first' : reason ? `, ${escapeHtml(reason)}` : outsideRange ? ', unavailable' : ''}" title="${escapeHtml(reason || '')}" aria-pressed="${String(date.value === day)}" ${reason && !disabled ? 'aria-disabled="true"' : ''} ${disabled ? 'disabled' : ''}><strong>${number}</strong></button>`;
    }).join('');
    dayGrid.innerHTML = headers + cells;
    form.querySelector('.booking-date-prev').disabled = visibleMonth <= minDate.slice(0, 7);
    form.querySelector('.booking-date-next').disabled = visibleMonth >= maxDate.slice(0, 7);
  };

  const fallbackMessage = fields => `Assalamu alaikum Casa Hijama, I would like to request an appointment.\n\nName: ${fields.get('name')}\nPhone / WhatsApp: ${fields.get('phone')}\nEmail: ${fields.get('email') || 'Not provided'}\nTreatment: ${chosenService()?.name || fields.get('treatment')}\nPreferred date: ${fields.get('date')}\n${canReserve && people.value === '1' ? `Requested session time: ${liveSpan(String(fields.get('time')))}` : `Preferred arrival window (not treatment duration): ${fields.get('time')}`}\nPreferred therapist: ${therapist.selectedOptions[0]?.textContent || 'No preference'}\nNumber of people: ${fields.get('people')}\nAdditional information: ${fields.get('notes') || 'None'}\n\nI understand this is a request until confirmed and no slot is held by this WhatsApp message.`;
  const addStatusLink = (message, url, label) => {
    status.textContent = `${message} `;
    const link = document.createElement('a');
    link.href = url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = label;
    status.append(link);
  };
  const confirmation = form.closest('.booking-dialog')?.querySelector('.booking-confirmation');
  const showConfirmation = (result, fields, url, live = true) => {
    if (!confirmation) { addStatusLink(`Request ${result.reference} is saved and waiting for confirmation.`, url, 'Continue on WhatsApp ↗'); return; }
    confirmation.querySelector('.eyebrow').textContent = live ? 'APPOINTMENT REQUEST' : 'PREFERRED-TIME ENQUIRY';
    confirmation.querySelector('#booking-confirmation-title').textContent = live ? 'Request received.' : 'Enquiry received.';
    confirmation.querySelector('.booking-confirmation-copy').textContent = live
      ? 'Your requested session time is held for review. The Casa Hijama team will confirm the appointment with you.'
      : 'Your preferred date and arrival window are saved for Casa Hijama. No appointment slot is held; the team will arrange a time with you.';
    if (!live && result.savedContact) {
      const saved = result.savedContact;
      const changed = ['name', 'email', 'phone'].some(key => String(fields.get(key) || '').trim() !== String(saved[key] || '').trim());
      confirmation.querySelector('.booking-confirmation-copy').textContent += changed
        ? ` This reference was saved for ${saved.name} (${saved.email}${saved.phone ? `, ${saved.phone}` : ''}). Your latest contact edits were not saved; contact Casa Hijama to update them.`
        : ` Saved contact: ${saved.name} (${saved.email}${saved.phone ? `, ${saved.phone}` : ''}).`;
    }
    confirmation.querySelector('[data-booking-confirmation=when]').previousElementSibling.textContent = live ? 'Requested session time' : 'Details saved with Casa';
    confirmation.querySelector('.booking-confirmation-card dl div:last-child dd').textContent = live ? 'Waiting for Casa Hijama to confirm' : 'Enquiry saved · time to arrange';
    confirmation.querySelector('.booking-confirmation-footnote').textContent = live
      ? 'Your request is saved. WhatsApp opens only if you choose to continue there.'
      : 'Your enquiry is saved in Casa Hijama’s inbox. WhatsApp opens only if you choose to continue there; no slot has been reserved.';
    confirmation.querySelector('[data-booking-confirmation=reference]').textContent = result.reference;
    confirmation.querySelector('[data-booking-confirmation=treatment]').textContent = live ? treatment.selectedOptions[0]?.textContent?.split(' · ')[0] || 'Treatment to confirm' : 'Preferred-time enquiry';
    confirmation.querySelector('[data-booking-confirmation=when]').textContent = live ? `${longDate(String(fields.get('date')))}, ${liveSpan(String(fields.get('time')))} SAST` : String(result.savedMessage || 'Your preferred details are saved with Casa Hijama.');
    confirmation.querySelector('[data-booking-confirmation=therapist]').textContent = live ? therapist.selectedOptions[0]?.textContent || 'No preference' : 'Casa will confirm your preference';
    confirmation.querySelector('.booking-confirmation-whatsapp').href = url;
    form.hidden = true;
    confirmation.hidden = false;
    form.closest('.booking-dialog')?.classList.add('is-confirmed');
    form.closest('.booking-dialog-main')?.scrollTo({ top: 0 });
    form.closest('.booking-dialog-shell')?.scrollTo({ top: 0 });
    confirmation.querySelector('#booking-confirmation-title')?.focus();
  };
  confirmation?.querySelector('.booking-new-request').addEventListener('click', () => {
    confirmation.hidden = true;
    form.hidden = false;
    form.closest('.booking-dialog')?.classList.remove('is-confirmed');
    form.reset();
    date.value = '';
    time.value = '';
    status.textContent = '';
    requestId = null;
    canReserve = false;
    submit.disabled = false;
    submit.innerHTML = 'Send to Casa Hijama <span aria-hidden="true">↗</span>';
    renderDays();
    loadSlots();
    treatment.focus();
  });
  const manualTimeOptions = () => {
    setTimeMode(false);
    unavailableGrid.hidden = true;
    if (!hasTreatment() || !date.value) {
      time.innerHTML = '<option value="">Choose a treatment and day first</option>';
      time.disabled = true;
      renderTimeButtons([]);
      return;
    }
    time.innerHTML = '<option value="">Select a preferred arrival window</option>' + manualWindows.map(window => `<option>${escapeHtml(window)}</option>`).join('');
    time.disabled = false;
    renderTimeButtons(manualWindows);
  };

  async function loadSlots() {
    const version = ++slotsVersion;
    canReserve = false;
    time.value = '';
    unavailableGrid.hidden = true;
    renderServiceNote();
    updateDayGate();
    renderDays();
    renderSelection();
    if (!enabled) {
      manualTimeOptions();
      slotStatus.textContent = !hasTreatment() ? 'Choose a treatment first, then a day to see preferred arrival windows.' : !date.value ? 'Choose a day to see preferred arrival windows. Live slots are not open yet.' : 'Choose a preferred arrival window. This is an enquiry and no slot is held.';
      return;
    }
    if (people.value !== '1') {
      manualTimeOptions();
      slotStatus.textContent = !hasTreatment() || !date.value ? 'Choose a treatment and day first, then a preferred arrival window for your group.' : 'For groups, choose a preferred arrival window. No slot is held.';
      flowNote.textContent = 'For two or more people, the team will arrange times directly. No slot is held by this form.';
      return;
    }
    setTimeMode(true);
    flowNote.textContent = 'Times below come from the Casa Hijama calendar. Your selection becomes a pending request until the team confirms it.';
    if (!hasTreatment() || !date.value) {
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
        time.innerHTML = '<option value="">Select an exact session time</option>' + available.map(slot => `<option value="${escapeHtml(slot.time)}">${escapeHtml(liveSpan(slot.time))}</option>`).join('');
        time.disabled = false;
        canReserve = true;
        slotStatus.textContent = `${available.length} ${available.length === 1 ? 'session' : 'sessions'} available on ${date.value}. Each card shows the treatment start and end; the studio gap follows.`;
        renderTimeButtons(result.data.slots, 'live');
      } else {
        manualTimeOptions();
        slotStatus.textContent = 'No online session is available on this date. Choose another date or a preferred arrival window; the range is not treatment duration and holds no slot.';
        unavailableGrid.hidden = !result.data.slots.length;
        unavailableGrid.innerHTML = result.data.slots.length ? `<strong>Unavailable session starts</strong><div class="booking-time-grid">${result.data.slots.map(liveCard).join('')}</div>` : '';
        flowNote.textContent = 'A preferred arrival window is an enquiry only. No slot is held by this form.';
      }
    } catch {
      if (version !== slotsVersion) return;
      manualTimeOptions();
      slotStatus.textContent = 'We cannot check live times right now. Choose a preferred arrival window; it is not treatment duration and holds no slot.';
      flowNote.textContent = 'Live availability is temporarily unavailable. Your WhatsApp request will not reserve a slot.';
    }
  }

  date.min = minDate;
  date.max = maxDate;
  livePanel.hidden = false;
  updateDayGate();
  renderDays();
  manualTimeOptions();
  slotStatus.textContent = 'Choose a treatment first, then a day to see times.';
  fetch('/api/booking/options', { headers: { Accept: 'application/json' } }).then(async response => {
    if (!response.ok) throw new Error('Booking options unavailable');
    const result = await response.json();
    const options = result.data;
    if (options?.minDate) date.min = minDate = options.minDate;
    if (options?.maxDate) date.max = maxDate = options.maxDate;
    closedDates = new Set(Array.isArray(options?.closedDates) ? options.closedDates : []);
    weeklyOffDays = new Set(Array.isArray(options?.weeklyOffDays) ? options.weeklyOffDays.map(Number) : []);
    if (date.value && closedReason(date.value)) date.value = '';
    visibleMonth = minDate.slice(0, 7);
    updateDayGate();
    renderDays();
    services = Array.isArray(options?.services) ? options.services : [];
    treatment.innerHTML = '<option value="">Select a treatment</option>' + services.map(service => `<option value="${escapeHtml(service.id)}">${escapeHtml(service.name)}${Number(service.durationMinutes) > 0 ? ` · ${Number(service.durationMinutes)} min` : ''}</option>`).join('');
    treatment.disabled = !services.length;
    if (!services.length) flowNote.textContent = 'Treatment booking is currently unavailable. Please contact Casa Hijama directly on WhatsApp.';
    updateDayGate();
    renderDays();
    loadSlots();
    if (!options?.enabled || !services.length) {
      if (services.length) flowNote.textContent = 'Live booking is currently closed. Choose a treatment and day, then a preferred arrival window. No slot is held.';
      return;
    }
    enabled = true;
    emailHelp.textContent = 'Casa will send confirmation and appointment reminders here if it confirms your online request.';
    therapist.innerHTML = '<option value="any">No preference</option>' + (options.therapists || []).map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}${item.gender ? ` (${escapeHtml(item.gender)})` : ''}</option>`).join('');
    time.innerHTML = '<option value="">Choose treatment and date first</option>';
    time.disabled = true;
    flowNote.textContent = 'Choose a treatment, date and time. Times shown are in South Africa time; the team confirms every request.';
    loadSlots();
  }).catch(() => {
    treatment.innerHTML = fallbackTreatmentOptions;
    treatment.disabled = false;
    updateDayGate();
    renderDays();
    loadSlots();
    flowNote.textContent = 'Live times are unavailable. Choose a named treatment and preferred arrival window; no slot is held.';
  });

  form.addEventListener('click', event => {
    const dayButton = event.target.closest('[data-booking-day]');
    if (dayButton) {
      if (!hasTreatment()) { treatment.focus(); return; }
      const reason = closedReason(dayButton.dataset.bookingDay);
      if (reason) { slotStatus.textContent = `${longDate(dayButton.dataset.bookingDay)}: ${reason}. Please choose another day.`; return; }
      date.value = dayButton.dataset.bookingDay;
      date.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const timeButton = event.target.closest('[data-booking-time]');
    if (timeButton) { time.value = timeButton.dataset.bookingTime; time.dispatchEvent(new Event('change', { bubbles: true })); return; }
    if (event.target.closest('.booking-date-prev')) { visibleMonth = changeMonth(visibleMonth, -1); renderDays(); }
    if (event.target.closest('.booking-date-next')) { visibleMonth = changeMonth(visibleMonth, 1); renderDays(); }
  });
  [treatment, therapist, date, people].forEach(field => field.addEventListener('change', () => {
    requestId = null;
    if (field === treatment) { date.value = ''; time.value = ''; updateDayGate(); renderDays(); }
    if (field === date && date.value && closedReason(date.value)) {
      date.value = '';
      renderDays();
      loadSlots();
      slotStatus.textContent = 'The studio is closed on that day. Please choose another date.';
      return;
    }
    if (field === date && date.value && visibleMonth !== date.value.slice(0, 7)) visibleMonth = date.value.slice(0, 7);
    if (field === date) renderDays();
    loadSlots();
  }));
  time.addEventListener('change', () => { requestId = null; renderSelection(); });
  form.addEventListener('input', () => { if (!submit.disabled && status.textContent) status.textContent = ''; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!hasTreatment()) { status.textContent = 'Choose a treatment before selecting a day and time.'; treatment.focus(); return; }
    if (!form.reportValidity()) return;
    if (closedReason(date.value)) { status.textContent = 'The studio is closed on that day. Please choose another date.'; date.focus(); return; }
    const fields = new FormData(form);
    const manualUrl = whatsapp(fallbackMessage(fields));
    if (!enabled || people.value !== '1' || !canReserve) {
      if (submit.disabled) return;
      const message = `Preferred booking enquiry · ${chosenService()?.name || fields.get('treatment')} · ${fields.get('date')} · ${fields.get('time')} · ${fields.get('people')} ${String(fields.get('people')) === '1' ? 'person' : 'people'} · Therapist: ${therapist.selectedOptions[0]?.textContent || 'No preference'}${fields.get('notes') ? ` · Notes: ${fields.get('notes')}` : ''}`;
      if (message.length > 500) { status.textContent = 'Please shorten the additional information so your booking enquiry can be saved.'; form.elements.notes.focus(); return; }
      requestId ||= crypto.randomUUID();
      submit.disabled = true;
      const original = submit.innerHTML;
      submit.innerHTML = 'Saving your enquiry… <span aria-hidden="true">↗</span>';
      status.textContent = 'Saving your preferred date and arrival window…';
      try {
        const response = await fetch('/api/enquiries', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId, name: String(fields.get('name') || '').trim(), email: String(fields.get('email') || '').trim(), phone: String(fields.get('phone') || '').trim(), category: 'bookings', message, consent: fields.get('confirm') === 'on' }),
        });
        const result = await response.json();
        if (!response.ok || !result.data?.reference) throw new Error(result.error?.message || 'We could not save your enquiry.');
        const url = /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(String(result.data.whatsappUrl || '')) ? result.data.whatsappUrl : manualUrl;
        showConfirmation(result.data, fields, url, false);
      } catch (error) {
        addStatusLink(`${error.message} Your details are not confirmed as saved. You can ask the team on WhatsApp; no slot will be held.`, manualUrl, 'Ask the team on WhatsApp ↗');
      } finally {
        submit.disabled = false;
        submit.innerHTML = original;
      }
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
      showConfirmation(result.data, fields, url);
      return;
    } catch (error) {
      addStatusLink(`${error.message} If you use WhatsApp instead, no online slot will be held.`, manualUrl, 'Ask the team on WhatsApp ↗');
      submit.disabled = false;
      submit.innerHTML = original;
    }
  });
}

