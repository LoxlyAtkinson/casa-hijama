import './body-journey.css';
import { createSkeletonScene } from './skeleton-scene.js';
import { bodyAreas } from '../shared/body-areas.mjs';

const general = 'Tell the team where you notice discomfort, how long it has been present, and what you hope to discuss.';
const regions = bodyAreas.map((area, index) => ({
  ...area,
  number: String(index + 1).padStart(2, '0'),
  title: area.label,
  text: area.id === 'upper_back' ? 'Point out where you feel discomfort and describe how it affects your daily routine. The team can explain current session options.'
    : area.id === 'lower_back' ? 'Share when the issue began, what you have already tried, and what you want to ask before choosing a session.' : general,
}));
const urgent = 'Sudden chest pain, trouble breathing, a sudden severe headache or weakness on one side needs urgent medical help. Call 112 from a cellphone, or 10177 for an ambulance.';
const needsUrgentNote = ids => [...ids].some(index => ['head', 'chest'].includes(regions[index]?.id));
const pinPosition = area => {
  const [x, y] = area.at[0];
  return `left:${Math.round((.5 + (area.side === 'back' ? -x : x) / 1.12) * 100)}%;top:${Math.round((1 - y / 1.82) * 100)}%`;
};

const question = (name, legend, answers) => `<fieldset class="bj-question"><legend>${legend}</legend><div class="bj-options">${answers.map(([value, label]) => `<label><input type="radio" name="${name}" value="${value}" required><span>${label}</span></label>`).join('')}</div></fieldset>`;

