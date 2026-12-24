import { bodyAreaLabel, bodyAreas, checkBodyAreas } from '../shared/body-areas.mjs';
import { bodyQuestionsFrom, defaultBodyQuestions } from '../shared/body-questions.mjs';
import './body-journey.css';

const assets = `${import.meta.env.BASE_URL}assets/`;
const general = 'Tell the team where you notice discomfort, how long it has been present, and what you hope to discuss.';
// The words for these three areas are approved by staff under Treatment details.
const approved = {
  neck: ['body_region_0_guidance', general],
  upper_back: ['body_region_1_guidance', 'Point out where you feel discomfort and describe how it affects your daily routine. The team can explain current session options.'],
  lower_back: ['body_region_2_guidance', 'Share when the issue began, what you have already tried, and what you want to ask before choosing a session.'],
};
const needsUrgentNote = ids => ids.includes('head') || ids.includes('chest');
const urgent = 'Sudden chest pain, trouble breathing, a sudden severe headache or weakness on one side needs urgent medical help. Call 112 from a cellphone, or 10177 for an ambulance.';

const escapeText = value => String(value).replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
const questionMarkup = questions => questions.map(({ id, text, answers }, index) => `<fieldset class="bj-question"><legend>${String(index + 1).padStart(2, '0')} / ${escapeText(text)}</legend><div class="bj-options">${answers.map(answer => `<label><input type="radio" name="${escapeText(id)}" value="${escapeText(answer)}" required><span>${escapeText(answer)}</span></label>`).join('')}</div></fieldset>`).join('');

