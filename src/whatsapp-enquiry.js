import './whatsapp-enquiry.css';

const categories = [
  ['consultation', 'A treatment consultation'],
  ['availability', 'Appointment availability'],
  ['products', 'Products'],
  ['bookings', 'An existing booking'],
  ['other', 'Something else'],
];

export function initWhatsappEnquiry(route) {
  if (route === '/admin' || route === '/super-admin') return;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'enquiry-fab';
  trigger.setAttribute('aria-label', 'Ask Casa Hijama a question on WhatsApp');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16 .9A15 15 0 0 0 3 23.4L.9 31l7.8-2.1A15.1 15.1 0 1 0 16 .9Zm0 27.3a12.1 12.1 0 0 1-6.2-1.7l-.4-.3-4.6 1.2 1.2-4.5-.3-.5A12.1 12.1 0 1 1 16 28.2Zm6.6-9.1c-.4-.2-2.2-1.1-2.5-1.2-.3-.1-.6-.2-.8.2-.2.4-1 1.2-1.2 1.4-.2.2-.4.3-.8.1a10 10 0 0 1-4.9-4.3c-.4-.7.4-.7 1.1-1.9.1-.2.1-.5 0-.7l-1.2-2.8c-.3-.7-.6-.6-.8-.6h-.7c-.3 0-.7.1-1 .5-.4.4-1.3 1.3-1.3 3.1s1.3 3.6 1.5 3.8a13.8 13.8 0 0 0 5.2 4.8 4.8 0 0 0 4.6.4c1.4-.6 2.2-1.9 2.4-2.6.2-.7.2-1.3.1-1.4-.2-.2-.4-.3-.8-.5Z"/></svg><span>Ask us</span>';

  const dialog = document.createElement('dialog');
  dialog.className = 'enquiry-dialog';
  dialog.setAttribute('aria-labelledby', 'enquiry-title');
  dialog.innerHTML = `<div class="enquiry-panel"><button type="button" class="enquiry-close" aria-label="Close enquiry">×</button><div class="enquiry-intro"><span class="eyebrow">A CONVERSATION STARTS HERE</span><h2 id="enquiry-title" tabindex="-1">Ask us<br><em>anything.</em></h2><p>Tell us what you would like to know. We will save your enquiry, then you can continue the conversation in WhatsApp.</p></div><form class="enquiry-form"><div class="enquiry-fields"><label>Your name <span aria-hidden="true">*</span><input name="name" autocomplete="name" maxlength="160" required placeholder="How should we address you?"></label><label>Email <span aria-hidden="true">*</span><input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="you@example.com"></label><label>What is this about? <span aria-hidden="true">*</span><select name="category" required><option value="">Choose a topic</option>${categories.map(([value,label]) => `<option value="${value}">${label}</option>`).join('')}</select></label><label>Phone / WhatsApp <span class="enquiry-optional">Optional</span><input name="phone" type="tel" autocomplete="tel" maxlength="32" placeholder="Your number, if you prefer a call"></label><label class="enquiry-message">Your question <span class="enquiry-optional">Optional</span><textarea name="message" rows="3" maxlength="500" placeholder="A short message helps us prepare a useful reply."></textarea></label></div><label class="enquiry-consent"><input name="consent" type="checkbox" required><span>I agree to share these details with Casa Hijama so the team can respond to my enquiry.</span></label><button class="button button-primary enquiry-submit" type="submit">Save enquiry <span aria-hidden="true">↗</span></button><p class="enquiry-form-note">You will choose when to open WhatsApp. This form does not send a message for you.</p><p class="enquiry-status" role="status" aria-live="polite"></p></form><section class="enquiry-result" hidden aria-labelledby="enquiry-result-title"><span class="enquiry-result-mark" aria-hidden="true">✓</span><span class="eyebrow">ENQUIRY SAVED</span><h2 id="enquiry-result-title" tabindex="-1">Your enquiry is saved.</h2><p>The Casa Hijama team can review your details. Continue in WhatsApp when you are ready to send the conversation there.</p><div class="enquiry-reference"><span>YOUR REFERENCE</span><strong></strong></div><a class="button button-primary enquiry-whatsapp" target="_blank" rel="noopener noreferrer">Continue in WhatsApp <span aria-hidden="true">↗</span></a><button type="button" class="enquiry-again">Ask another question</button></section></div>`;
  document.body.append(trigger, dialog);

  const form = dialog.querySelector('form');
  const result = dialog.querySelector('.enquiry-result');
  const savedDetails = document.createElement('div');
  savedDetails.className = 'enquiry-saved-details';
  savedDetails.hidden = true;
  savedDetails.innerHTML = '<strong>Details that were saved</strong><dl><div><dt>Name</dt><dd data-saved="name"></dd></div><div><dt>Email</dt><dd data-saved="email"></dd></div><div><dt>WhatsApp</dt><dd data-saved="phone"></dd></div><div><dt>Topic</dt><dd data-saved="category"></dd></div><div><dt>Question</dt><dd data-saved="message"></dd></div></dl>';
  result.querySelector('.enquiry-reference').before(savedDetails);
  const status = dialog.querySelector('.enquiry-status');
  status.tabIndex = -1;
  const submit = dialog.querySelector('.enquiry-submit');
  const recovery = document.createElement('div');
  recovery.className = 'enquiry-recovery';
  recovery.hidden = true;
  recovery.innerHTML = '<p>Your original enquiry may have been saved. Check that same attempt before sending changed details.</p><div><button type="button" class="button button-primary enquiry-retry-original">Check original enquiry <span aria-hidden="true">↻</span></button><button type="button" class="button enquiry-start-new">Start a separate enquiry</button></div><small>A separate enquiry may create another record if the first one was saved.</small>';
  status.after(recovery);
  const pendingKey = 'casa-enquiry-pending-v1';
  const readPending = () => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
      return saved?.version === 1 && typeof saved.payload?.requestId === 'string' && /^[0-9a-f-]{36}$/i.test(saved.payload.requestId) && saved.payload.consent === true ? saved : null;
    } catch { return null; }
  };
  let pending = readPending();
  let pendingPersisted = Boolean(pending);
  let recoveryBlocked = false;
  let rateLimitTimer = null;
  const revealStatus = () => {
    if (!dialog.open || !status.textContent.trim()) return;
    status.scrollIntoView({ block: 'center', behavior: 'auto' });
    status.focus({ preventScroll: true });
  };
  const storePending = () => {
    try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); pendingPersisted = true; return true; }
    catch { pendingPersisted = false; return false; }
  };
  const clearPending = () => {
    pending = null; pendingPersisted = false; recoveryBlocked = false;
    if (rateLimitTimer) clearTimeout(rateLimitTimer);
    rateLimitTimer = null;
    try { sessionStorage.removeItem(pendingKey); } catch { /* No stored copy remains under our control. */ }
  };
  const showRecovery = message => {
    recovery.hidden = !pending;
    recovery.querySelector('.enquiry-retry-original').disabled = !pending || recoveryBlocked;
    submit.disabled = Boolean(pending);
    submit.hidden = Boolean(pending);
    if (message) status.textContent = message;
  };
  if (pending) {
    for (const key of ['name', 'email', 'phone', 'category', 'message']) form.elements[key].value = pending.payload[key] || '';
    form.elements.consent.checked = true;
    showRecovery('We could not verify whether your earlier enquiry was saved. Check the original attempt before starting another.');
  }
  let opener = null;
  let oldOverflow = '';
  let openedFromProduct = false;
  let generatedProductQuestion = '';
  const updateProductQuestion = () => {
    const productQuestion = form.elements.category.value === 'products';
    form.elements.message.required = productQuestion;
    form.elements.message.placeholder = productQuestion
      ? 'Tell us which product interests you and what you want to know about ingredients or suitability.'
      : 'A short message helps us prepare a useful reply.';
    form.querySelector('.enquiry-message .enquiry-optional').textContent = productQuestion ? 'Required for product help' : 'Optional';
  };
  const resetToForm = () => {
    result.hidden = true;
    form.hidden = false;
    dialog.classList.remove('is-saved');
    form.reset();
    updateProductQuestion();
    status.textContent = '';
    submit.disabled = false;
    submit.hidden = false;
    clearPending();
    recovery.hidden = true;
  };
  const open = (category = '', productName = '', shoppingNeedLabel = '') => {
    if (dialog.open) return;
    opener = document.activeElement;
    oldOverflow = document.body.style.overflow;
    if (category && categories.some(([value]) => value === category)) {
      if (!result.hidden) resetToForm();
      if (!pending) form.elements.category.value = category;
      if (!pending && category === 'products' && (productName || shoppingNeedLabel) && (!form.elements.message.value.trim() || form.elements.message.value === generatedProductQuestion)) {
        generatedProductQuestion = productName
          ? `I would like to ask about ${String(productName).slice(0, 160)}${shoppingNeedLabel ? ` for ${String(shoppingNeedLabel).slice(0, 80)}` : ''}. `
          : `I would like to ask which products might fit ${String(shoppingNeedLabel).slice(0, 80)}. `;
        form.elements.message.value = generatedProductQuestion;
      }
      openedFromProduct = category === 'products';
    } else {
      if (!result.hidden) resetToForm();
      if (openedFromProduct && !pending) form.elements.category.value = '';
      openedFromProduct = false;
    }
    updateProductQuestion();
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    if (pending) revealStatus();
    else dialog.querySelector('#enquiry-title').focus();
  };
  const close = () => {
    if (!dialog.open) return;
    dialog.close();
    document.body.style.overflow = oldOverflow;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  };
  trigger.addEventListener('click', () => open());
  trigger.addEventListener('casa:open-product-enquiry', event => open('products', event.detail?.productName || '', event.detail?.shoppingNeedLabel || ''));
  form.elements.category.addEventListener('change', updateProductQuestion);
  dialog.querySelector('.enquiry-close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  form.addEventListener('input', () => { if (!pending && !submit.disabled) status.textContent = ''; });
  const sendPending = async () => {
    if (!pending || recoveryBlocked) return;
    const wasAlreadyUncertain = Boolean(pending.uncertain);
    const retry = recovery.querySelector('.enquiry-retry-original');
    retry.disabled = true;
    submit.disabled = true;
    status.textContent = 'Checking your original enquiry…';
    let response;
    try {
      response = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(pending.payload),
      });
      const payload = await response.json();
      const saved = payload.data;
      if (!response.ok) throw new Error(payload.error?.message || 'We could not save your enquiry. Please try again.');
      if (response.status !== 201 || !saved?.id || !saved?.reference || !/^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(String(saved.whatsappUrl || ''))) throw new Error('We could not verify that your enquiry was saved. Please try again.');
      clearPending();
      recovery.hidden = true;
      const currentFields = new FormData(form);
      const savedContact = saved.savedContact || {};
      const altered = ['name', 'email', 'phone'].some(key => String(currentFields.get(key) || '').trim() !== String(savedContact[key] || '').trim())
        || String(currentFields.get('category') || '') !== String(saved.savedCategory || '')
        || String(currentFields.get('message') || '').trim() !== String(saved.savedMessage || '').trim();
      result.querySelector('p').textContent = altered
        ? 'Your latest edits were not saved. Review the original details below before you continue in WhatsApp, or start another enquiry to send changed details.'
        : 'The Casa Hijama team can review your saved details. Continue in WhatsApp when you are ready to send the conversation there.';
      savedDetails.hidden = !altered;
      if (altered) {
        const fields = {
          name: savedContact.name || 'Not provided', email: savedContact.email || 'Not provided',
          phone: savedContact.phone || 'Not provided',
          category: categories.find(([value]) => value === saved.savedCategory)?.[1] || 'Not recorded',
          message: saved.savedMessage || 'No question supplied.',
        };
        for (const [key, value] of Object.entries(fields)) savedDetails.querySelector(`[data-saved="${key}"]`).textContent = value;
      }
      result.querySelector('.enquiry-reference strong').textContent = saved.reference;
      result.querySelector('.enquiry-whatsapp').href = saved.whatsappUrl;
      form.hidden = true;
      result.hidden = false;
      dialog.classList.add('is-saved');
      dialog.querySelector('#enquiry-result-title').focus();
    } catch (error) {
      if (response?.status === 400 && !wasAlreadyUncertain) {
        clearPending();
        recovery.hidden = true;
        submit.disabled = false;
        submit.hidden = false;
        status.textContent = error.message || 'Please correct your enquiry and try again.';
        revealStatus();
      } else {
        recoveryBlocked = response?.status === 409 || response?.status === 429;
        pending.uncertain = true;
        storePending();
        if (response?.status === 429 && !pendingPersisted) {
          rateLimitTimer = setTimeout(() => {
            if (!pending) return;
            recoveryBlocked = false;
            showRecovery('You can now check the original attempt in this tab. Keep this tab open until it is confirmed.');
            revealStatus();
          }, 60 * 60 * 1000);
        }
        showRecovery(recoveryBlocked
          ? response?.status === 429
            ? pendingPersisted
              ? 'Too many requests were made just now. Your original attempt is kept in this browser. Please come back later and reload this page to check it; do not send a new enquiry unless you intend a separate request.'
              : 'Too many requests were made just now. Keep this tab open; this browser could not save a reload copy. You can check the original attempt here after an hour, or contact Casa Hijama for help.'
            : 'This original enquiry could not be recovered safely. Contact Casa Hijama, or start a separate enquiry knowing the first may already exist.'
          : 'We could not verify whether the original enquiry was saved. Check that same attempt before starting another.');
        revealStatus();
      }
    }
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (pending || submit.disabled || !form.reportValidity()) return;
    const fields = new FormData(form);
    pending = { version: 1, createdAt: Date.now(), payload: { requestId: crypto.randomUUID(), name: String(fields.get('name') || '').trim(), email: String(fields.get('email') || '').trim(), phone: String(fields.get('phone') || '').trim(), category: String(fields.get('category') || ''), message: String(fields.get('message') || '').trim(), consent: true } };
    if (!storePending()) {
      pending = null;
      status.textContent = 'Your browser cannot keep a safe retry record, so your enquiry was not sent. Please allow session storage or use another browser.';
      revealStatus();
      return;
    }
    sendPending();
  });
  recovery.querySelector('.enquiry-retry-original').addEventListener('click', () => sendPending());
  recovery.querySelector('.enquiry-start-new').addEventListener('click', () => {
    clearPending();
    recovery.hidden = true;
    submit.disabled = false;
    submit.hidden = false;
    form.elements.category.value = openedFromProduct ? 'products' : '';
    status.textContent = 'This is a separate enquiry. The earlier attempt may already be saved.';
    form.elements.name.focus();
  });
  dialog.querySelector('.enquiry-again').addEventListener('click', () => {
    resetToForm();
    form.elements.name.focus();
  });
}