export function bodyJourney() {
  return `<section class="bj" id="body-guide" aria-labelledby="bj-title" data-region="0" data-side="front">
    <div class="bj-scroll"><div class="bj-stage"><div class="bj-shell wrap">
      <div class="bj-intro">
        <span class="bj-eyebrow"><span class="bj-eyebrow-line"></span> A closer look at cupping</span>
        <h2 id="bj-title">Listen to<br><em>your body.</em></h2>
        <p>Tap every area you want to talk about, on the figure or in the list. This is a conversation guide, not treatment placement or a diagnosis.</p>
        <button class="bj-resume-checkin" type="button" hidden>Continue your saved check-in <span aria-hidden="true">↗</span></button><p class="bj-resume-status" role="status" aria-live="polite" hidden></p>
        <span class="bj-scroll-hint" aria-hidden="true">Scroll to explore <span>↓</span></span>
      </div>
      <div class="bj-visual-wrap">
        <div class="bj-visual" role="group" aria-label="Interactive clinical skeleton and body areas">
          <div class="bj-focus" aria-hidden="true"></div>
          <div class="bj-webgl-host" aria-hidden="true"></div>
          <div class="bj-3d-tags" aria-hidden="true"><span>HEAD</span></div>
          <div class="bj-zoom-controls" role="group" aria-label="Body figure zoom"><span>ZOOM</span><button type="button" data-zoom="out" aria-label="Zoom out body figure">−</button><output class="bj-zoom-level" aria-live="polite">100%</output><button type="button" data-zoom="in" aria-label="Zoom in body figure">+</button><button type="button" data-zoom="reset" aria-label="Reset body figure zoom">↺</button></div>
          <div class="bj-figure">
            <div class="bj-face bj-front" aria-hidden="false">
              <img src="${import.meta.env.BASE_URL}assets/casa-skeleton-front-poster.webp" alt="" loading="lazy" width="560" height="800">
              ${regions.filter(region => region.side === 'front').map(region => `<button type="button" class="bj-hotspot" data-region="${regions.indexOf(region)}" style="${pinPosition(region)}" aria-label="Explore ${region.label}"><i aria-hidden="true"></i></button>`).join('')}
            </div>
            <div class="bj-face bj-back" aria-hidden="true">
              <img src="${import.meta.env.BASE_URL}assets/casa-skeleton-back-poster.webp" alt="" loading="lazy" width="560" height="800">
              ${regions.filter(region => region.side === 'back').map(region => `<button type="button" class="bj-hotspot" data-region="${regions.indexOf(region)}" style="${pinPosition(region)}" tabindex="-1" aria-label="Explore ${region.label}"><i aria-hidden="true"></i></button>`).join('')}
            </div>
          </div>
        </div>
          <div class="bj-view-controls"><span class="bj-view-label">FRONT VIEW</span><span class="bj-drag-hint"><span class="bj-drag-cue">Drag to rotate the skeleton</span><span class="bj-turn-cue">Use Turn skeleton to change view</span></span><button class="bj-rotate" type="button" aria-label="Show back view">Turn skeleton <span aria-hidden="true">↻</span></button></div>
      </div>
      <div class="bj-content">
        <div class="bj-counter"><span class="bj-current">01</span><span class="bj-counter-line"></span><span>15</span></div>
        <div class="bj-panels" aria-live="polite">${regions.map((region, index) => `<article class="bj-panel${index === 0 ? ' is-active' : ''}" data-region="${index}"><span class="bj-region-label">${region.label}</span><h3>${region.title}</h3><p data-claim-slot="body_region_${index}_guidance" data-claim-fallback="${region.text}">${region.text}</p></article>`).join('')}</div>
        <div class="bj-region-controls" role="group" aria-label="Select one or more areas">${regions.map((region, index) => `<button class="bj-region-button${index === 0 ? ' is-active' : ''}" type="button" data-region="${index}" aria-pressed="false">${region.label}</button>`).join('')}</div>
        <p class="bj-urgent" hidden>${urgent}</p>
        <button class="bj-checkin-trigger" type="button"><span class="bj-checkin-label">Continue with selected areas</span><span aria-hidden="true">↗</span></button>
        <a class="bj-treatment-link" href="${import.meta.env.BASE_URL}cupping-therapy">Explore treatments <span aria-hidden="true">↗</span></a>
      </div>
    </div></div></div>
    <div class="bj-care wrap"><div><span class="bj-care-label">The evidence &amp; your safety</span><p data-claim-slot="body_safety_guidance" data-claim-fallback="This guide helps you prepare questions for Casa Hijama. Ask a qualified clinician about medical concerns, new or worsening symptoms. The NIH guide explains cupping evidence and safety.">This guide helps you prepare questions for Casa Hijama. Ask a qualified clinician about medical concerns, new or worsening symptoms. The NIH guide explains cupping evidence and safety.</p><a class="bj-model-credit" href="https://github.com/LoxlyAtkinson/casa-hijama/blob/live/ATTRIBUTION.md" target="_blank" rel="noopener noreferrer">3D skeleton: BodyParts3D, © The Database Center for Life Science · CC BY 4.0 ↗</a></div><a href="https://www.nccih.nih.gov/health/cupping" target="_blank" rel="noopener noreferrer">Read the NIH cupping guide <span aria-hidden="true">↗</span></a></div>
    <dialog class="bj-dialog" aria-labelledby="bj-dialog-title"><div class="bj-dialog-inner"><button class="bj-dialog-close" type="button" aria-label="Close body area check-in">×</button><span class="bj-dialog-eyebrow">PRIVATE, ON-PAGE CHECK-IN · <span class="bj-dialog-region">HEAD</span></span><h3 id="bj-dialog-title" tabindex="-1">Prepare for a conversation.</h3><p class="bj-dialog-intro">Four short questions can help you describe what you want to discuss. Answers stay on this page until you choose to send them. With your consent, Casa Hijama stores them privately so the team can reply. This is not a diagnosis.</p>
      <form class="bj-intake-form">
        ${question('duration', '01 / How long have you been noticing this?', [['Under a week','Under a week'],['1–4 weeks','1–4 weeks'],['Longer than a month','Longer than a month'],['Prefer not to say','Prefer not to say']])}
        ${question('symptoms', '02 / What would you like to talk about?', [['Aches or stiffness','Aches or stiffness'],['A sense of tension','A sense of tension'],['Something else / unsure','Something else / unsure']])}
        ${question('goal', '03 / What would be most useful to you?', [['Understand my options','Understand my options'],['Ask about a restorative session','Ask about a restorative session'],['Speak with a therapist first','Speak with a therapist first']])}
        ${question('safety', '04 / Is there a safety concern to mention?', [['Recent injury, skin concern, numbness or weakness','Recent injury, skin concern, numbness or weakness'],['None of these','None of these'],['Unsure / prefer not to say','Unsure / prefer not to say']])}
        <button class="bj-review" type="submit">Review conversation notes <span aria-hidden="true">↗</span></button>
      </form>
      <div class="bj-intake-result" hidden aria-live="polite"><h4 tabindex="-1">Your conversation notes</h4><ul class="bj-answer-summary"></ul><p data-claim-slot="body_checkin_guidance" data-claim-fallback="Use these notes to explain what is happening and what you want to discuss. Ask a qualified clinician about medical concerns; the NIH cupping guide explains evidence and safety.">Use these notes to explain what is happening and what you want to discuss. Ask a qualified clinician about medical concerns; the NIH cupping guide explains evidence and safety.</p><div class="bj-product-note"><span>PRODUCTS TO ASK ABOUT</span><p>Ask the Casa Hijama team about current product details. Product choices do not determine which care is suitable for you.</p><a href="${import.meta.env.BASE_URL}products">Browse the shop <span aria-hidden="true">↗</span></a></div><button class="bj-edit" type="button">Edit answers <span aria-hidden="true">↶</span></button><form class="bj-contact-form" aria-labelledby="bj-contact-title"><h4 id="bj-contact-title">Send your check-in to Casa.</h4><p>Leave your contact details so the Casa Hijama team can reply. Your answers are shared only when you press the button below.</p><div class="bj-contact-grid"><label>First name <span aria-hidden="true">*</span><input name="firstName" autocomplete="given-name" maxlength="100" required></label><label>Surname <span aria-hidden="true">*</span><input name="surname" autocomplete="family-name" maxlength="100" required></label><label>Email <span aria-hidden="true">*</span><input name="email" type="email" autocomplete="email" maxlength="254" required></label><label>WhatsApp number <span aria-hidden="true">*</span><input name="phone" type="tel" autocomplete="tel" maxlength="32" required placeholder="Your WhatsApp number"></label></div><label class="bj-contact-consent"><input name="consentHealth" type="checkbox" required><span>I agree to Casa Hijama storing my body check-in answers and contact details so the team can reply to me.</span></label><button class="bj-send" type="submit">Send to Casa Hijama</button><p class="bj-send-status" role="status" aria-live="polite"></p></form><div class="bj-saved" hidden role="status" aria-live="polite"><span class="bj-saved-mark" aria-hidden="true">✓</span><strong tabindex="-1">Your check-in is saved.</strong><p>Casa Hijama can review your answers and contact details. A team member may contact you; this is not a diagnosis or a confirmed appointment.</p><span class="bj-saved-reference-label">YOUR REFERENCE</span><span class="bj-saved-reference"></span><button class="bj-book-from-checkin" type="button">Choose a treatment and time <span aria-hidden="true">↗</span></button></div></div>
    </div></dialog>
  </section>`;
}

