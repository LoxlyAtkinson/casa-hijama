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
  const status = dialog.querySelector('.enquiry-status');
  const submit = dialog.querySelector('.enquiry-submit');
  let opener = null;
  let oldOverflow = '';
  let requestId = null;
  const open = () => {
    opener = document.activeElement;
    oldOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    dialog.querySelector('#enquiry-title').focus();
  };
  const close = () => {
    if (!dialog.open) return;
    dialog.close();
    document.body.style.overflow = oldOverflow;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  };
  trigger.addEventListener('click', open);
  dialog.querySelector('.enquiry-close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  form.addEventListener('input', () => { if (!submit.disabled) status.textContent = ''; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity() || submit.disabled) return;
    const fields = new FormData(form);
    requestId ||= crypto.randomUUID();
    submit.disabled = true;
    status.textContent = 'Saving your enquiry…';
    try {
      const response = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ requestId, name: String(fields.get('name') || '').trim(), email: String(fields.get('email') || '').trim(), phone: String(fields.get('phone') || '').trim(), category: String(fields.get('category') || ''), message: String(fields.get('message') || '').trim(), consent: true }),
      });
      const payload = await response.json();
      const saved = payload.data;
      if (!response.ok) throw new Error(payload.error?.message || 'We could not save your enquiry. Please try again.');
      if (response.status !== 201 || !saved?.id || !saved?.reference || !/^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(String(saved.whatsappUrl || ''))) throw new Error('We could not verify that your enquiry was saved. Please try again.');
      const currentFields = new FormData(form);
      const savedContact = saved.savedContact || {};
      const altered = ['name', 'email', 'phone'].some(key => String(currentFields.get(key) || '').trim() !== String(savedContact[key] || '').trim())
        || String(currentFields.get('category') || '') !== String(saved.savedCategory || '')
        || String(currentFields.get('message') || '').trim() !== String(saved.savedMessage || '').trim();
      result.querySelector('p').textContent = altered
        ? `Reference ${saved.reference} was saved for ${savedContact.name || 'your original contact'} (${savedContact.email || 'email not provided'}). Your latest edits were not saved. Start another enquiry to send changed details, or continue in WhatsApp with the original message.`
        : 'The Casa Hijama team can review your saved details. Continue in WhatsApp when you are ready to send the conversation there.';
      result.querySelector('.enquiry-reference strong').textContent = saved.reference;
      result.querySelector('.enquiry-whatsapp').href = saved.whatsappUrl;
      form.hidden = true;
      result.hidden = false;
      dialog.classList.add('is-saved');
      dialog.querySelector('#enquiry-result-title').focus();
    } catch (error) {
      status.textContent = error.message || 'We could not save your enquiry. Please try again.';
      submit.disabled = false;
    }
  });
  dialog.querySelector('.enquiry-again').addEventListener('click', () => {
    result.hidden = true;
    form.hidden = false;
    dialog.classList.remove('is-saved');
    form.reset();
    status.textContent = '';
    submit.disabled = false;
    requestId = null;
    form.elements.name.focus();
  });
}