export function bodyJourney() {
  const still = (view, side) => `<img class="bj-still" data-view="${view}" data-side="${side}" ${view === 'skin' && side === 'front' ? `src="${assets}body-skin-front.webp"` : `data-src="${assets}body-${view}-${side}.webp"`} alt="" loading="lazy" decoding="async" width="720" height="1080">`;
  return `<section class="bj" id="body-guide" aria-labelledby="bj-title" data-side="front" data-view="skin">
    <div class="bj-shell wrap">
      <div class="bj-intro">
        <span class="eyebrow">A CLOSER LOOK AT CUPPING</span>
        <h2 id="bj-title">Listen to<br><em>your body.</em></h2>
        <p>Tap every area you want to talk about, on the figure or in the list. This is a conversation guide, not treatment placement or a diagnosis.</p>
      </div>
      <div class="bj-visual">
        <div class="bj-views" role="group" aria-label="Show"><button type="button" data-view="skin" aria-pressed="true">Skin</button><button type="button" data-view="bones" aria-pressed="false">Skeleton</button></div>
        <div class="bj-stage" role="img" aria-label="Human figure, front view">${still('skin', 'front')}${still('skin', 'back')}${still('bones', 'front')}${still('bones', 'back')}</div>
        <div class="bj-tools"><button type="button" class="bj-turn">Show back <span aria-hidden="true">↻</span></button><span class="bj-hint">Drag to turn</span><span class="bj-zoom" role="group" aria-label="Figure size"><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="in" aria-label="Zoom in">+</button></span></div>
      </div>
      <div class="bj-content">
        <div class="bj-areas" role="group" aria-label="Body areas. Choose as many as you need.">${bodyAreas.map(({ id, label }) => `<button type="button" data-area="${id}" aria-pressed="false">${escapeText(label)}</button>`).join('')}</div>
        <div class="bj-guidance">${Object.entries(approved).map(([id, [slot, text]]) => `<p data-for="${id}" data-claim-slot="${slot}" data-claim-fallback="${text}" hidden>${text}</p>`).join('')}<p data-for="general">${general}</p></div>
        <p class="bj-urgent" hidden>${urgent}</p>
        <button class="bj-checkin-trigger button button-primary" type="button"><span class="bj-checkin-label">Choose an area to start</span><span aria-hidden="true">↗</span></button>
        <p class="bj-status" role="status" aria-live="polite"></p>
        <a class="underline-link" href="${import.meta.env.BASE_URL}cupping-therapy">Explore treatments <span aria-hidden="true">↗</span></a>
      </div>
    </div>
    <div class="bj-care wrap"><div><span class="bj-care-label">The evidence &amp; your safety</span><p data-claim-slot="body_safety_guidance" data-claim-fallback="This guide helps you prepare questions for Casa Hijama. Ask a qualified clinician about medical concerns, new or worsening symptoms. The NIH guide explains cupping evidence and safety.">This guide helps you prepare questions for Casa Hijama. Ask a qualified clinician about medical concerns, new or worsening symptoms. The NIH guide explains cupping evidence and safety.</p><a class="bj-model-credit" href="https://github.com/LoxlyAtkinson/casa-hijama/blob/live/ATTRIBUTION.md" target="_blank" rel="noopener noreferrer">3D skeleton: BodyParts3D, © The Database Center for Life Science · CC BY 4.0 ↗</a></div><a href="https://www.nccih.nih.gov/health/cupping" target="_blank" rel="noopener noreferrer">Read the NIH cupping guide <span aria-hidden="true">↗</span></a></div>
    <dialog class="bj-dialog" aria-labelledby="bj-dialog-title"><div class="bj-dialog-inner"><button class="bj-dialog-close" type="button" aria-label="Close body area check-in">×</button><span class="bj-dialog-eyebrow">PRIVATE, ON-PAGE CHECK-IN · YOUR AREAS</span><strong class="bj-dialog-region"></strong><h3 id="bj-dialog-title" tabindex="-1">Prepare for a conversation.</h3><p class="bj-dialog-intro">A few short questions can help you describe what you want to discuss. Answers stay on this page until you choose to send them. With your consent, Casa Hijama stores them privately so the team can reply. This is not a diagnosis.</p>
      <p class="bj-urgent" hidden>${urgent}</p>
      <form class="bj-intake-form">
        <div class="bj-questions">${questionMarkup(defaultBodyQuestions.questions)}</div>
        <button class="bj-review" type="submit">Review conversation notes <span aria-hidden="true">↗</span></button>
      </form>
      <div class="bj-intake-result" hidden aria-live="polite"><h4 tabindex="-1">Your conversation notes</h4><ul class="bj-answer-summary"></ul><p data-claim-slot="body_checkin_guidance" data-claim-fallback="Use these notes to explain what is happening and what you want to discuss. Ask a qualified clinician about medical concerns; the NIH cupping guide explains evidence and safety.">Use these notes to explain what is happening and what you want to discuss. Ask a qualified clinician about medical concerns; the NIH cupping guide explains evidence and safety.</p><div class="bj-product-note"><span>PRODUCTS TO ASK ABOUT</span><p>Ask the Casa Hijama team about current product details. Product choices do not determine which care is suitable for you.</p><a href="${import.meta.env.BASE_URL}products">Browse the shop <span aria-hidden="true">↗</span></a></div><button class="bj-edit" type="button">Edit answers <span aria-hidden="true">↶</span></button><form class="bj-contact-form" aria-labelledby="bj-contact-title"><h4 id="bj-contact-title">Send your check-in to Casa.</h4><p>Leave your contact details so the Casa Hijama team can reply. Your answers are shared only when you press the button below.</p><div class="bj-contact-grid"><label>First name <span aria-hidden="true">*</span><input name="firstName" autocomplete="given-name" maxlength="100" required></label><label>Surname <span aria-hidden="true">*</span><input name="surname" autocomplete="family-name" maxlength="100" required></label><label>Email <span aria-hidden="true">*</span><input name="email" type="email" autocomplete="email" maxlength="254" required></label><label>WhatsApp number <span aria-hidden="true">*</span><input name="phone" type="tel" autocomplete="tel" maxlength="32" required placeholder="Your WhatsApp number"></label></div><label class="bj-contact-consent"><input name="consentHealth" type="checkbox" required><span>I agree to Casa Hijama storing my body check-in answers and contact details so the team can reply to me.</span></label><button class="bj-send" type="submit">Send to Casa Hijama</button><p class="bj-send-status" role="status" aria-live="polite"></p></form><div class="bj-saved" hidden role="status" aria-live="polite"><span class="bj-saved-mark" aria-hidden="true">✓</span><strong tabindex="-1">Your check-in is saved.</strong><p>Casa Hijama can review your answers and contact details. A team member may contact you; this is not a diagnosis or a confirmed appointment.</p><span class="bj-saved-reference-label">YOUR REFERENCE</span><span class="bj-saved-reference"></span></div></div>
    </div></dialog>
  </section>`;
}