export function initBodyJourney() {
  const section = document.querySelector('.bj');
  if (!section) return () => {};
  const scrollArea = section.querySelector('.bj-scroll');
  const stage = section.querySelector('.bj-stage');
  const buttons = [...section.querySelectorAll('.bj-region-button')];
  const hotspots = [...section.querySelectorAll('.bj-hotspot')];
  const panels = [...section.querySelectorAll('.bj-panel')];
  const faces = { front: section.querySelector('.bj-front'), back: section.querySelector('.bj-back') };
  const counter = section.querySelector('.bj-current');
  const viewLabel = section.querySelector('.bj-view-label');
  const rotate = section.querySelector('.bj-rotate');
  const dialog = section.querySelector('.bj-dialog');
  const form = section.querySelector('.bj-intake-form');
  const result = section.querySelector('.bj-intake-result');
  const contactForm = section.querySelector('.bj-contact-form');
  const resumeButton = section.querySelector('.bj-resume-checkin');
  const resumeStatus = section.querySelector('.bj-resume-status');
  const resumeKey = 'casa-body-checkin-token-v1';
  let storedResumeToken = '';
  try { storedResumeToken = sessionStorage.getItem(resumeKey) || ''; } catch { /* Private browsing can disable storage. */ }
  resumeButton.hidden = !/^[0-9a-f-]{36}$/i.test(storedResumeToken);
  const savedState = section.querySelector('.bj-saved');
  const sendStatus = section.querySelector('.bj-send-status');
  sendStatus.tabIndex = -1;
  const sendButton = section.querySelector('.bj-send');
  const contactJump = document.createElement('button');
  contactJump.type = 'button';
  contactJump.className = 'bj-contact-jump';
  contactJump.textContent = 'Continue to contact details ↓';
  section.querySelector('.bj-answer-summary').after(contactJump);
  contactJump.addEventListener('click', () => contactForm.elements.firstName.focus());
  const dialogTitle = section.querySelector('#bj-dialog-title');
  const dialogIntro = section.querySelector('.bj-dialog-intro');
  let checkInRegion = 0;
  const selectedRegions = new Set();
  let submittedRegions = [];
  let savedCheckInReference = '';
  let savedBookingContext = null;
  let checkInRequestId = null;
  let checkInSaveUncertain = false;
  const savedCheckInMessage = 'Casa Hijama can review your answers and contact details. A team member may contact you; this is not a diagnosis or a confirmed appointment.';
  const checkInValues = () => JSON.stringify({
    region: checkInRegion,
    answers: Object.fromEntries(['duration', 'symptoms', 'goal', 'safety'].map(key => [key, String(new FormData(form).get(key) || '')])),
    contact: Object.fromEntries(['firstName', 'surname', 'email', 'phone'].map(key => [key, String(new FormData(contactForm).get(key) || '').trim()])),
  });
  const zoomButtons = [...section.querySelectorAll('.bj-zoom-controls button')];
  const zoomOutput = section.querySelector('.bj-zoom-level');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let active = -1;
  let frame = 0;
  let trigger = null;
  let scene3d = null;
  let sceneLoad = null;
  let sceneLifetime = null;
  let sceneUnavailable = false;
  let disposed = false;
  let currentVisualProgress = 0;
  let motionToken = 0;
  let motionActive = false;
  let zoomLevel = 1;
  const sceneObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting) && !reduce.matches) {
      sceneObserver.unobserve(section);
      ensureScene();
    }
  }, { rootMargin: '100% 0px' });
  section.classList.add('bj--ready');

  function updateZoom(value) {
    zoomLevel = Math.max(1, Math.min(2, Math.round(value * 100) / 100));
    zoomOutput.textContent = `${Math.round(zoomLevel * 100)}%`;
    section.classList.toggle('bj--zoomed', zoomLevel > 1.05);
    section.style.setProperty('--bj-fallback-zoom', String(zoomLevel));
    zoomButtons.forEach(button => {
      button.disabled = button.dataset.zoom === 'in' ? zoomLevel >= 2 : button.dataset.zoom === 'out' ? zoomLevel <= 1 : zoomLevel === 1;
    });
    scene3d?.setZoom(zoomLevel);
  }

  async function ensureScene() {
    if (scene3d || sceneLoad || sceneUnavailable) return;
    const lifetime = { cancelled: false, pending: null };
    sceneLifetime = lifetime;
    sceneLoad = createSkeletonScene(section, openCheckIn, (index, commit, orientation) => {
      if (motionActive) return;
      if (commit) jumpTo(index);
      else setActive(index);
      setViewOrientation(orientation);
    }, setViewOrientation, lifetime);
    try {
      const created = await sceneLoad;
      if (disposed || reduce.matches || lifetime.cancelled) created?.dispose();
       else if (created) { scene3d = created; scene3d.setSelected(selectedRegions); scene3d.setZoom(zoomLevel); schedule(); }
       else sceneUnavailable = true;
    } catch {
      if (!lifetime.cancelled) sceneUnavailable = true;
      section.classList.remove('bj--webgl');
    } finally {
      sceneLoad = null;
      if (sceneLifetime === lifetime) sceneLifetime = null;
      if (lifetime.cancelled && !disposed && !reduce.matches && !scene3d) void ensureScene();
    }
  }

  function setSide(side) {
    section.dataset.side = side;
    faces.front.setAttribute('aria-hidden', String(side !== 'front'));
    faces.back.setAttribute('aria-hidden', String(side !== 'back'));
    hotspots.forEach(point => point.tabIndex = regions[Number(point.dataset.region)].side === side ? 0 : -1);
    setViewOrientation(side);
    rotate.setAttribute('aria-label', side === 'front' ? 'Show back view' : 'Show front view');
  }

  function setViewOrientation(orientation) {
    const label = orientation === 'side' ? 'SIDE VIEW' : orientation === 'back' ? 'BACK VIEW' : 'FRONT VIEW';
    if (viewLabel.textContent !== label) viewLabel.textContent = label;
  }

  function setActive(index, force = false) {
    if (index === active && !force) return;
    active = index;
    section.dataset.region = String(index);
    setSide(regions[index].side);
    counter.textContent = regions[index].number;
    buttons.forEach((button, i) => {
      button.classList.toggle('is-active', i === index);
      button.classList.toggle('is-selected', selectedRegions.has(i));
      button.setAttribute('aria-pressed', String(selectedRegions.has(i)));
    });
    panels.forEach((panel, i) => {
      panel.classList.toggle('is-active', i === index);
      if (!reduce.matches) panel.setAttribute('aria-hidden', String(i !== index));
    });
    hotspots.forEach((point, i) => point.classList.toggle('is-active', i === index));
    section.querySelectorAll('.bj-urgent').forEach(note => { note.hidden = !needsUrgentNote(selectedRegions); });
    scene3d?.setSelected(selectedRegions);
  }

  function update() {
    frame = 0;
    if (reduce.matches || document.hidden || dialog.open || motionActive) return;
    const rect = scrollArea.getBoundingClientRect();
    if (rect.bottom <= -innerHeight || rect.top >= innerHeight * 2) return;
    const figure = section.querySelector('.bj-visual').getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (innerHeight * .7 - figure.top) / (figure.height + innerHeight * .4)));
    currentVisualProgress = progress;
    if (!selectedRegions.size) setActive(progress > .55 ? 5 : 1);
    scene3d?.render(progress, Math.max(0, active));
  }

  function schedule() { if (!frame) frame = requestAnimationFrame(update); }

  function jumpTo(index) {
    setActive(index, true);
    scene3d?.focus(index);
  }

  function animateTo(index) {
    jumpTo(index);
    return Promise.resolve(true);
  }

  async function openCheckIn(index, source, animate = true) {
    if (checkInRequestId && savedState.hidden) {
      trigger = source;
      dialog.showModal();
      return;
    }
    trigger = source;
    checkInRegion = index;
    selectedRegions.add(index);
    submittedRegions = [...selectedRegions].sort((a, b) => a - b);
    if (animate && scene3d && !reduce.matches) {
      if (!await animateTo(index)) return;
    } else {
      motionToken++;
      motionActive = false;
      jumpTo(index);
    }
    section.querySelector('.bj-dialog-region').textContent = submittedRegions.map(i => regions[i].label).join(' · ').toUpperCase();
    form.reset();
    contactForm.reset();
    contactForm.hidden = false;
    savedState.hidden = true;
    contactJump.hidden = false;
    section.querySelector('.bj-edit').hidden = false;
    sendStatus.textContent = '';
    sendButton.disabled = false;
    checkInRequestId = null;
    savedCheckInReference = '';
    savedBookingContext = null;
    checkInSaveUncertain = false;
    savedState.querySelector('p').textContent = savedCheckInMessage;
    form.hidden = false;
    result.hidden = true;
    dialogTitle.textContent = 'Prepare for a conversation.';
    dialogIntro.hidden = false;
    dialog.showModal();
  }

  function onPreferenceChange() {
    section.classList.remove('bj--enhanced');
    panels.forEach(panel => panel.removeAttribute('aria-hidden'));
    if (reduce.matches) {
      sceneObserver.unobserve(section);
      motionToken++;
      motionActive = false;
      if (sceneLifetime) sceneLifetime.cancelled = true;
      sceneLifetime?.pending?.dispose();
      scene3d?.dispose();
      scene3d = null;
      setActive(Math.max(0, active), true);
    } else {
      sceneObserver.observe(section);
      active = -1;
      setActive(1, true);
      schedule();
    }
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    const index = Number(button.dataset.region);
    if (selectedRegions.has(index)) selectedRegions.delete(index);
    else selectedRegions.add(index);
    jumpTo(index);
    setActive(index, true);
    scene3d?.setSelected(selectedRegions);
  }));
  hotspots.forEach(button => button.addEventListener('click', event => {
    const index = Number(button.dataset.region);
    selectedRegions.add(index);
    scene3d?.setSelected(selectedRegions);
    openCheckIn(index, button, event.detail !== 0);
  }));
  zoomButtons.forEach(button => button.addEventListener('click', () => {
    if (button.dataset.zoom === 'in') updateZoom(zoomLevel + 1);
    else if (button.dataset.zoom === 'out') updateZoom(zoomLevel - 1);
    else updateZoom(1);
  }));
  section.querySelector('.bj-checkin-trigger').addEventListener('click', event => openCheckIn(Math.max(0, active), event.currentTarget, false));
  rotate.addEventListener('click', event => {
    const index = section.dataset.side === 'front' ? 5 : 1;
    jumpTo(index);
  });
  section.querySelector('.bj-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { trigger?.focus(); trigger = null; schedule(); });
  resumeButton.addEventListener('click', async () => {
    if (!storedResumeToken) return;
    resumeButton.disabled = true;
    resumeStatus.hidden = false;
    resumeStatus.textContent = 'Checking your saved check-in…';
    try {
      const response = await fetch('/api/body-checkins/resume', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: storedResumeToken }) });
      const payload = await response.json();
      if (!response.ok) {
        if (response.status === 404) {
          storedResumeToken = '';
          try { sessionStorage.removeItem(resumeKey); } catch { /* Storage is optional. */ }
          resumeButton.hidden = true;
        }
        throw new Error(payload.error?.message || 'Could not reopen this check-in. Try again.');
      }
      const saved = payload.data;
      if (!saved?.reference || !Array.isArray(saved.selectedRegions) || !saved.selectedRegions.length) throw new Error('Could not verify this saved check-in. Try again.');
      selectedRegions.clear();
      for (const area of saved.selectedRegions) {
        const index = regions.findIndex(region => region.id === area);
        if (index >= 0) selectedRegions.add(index);
      }
      submittedRegions = [...selectedRegions].sort((a, b) => a - b);
      if (!submittedRegions.length) throw new Error('Could not verify the saved body areas. Start a new check-in.');
      checkInRegion = submittedRegions[0];
      setActive(checkInRegion, true);
      section.querySelector('.bj-dialog-region').textContent = submittedRegions.map(index => regions[index].label).join(' · ').toUpperCase();
      for (const [key, value] of Object.entries(saved.answers || {})) {
        const option = [...form.querySelectorAll(`input[name="${key}"]`)].find(input => input.value === value);
        if (option) option.checked = true;
      }
      for (const [key, value] of Object.entries({ firstName: saved.firstName, surname: saved.surname, email: saved.email, phone: saved.phone })) contactForm.elements[key].value = value || '';
      const labels = { duration: 'Timeframe', symptoms: 'What to discuss', goal: 'Your goal', safety: 'Safety context' };
      const summary = section.querySelector('.bj-answer-summary');
      summary.replaceChildren(...Object.entries(labels).map(([key, label]) => {
        const item = document.createElement('li');
        const strong = document.createElement('strong');
        strong.textContent = `${label}: `;
        item.append(strong, document.createTextNode(saved.answers?.[key] || 'Not selected'));
        return item;
      }));
      summary.hidden = false;
      checkInRequestId = storedResumeToken;
      savedCheckInReference = saved.reference;
      savedBookingContext = saved.booking ? null : { reference: saved.reference, requestId: storedResumeToken,
        areas: submittedRegions.map(index => regions[index].label),
        answers: Object.fromEntries(Object.entries(labels).map(([key, label]) => [label, saved.answers?.[key] || ''])),
        name: `${saved.firstName || ''} ${saved.surname || ''}`.trim(), email: saved.email, phone: saved.phone };
      savedState.querySelector('.bj-saved-reference').textContent = saved.reference;
      savedState.querySelector('p').textContent = saved.booking
        ? `Appointment request ${saved.booking.reference} is already saved and waiting for Casa Hijama to confirm. Keep both references; contact the team if you need to change it.`
        : savedCheckInMessage;
      section.querySelector('.bj-book-from-checkin').hidden = Boolean(saved.booking);
      contactForm.hidden = true;
      section.querySelector('.bj-edit').hidden = true;
      contactJump.hidden = true;
      form.hidden = true;
      result.hidden = false;
      savedState.hidden = false;
      result.prepend(savedState);
      dialogTitle.textContent = 'Check-in received.';
      dialogIntro.hidden = true;
      trigger = resumeButton;
      dialog.showModal();
      dialog.scrollTop = 0;
      dialogTitle.focus();
      resumeStatus.hidden = true;
    } catch (error) {
      resumeStatus.textContent = error.message || 'Could not reopen this check-in. Try again.';
    } finally { resumeButton.disabled = false; }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const answers = new FormData(form);
    const labels = ['Timeframe', 'What to discuss', 'Your goal', 'Safety context'];
    const keys = ['duration', 'symptoms', 'goal', 'safety'];
    const summary = section.querySelector('.bj-answer-summary');
    summary.hidden = false;
    result.querySelector('h4').textContent = 'Your conversation notes';
    summary.replaceChildren(...keys.map((key, i) => {
      const item = document.createElement('li');
      const label = document.createElement('strong');
      label.textContent = `${labels[i]}: `;
      item.append(label, document.createTextNode(String(answers.get(key) || 'Not selected')));
      return item;
    }));
    result.hidden = false;
    form.hidden = true;
    dialogTitle.textContent = 'Your notes, ready to share.';
    dialogIntro.hidden = true;
    dialog.scrollTop = 0;
    result.querySelector('h4').focus();
  });
  contactForm.addEventListener('input', () => {
    if (!sendButton.disabled && !checkInSaveUncertain) sendStatus.textContent = '';
  });
  contactForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!contactForm.reportValidity() || sendButton.disabled) return;
    const answers = new FormData(form);
    const details = new FormData(contactForm);
    const keys = ['duration', 'symptoms', 'goal', 'safety'];
    if (keys.some(key => !answers.get(key))) { sendStatus.textContent = 'Please complete the four check-in questions first.'; return; }
    checkInRequestId ||= crypto.randomUUID();
    const submittedValues = checkInValues();
    const submittedContext = {
      areas: submittedRegions.map(index => regions[index].label),
      answers: {
        Timeframe: String(answers.get('duration') || ''),
        'What to discuss': String(answers.get('symptoms') || ''),
        'Your goal': String(answers.get('goal') || ''),
        'Safety context': String(answers.get('safety') || ''),
      },
      name: `${String(details.get('firstName') || '').trim()} ${String(details.get('surname') || '').trim()}`.trim(),
      email: String(details.get('email') || '').trim(),
      phone: String(details.get('phone') || '').trim(),
    };
    sendButton.disabled = true;
    checkInSaveUncertain = false;
    sendStatus.textContent = 'Saving your check-in…';
    try {
      const response = await fetch('/api/body-checkins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          requestId: checkInRequestId,
          region: regions[checkInRegion].id,
          regions: submittedRegions.map(index => regions[index].id),
          answers: Object.fromEntries(keys.map(key => [key, String(answers.get(key))])),
          firstName: String(details.get('firstName') || '').trim(),
          surname: String(details.get('surname') || '').trim(),
          email: String(details.get('email') || '').trim(),
          phone: String(details.get('phone') || '').trim(),
          consentHealth: details.get('consentHealth') === 'on',
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || 'We could not save your check-in. Please try again.');
      if (response.status !== 201 || !payload.data?.id || !payload.data?.reference) throw new Error('We could not verify that your check-in was saved. Please try again.');
      const changedAfterSubmit = submittedValues !== checkInValues();
      const changesNotSaved = payload.data.changesNotSaved || changedAfterSubmit;
      savedState.querySelector('p').textContent = changesNotSaved
        ? 'Your original check-in is saved under this reference. Changes made after that submission were not saved. If you need to update Casa Hijama, please start another check-in or contact the team.'
        : savedCheckInMessage;
      section.querySelector('.bj-answer-summary').hidden = Boolean(changesNotSaved);
      result.querySelector('h4').textContent = changesNotSaved ? 'Your original check-in was received' : 'Your conversation notes';
      savedState.querySelector('.bj-saved-reference').textContent = payload.data.reference;
      savedCheckInReference = payload.data.reference;
      savedBookingContext = changesNotSaved ? null : { ...submittedContext, reference: payload.data.reference, requestId: checkInRequestId };
      storedResumeToken = checkInRequestId;
      try { sessionStorage.setItem(resumeKey, checkInRequestId); } catch { /* The current page still works without storage. */ }
      resumeButton.hidden = false;
      section.querySelector('.bj-book-from-checkin').hidden = !savedBookingContext;
      contactForm.hidden = true;
      section.querySelector('.bj-edit').hidden = true;
      contactJump.hidden = true;
      savedState.hidden = false;
      result.prepend(savedState);
      dialogTitle.textContent = 'Check-in received.';
      dialog.scrollTop = 0;
      dialogTitle.focus();
    } catch (error) {
      checkInSaveUncertain = error instanceof TypeError || error instanceof SyntaxError || error?.name === 'AbortError';
      sendStatus.textContent = checkInSaveUncertain
        ? 'We could not confirm whether Casa Hijama received your check-in. Your answers are still here. Select Send to Casa Hijama again to check the original request. If it was saved, you will see its reference. Changes made before retrying may not be saved.'
        : error.message || 'We could not save your check-in. Please try again.';
      sendButton.disabled = false;
      requestAnimationFrame(() => {
        if (!dialog.open) return;
        sendStatus.focus({ preventScroll: true });
        dialog.scrollTop = dialog.scrollHeight;
      });
    }
  });
  section.querySelector('.bj-book-from-checkin').addEventListener('click', event => {
    if (!savedBookingContext || savedState.hidden) return;
    const context = { ...savedBookingContext, opener: event.currentTarget };
    dialog.close();
    document.dispatchEvent(new CustomEvent('casa:body-booking', { detail: context }));
  });
  section.querySelector('.bj-edit').addEventListener('click', () => {
    result.hidden = true;
    form.hidden = false;
    dialogTitle.textContent = 'Prepare for a conversation.';
    dialogIntro.hidden = false;
    dialog.scrollTop = 0;
    form.querySelector('input:checked, input').focus();
  });

  reduce.addEventListener('change', onPreferenceChange);
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', schedule);
  updateZoom(1);
  onPreferenceChange();
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    if (sceneLifetime) sceneLifetime.cancelled = true;
    sceneLifetime?.pending?.dispose();
    scene3d?.dispose();
    sceneObserver.disconnect();
    reduce.removeEventListener('change', onPreferenceChange);
    removeEventListener('scroll', schedule);
    removeEventListener('resize', schedule);
    document.removeEventListener('visibilitychange', schedule);
  };
}