export function initBodyJourney() {
  const section = document.querySelector('.bj');
  if (!section) return () => {};
  const stage = section.querySelector('.bj-stage');
  const status = section.querySelector('.bj-status');
  const areaButtons = [...section.querySelectorAll('[data-area]')];
  const viewButtons = [...section.querySelectorAll('.bj-views button')];
  const zoomButtons = [...section.querySelectorAll('[data-zoom]')];
  const turn = section.querySelector('.bj-turn');
  const checkIn = section.querySelector('.bj-checkin-trigger');
  const dialog = section.querySelector('.bj-dialog');
  const form = section.querySelector('.bj-intake-form');
  const result = section.querySelector('.bj-intake-result');
  const contactForm = section.querySelector('.bj-contact-form');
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
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const stop = new AbortController();
  let chosen = [];
  let latest = null;
  let scene = null;
  let zoom = 1;
  let trigger = null;
  let checkInAreas = [];
  let checkInRequestId = null;
  let checkInSaveUncertain = false;
  let checkInRefusal = '';
  const savedCheckInMessage = 'Casa Hijama can review your answers and contact details. A team member may contact you; this is not a diagnosis or a confirmed appointment.';
  const uncertainMessage = 'We could not confirm whether Casa Hijama received your check-in. Your answers are still here. Select Send to Casa Hijama again to check the original request. If it was saved, you will see its reference. Changes made before retrying may not be saved.';
  const checkInValues = () => JSON.stringify({
    regions: checkInAreas,
    answers: Object.fromEntries(new FormData(form)),
    contact: Object.fromEntries(['firstName', 'surname', 'email', 'phone'].map(key => [key, String(new FormData(contactForm).get(key) || '').trim()])),
  });

  /** Shows the right still picture until the 3D figure is ready, or for good when 3D is not available. */
  function showStill() {
    if (scene) return;
    for (const image of stage.querySelectorAll('.bj-still')) {
      const shown = image.dataset.view === section.dataset.view && image.dataset.side === section.dataset.side;
      if (shown && image.dataset.src) { image.src = image.dataset.src; delete image.dataset.src; }
      image.hidden = !shown;
    }
  }

  function setSide(side) {
    section.dataset.side = side;
    turn.firstChild.textContent = side === 'front' ? 'Show back ' : 'Show front ';
    stage.setAttribute('aria-label', `Human ${section.dataset.view === 'bones' ? 'skeleton' : 'figure'}, ${side} view`);
    showStill();
  }

  function setZoom(value) {
    zoom = Math.max(1, Math.min(2.5, value));
    zoomButtons.forEach(button => { button.disabled = !scene || (button.dataset.zoom === 'in' ? zoom >= 2.5 : zoom <= 1); });
    scene?.zoom(zoom, bodyAreas.find(({ id }) => id === latest));
  }

  function toggle(id) {
    const adding = !chosen.includes(id);
    chosen = adding ? checkBodyAreas([...chosen, id]) : chosen.filter(item => item !== id);
    latest = adding ? id : chosen.at(-1) ?? null;
    areaButtons.forEach(button => button.setAttribute('aria-pressed', String(chosen.includes(button.dataset.area))));
    for (const text of section.querySelectorAll('.bj-guidance p')) text.hidden = text.dataset.for !== (approved[latest] ? latest : 'general');
    section.querySelector('.bj-content .bj-urgent').hidden = !needsUrgentNote(chosen);
    checkIn.querySelector('.bj-checkin-label').textContent = chosen.length ? `Continue with ${chosen.length} ${chosen.length === 1 ? 'area' : 'areas'}` : 'Choose an area to start';
    status.textContent = `${bodyAreaLabel(id)} ${adding ? 'added' : 'removed'}. ${chosen.length} chosen.`;
    scene?.choose(chosen);
    if (!adding) return;
    const area = bodyAreas.find(item => item.id === id);
    if (scene) scene.look(area); else setSide(area.side);
  }

  async function setView(view) {
    section.dataset.view = view;
    viewButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    setSide(section.dataset.side);
    if (!scene) return;
    try {
      if (view === 'bones') status.textContent = 'Loading the skeleton…';
      await scene.showBones(view === 'bones');
      if (section.dataset.view === view) status.textContent = view === 'bones' ? 'Skeleton shown.' : 'Skin shown.';
      else await scene.showBones(section.dataset.view === 'bones');
    } catch {
      if (section.dataset.view !== 'bones') return;
      await setView('skin');
      status.textContent = 'The skeleton could not load. Check your connection and choose Skeleton again.';
    }
  }

  // Setting up the 3D figure is heavy work, so it happens only while the page is still. The still pictures show until then.
  let movedAt = 0;
  for (const type of ['scroll', 'touchstart', 'touchmove', 'wheel']) window.addEventListener(type, () => { movedAt = performance.now(); }, { passive: true, signal: stop.signal });
  const quiet = () => new Promise(resolve => {
    const check = () => { const left = movedAt + 400 - performance.now(); if (left > 0) setTimeout(check, left); else resolve(); };
    check();
  });

  async function start3d() {
    try {
      await quiet();
      const { createBodyScene } = await import('./body-scene.js');
      const made = await createBodyScene(stage, { onPick: toggle, onTurn: setSide, still: () => reduce.matches, quiet, signal: stop.signal });
      if (stop.signal.aborted) { made?.dispose(); return; }
      scene = made;
      made.canvas.addEventListener('webglcontextlost', () => { scene = null; made.dispose(); section.classList.remove('bj--live'); showStill(); setZoom(1); });
      scene.choose(chosen);
      scene.face(section.dataset.side);
      section.classList.add('bj--live');
      setZoom(1);
      if (section.dataset.view === 'bones') await setView('bones');
      // On a good connection the skeleton is fetched quietly, so the switch is instant.
      else if (!navigator.connection?.saveData && !/2g|3g/.test(navigator.connection?.effectiveType ?? '')) (window.requestIdleCallback ?? setTimeout)(() => scene?.loadBones().catch(() => {}));
    } catch { /* The still pictures and every button keep working. */ }
  }
  const near = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    near.disconnect();
    void start3d();
  }, { rootMargin: '60% 0px' });
  near.observe(section);

  let bodyQuestions = defaultBodyQuestions;
  const introText = dialogIntro.textContent;
  async function loadQuestions() {
    try {
      const response = await fetch('/api/body-questions', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (response.ok) bodyQuestions = bodyQuestionsFrom((await response.json()).data);
    } catch { /* Keep the last known questions; the server checks them again when the form is sent. */ }
  }
  function showQuestions() {
    form.querySelector('.bj-questions').innerHTML = questionMarkup(bodyQuestions.questions);
    dialogIntro.textContent = introText;
  }
  void loadQuestions();

  const areaNames = () => checkInAreas.map(bodyAreaLabel).join(', ');
  const areasChanged = () => chosen.length > 0 && String(chosen) !== String(checkInAreas);
  function takeAreas() {
    checkInAreas = [...chosen];
    section.querySelector('.bj-dialog-region').textContent = areaNames();
    dialog.querySelector('.bj-urgent').hidden = !needsUrgentNote(checkInAreas);
  }

  function openCheckIn(source) {
    if (!chosen.length) {
      status.textContent = 'Choose at least one body area first.';
      areaButtons[0].focus();
      return;
    }
    trigger = source;
    const unfinished = checkInRequestId && savedState.hidden;
    // A send that is running, or may have arrived, keeps its own areas and says so.
    if (unfinished && (checkInSaveUncertain || sendButton.disabled)) {
      const since = areasChanged() ? ' Your choice of areas has changed since then and is not part of it.' : '';
      sendStatus.textContent = sendButton.disabled ? `Saving your check-in for ${areaNames()}…${since}`
        : since ? `This check-in was sent for ${areaNames()}. Select Send to Casa Hijama again to check whether it arrived.${since} You can send the new choice in another check-in.` : uncertainMessage;
      dialog.showModal();
      return;
    }
    takeAreas();
    // A refused send keeps the answers and contact details, and goes out again with the areas chosen now.
    if (unfinished) { sendStatus.textContent = checkInRefusal; dialog.showModal(); return; }
    showQuestions();
    contactForm.reset();
    contactForm.hidden = false;
    savedState.hidden = true;
    contactJump.hidden = false;
    section.querySelector('.bj-edit').hidden = false;
    sendStatus.textContent = '';
    sendButton.disabled = false;
    checkInRequestId = null;
    checkInSaveUncertain = false;
    savedState.querySelector('p').textContent = savedCheckInMessage;
    form.hidden = false;
    result.hidden = true;
    dialogTitle.textContent = 'Prepare for a conversation.';
    dialogIntro.hidden = false;
    dialog.showModal();
  }

  areaButtons.forEach(button => button.addEventListener('click', () => toggle(button.dataset.area)));
  viewButtons.forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  zoomButtons.forEach(button => button.addEventListener('click', () => setZoom(zoom + (button.dataset.zoom === 'in' ? .75 : -.75))));
  turn.addEventListener('click', () => {
    const side = section.dataset.side === 'front' ? 'back' : 'front';
    if (scene) scene.face(side); else setSide(side);
  });
  checkIn.addEventListener('click', event => openCheckIn(event.currentTarget));
  section.querySelector('.bj-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { trigger?.focus(); trigger = null; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const answers = new FormData(form);
    const summary = section.querySelector('.bj-answer-summary');
    summary.hidden = false;
    result.querySelector('h4').textContent = 'Your conversation notes';
    summary.replaceChildren(...bodyQuestions.questions.map(({ id, text }) => {
      const item = document.createElement('li');
      const label = document.createElement('strong');
      label.textContent = `${text} `;
      item.append(label, document.createTextNode(String(answers.get(id) || 'Not selected')));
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
    if (!sendButton.disabled && !checkInSaveUncertain) sendStatus.textContent = checkInRefusal = '';
  });
  contactForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!contactForm.reportValidity() || sendButton.disabled) return;
    const answers = new FormData(form);
    const details = new FormData(contactForm);
    const keys = bodyQuestions.questions.map(({ id }) => id);
    if (keys.some(key => !answers.get(key))) { sendStatus.textContent = 'Please answer every check-in question first.'; return; }
    checkInRequestId ||= crypto.randomUUID();
    const submittedValues = checkInValues();
    sendButton.disabled = true;
    // Once a send may have arrived, a later refusal does not change that.
    const unsureBefore = checkInSaveUncertain;
    checkInSaveUncertain = false;
    sendStatus.textContent = 'Saving your check-in…';
    try {
      const response = await fetch('/api/body-checkins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          requestId: checkInRequestId,
          regions: checkInAreas,
          questionsRevision: bodyQuestions.revision,
          answers: Object.fromEntries(keys.map(key => [key, String(answers.get(key))])),
          firstName: String(details.get('firstName') || '').trim(),
          surname: String(details.get('surname') || '').trim(),
          email: String(details.get('email') || '').trim(),
          phone: String(details.get('phone') || '').trim(),
          consentHealth: details.get('consentHealth') === 'on',
        }),
      });
      const payload = await response.json();
      if (payload.error?.code === 'BODY_QUESTIONS_CHANGED') {
        checkInRequestId = null;
        if (areasChanged()) takeAreas();
        await loadQuestions();
        showQuestions();
        editAnswers();
        dialogIntro.textContent = 'Casa Hijama has just updated these questions, so nothing was sent. Please answer them again. Your contact details are still filled in.';
        sendStatus.textContent = '';
        sendButton.disabled = false;
        return;
      }
      // A server fault can follow a save, so only a clear refusal counts as not saved.
      if (response.status >= 500 || (response.ok && !payload.data?.reference)) throw new TypeError('No clear answer.');
      if (!response.ok) throw new Error(payload.error?.message || 'We could not save your check-in. Please try again.');
      const changedAfterSubmit = submittedValues !== checkInValues();
      const changesNotSaved = payload.data.changesNotSaved || changedAfterSubmit;
      savedState.querySelector('p').textContent = changesNotSaved
        ? 'Your original check-in is saved under this reference. Changes made after that submission were not saved. If you need to update Casa Hijama, please start another check-in or contact the team.'
        : areasChanged() ? `${savedCheckInMessage} It covers ${areaNames()}. Your choice of areas has changed since then; to send the new choice, start another check-in.` : savedCheckInMessage;
      section.querySelector('.bj-answer-summary').hidden = Boolean(changesNotSaved);
      result.querySelector('h4').textContent = changesNotSaved ? 'Your original check-in was received' : 'Your conversation notes';
      savedState.querySelector('.bj-saved-reference').textContent = payload.data.reference;
      contactForm.hidden = true;
      section.querySelector('.bj-edit').hidden = true;
      contactJump.hidden = true;
      savedState.hidden = false;
      result.prepend(savedState);
      dialogTitle.textContent = 'Check-in received.';
      if (!dialog.open) status.textContent = `Your check-in for ${areaNames()} is saved. Your reference is ${payload.data.reference}.`;
      dialog.scrollTop = 0;
      dialogTitle.focus();
    } catch (error) {
      const noAnswer = error instanceof TypeError || error instanceof SyntaxError || error?.name === 'AbortError';
      checkInSaveUncertain = unsureBefore || noAnswer;
      checkInRefusal = noAnswer ? '' : error.message;
      sendStatus.textContent = noAnswer ? uncertainMessage : unsureBefore ? `${checkInRefusal} We still cannot confirm whether your earlier send arrived.` : checkInRefusal;
      // Nothing was saved, so areas chosen while it was being sent can still be included.
      if (!checkInSaveUncertain && areasChanged()) {
        takeAreas();
        sendStatus.textContent += ` Your check-in now covers ${areaNames()}.`;
      }
      sendButton.disabled = false;
      requestAnimationFrame(() => {
        if (!dialog.open) return;
        sendStatus.focus({ preventScroll: true });
        dialog.scrollTop = dialog.scrollHeight;
      });
    }
  });
  function editAnswers() {
    result.hidden = true;
    form.hidden = false;
    dialogTitle.textContent = 'Prepare for a conversation.';
    dialogIntro.hidden = false;
    dialog.scrollTop = 0;
    form.querySelector('input:checked, input').focus();
  }
  section.querySelector('.bj-edit').addEventListener('click', editAnswers);

  setZoom(1);
  showStill();
  return () => { stop.abort(); near.disconnect(); scene?.dispose(); scene = null; };
}
