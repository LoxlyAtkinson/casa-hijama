import { showWhenNear } from './media-fallback.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

let current = null;
let pending = null;
const previewId = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('service-facts-preview') : null;
export const serviceFactsPreviewId = /^[1-9]\d{0,14}$/.test(previewId || '') ? previewId : null;
const sastDate = () => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
const todaySast = () => { const { year, month, day } = sastDate(); return `${year}-${month}-${day}`; };
export const currentOffer = offer => {
  const today = todaySast();
  return offer && (!offer.effectiveFrom || String(offer.effectiveFrom).slice(0, 10) <= today) && (!offer.effectiveTo || String(offer.effectiveTo).slice(0, 10) >= today) ? offer : null;
};

export function approvedServiceFacts() { return current; }

export async function loadServiceFacts({ refresh = false } = {}) {
  if (current && !refresh) return current;
  if (pending && !refresh) return pending;
  const endpoint = serviceFactsPreviewId ? `/api/admin/service-facts/proposals/${serviceFactsPreviewId}/preview` : '/api/service-facts';
  pending = fetch(endpoint, { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store' })
    .then(async response => {
      const payload = await response.json();
      const data = serviceFactsPreviewId ? payload?.data?.projection : payload?.data;
      if (!response.ok || data?.schemaVersion !== 1 || !Number.isSafeInteger(data.revision) || !Array.isArray(data.services)) throw new Error('Reviewed treatment details are unavailable.');
      if (serviceFactsPreviewId && (!data.preview || !data.notBookable)) throw new Error('Private preview is unavailable.');
      current = data;
      return data;
    }).finally(() => { pending = null; });
  return pending;
}

const publicKeys = { wet: 'wet-cupping', dry: 'dry-cupping', massage: 'massage', combined: 'hijama-massage' };
const activeTreatmentLinks = new WeakMap();
const serviceByKey = (facts, key) => facts.services.find(service => service.publicKey === (publicKeys[key] || key));
const contact = 'Use the WhatsApp enquiry button to ask Casa Hijama about this treatment.';
const priceText = offer => offer?.price?.kind === 'amount' && Number.isSafeInteger(offer.price.amountCents)
  ? new Intl.NumberFormat('en-ZA', { style: 'currency', currency: offer.price.currency || 'ZAR', maximumFractionDigits: 0 }).format(offer.price.amountCents / 100)
  : offer?.price?.kind === 'on_request' ? 'Price on request' : 'Price to confirm';

export function applyServiceFacts(facts, root = document) {
  facts = { ...facts, services: facts.services.map(service => ({ ...service, offer: currentOffer(service.offer) })) };
  root.documentElement?.setAttribute('data-service-facts-revision', String(facts.revision));
  if (facts.preview) root.documentElement?.setAttribute('data-service-facts-preview', serviceFactsPreviewId || '1');
  root.querySelectorAll('[data-service-key]').forEach(section => {
    const service = serviceByKey(facts, section.dataset.serviceKey);
    section.dataset.serviceId = service ? String(service.id) : '';
    section.classList.toggle('is-service-unavailable', !service);
    if (section.classList.contains('treatment-detail')) {
      const link = section.querySelector('.underline-link');
      if (link) {
        if (!activeTreatmentLinks.has(link)) activeTreatmentLinks.set(link, { href: link.getAttribute('href'), html: link.innerHTML });
        const active = activeTreatmentLinks.get(link);
        if (service) { link.setAttribute('href', active.href); link.removeAttribute('aria-disabled'); }
        else { link.removeAttribute('href'); link.setAttribute('aria-disabled', 'true'); }
        link.innerHTML = service ? active.html : 'Ask about this care using the WhatsApp enquiry button';
      }
    }
    const name = section.querySelector('[data-service-name]');
    if (name) name.textContent = service?.name || 'Ask about this care';
    const duration = section.querySelector('[data-service-duration]');
    if (duration) duration.textContent = service ? `${service.durationMinutes} minute session` : 'Session details to confirm';
    const details = section.querySelector('[data-service-details]');
    if (details) {
      if (!service) details.textContent = 'Contact Casa Hijama to ask whether this treatment is currently offered.';
      else {
        const offer = service.offer;
        const inclusions = [offer?.cupCountText, offer?.includedMassageMinutes != null ? `${offer.includedMassageMinutes} minute massage included` : null, offer?.eligibilityText].filter(Boolean);
        details.textContent = `${service.durationMinutes} minute session. ${inclusions.join('. ')}${inclusions.length ? '. ' : ''}${priceText(offer)}.`;
      }
    }
  });
  const cards = root.querySelector('.treatment-grid');
  if (cards) {
    const combined = serviceByKey(facts, 'combined');
    cards.querySelector('[data-service-key="combined"]')?.remove();
    if (combined) {
      cards.insertAdjacentHTML('beforeend', `<a href="/cupping-therapy#hijama" class="treatment-card" data-service-key="combined" data-service-id="${Number(combined.id)}"><div class="treatment-number">04 / TREATMENT</div><div class="treatment-art art-combined"></div><div class="treatment-bottom"><h3>${escapeHtml(combined.name)}</h3><span class="round-arrow">↗</span></div></a>`);
      showWhenNear(cards.querySelector('.art-combined'));
    }
    cards.querySelectorAll('[data-service-key]').forEach(card => { card.hidden = !card.dataset.serviceId; });
    cards.dataset.serviceCount = String(cards.querySelectorAll('.treatment-card:not([hidden])').length);
    let empty = root.querySelector('.treatments-empty');
    if (!empty) { empty = document.createElement('p'); empty.className = 'treatments-empty'; empty.innerHTML = `Current treatment details are being confirmed. ${contact}`; cards.after(empty); }
    empty.hidden = facts.services.length > 0;
  }
  const combinedDetail = root.querySelector('.treatment-detail#hijama[data-service-key="combined"]');
  const combined = serviceByKey(facts, 'combined');
  if (combinedDetail) {
    combinedDetail.hidden = !combined;
    combinedDetail.querySelector('[data-service-name]').textContent = combined?.name || 'Treatment details to confirm';
    combinedDetail.querySelector('[data-service-details]').textContent = combined ? `${combined.durationMinutes} minute session. ${priceText(combined.offer)}.` : 'Please contact Casa Hijama for current details.';
  }
  // Treatments staff add later have no written section of their own, so list them after the originals.
  if (combinedDetail) {
    root.querySelector('.treatment-more')?.remove();
    const added = facts.services.filter(service => service.publicKey === `service-${service.id}`);
    if (added.length) {
      const last = [...root.querySelectorAll('.treatment-detail')].pop();
      last.insertAdjacentHTML('afterend', `<section class="treatment-more wrap" aria-labelledby="treatment-more-title"><h2 id="treatment-more-title">More treatments</h2><ul>${added.map(service => `<li data-service-id="${Number(service.id)}"><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(`${service.durationMinutes} minute session. ${priceText(service.offer)}.`)}</p><a class="button button-primary" href="/?booking=open">Request a visit</a></li>`).join('')}</ul></section>`);
    }
  }
  const prices = root.querySelector('.price-grid');
  if (prices) {
    prices.dataset.serviceCount = String(facts.services.length);
    prices.innerHTML = facts.services.length ? facts.services.map((service, index) => `<article class="price-card reveal" data-service-id="${Number(service.id)}"><div class="price-top"><span>TREATMENT</span><span>${String(index + 1).padStart(2, '0')}</span></div><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(`${service.durationMinutes} minute session${service.offer?.cupCountText ? ` · ${service.offer.cupCountText}` : ''}${service.offer?.includedMassageMinutes != null ? ` · ${service.offer.includedMassageMinutes} minute massage included` : ''}`)}</p><strong>${escapeHtml(priceText(service.offer))}</strong>${service.offer ? '<a class="underline-link" href="/?booking=open">Request a session <span aria-hidden="true">↗</span></a>' : '<span class="underline-link">Ask about this care using the WhatsApp enquiry button</span>'}</article>`).join('') : `<p>Treatment details are being confirmed. ${contact}</p>`;
    prices.querySelectorAll('.reveal').forEach(card => card.classList.add('in-view'));
  }
  if (facts.preview && serviceFactsPreviewId) root.querySelectorAll('a[href]').forEach(link => {
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || !['/', '/cupping-therapy', '/more-information'].includes(url.pathname)) return;
    url.searchParams.set('service-facts-preview', serviceFactsPreviewId);
    link.href = url.pathname + url.search + url.hash;
  });
  const faqTreatments = root.querySelector('#questions details:nth-of-type(1) p');
  if (faqTreatments) faqTreatments.textContent = facts.services.length ? facts.services.map(service => service.name).join(', ') + '. Choose a treatment to see its available times.' : 'Please contact Casa Hijama for current treatment options.';
  const faqTherapist = root.querySelector('#questions details:nth-of-type(4) p');
  if (faqTherapist) faqTherapist.textContent = facts.services.some(service => service.therapists?.length) ? 'The booking form shows any approved therapist choices for the selected treatment. You can also choose no preference.' : 'Please ask Casa Hijama about therapist availability for your chosen treatment.';
  const faqPrices = root.querySelector('#questions details:nth-of-type(5) p');
  if (faqPrices) faqPrices.textContent = facts.services.some(service => service.offer) ? 'Current reviewed treatment prices, or a price-on-request label, appear on the home page and in the booking form.' : 'Please contact Casa Hijama for current prices before requesting a session.';
  const visit = root.querySelector('#your-visit > p');
  if (visit) visit.textContent = 'Appointments are requested online. Casa Hijama confirms each request with you before it becomes an appointment.';
  const claimSlots = root.querySelectorAll('[data-claim-slot]');
  claimSlots.forEach(element => {
    const text = facts.claims?.[element.dataset.claimSlot];
    element.textContent = typeof text === 'string' && text.trim() ? text : (element.dataset.claimFallback || 'Ask our team about the approach and what to expect at your visit.');
  });
}

export async function hydrateServiceFacts({ refresh = false } = {}) {
  try {
    const facts = await loadServiceFacts({ refresh });
    applyServiceFacts(facts);
    if (facts.preview && !document.querySelector('.service-facts-preview-banner')) {
      const banner = document.createElement('div');
      banner.className = 'service-facts-preview-banner';
      banner.setAttribute('role', 'status');
      banner.textContent = `PRIVATE TREATMENT PREVIEW · Proposal #${serviceFactsPreviewId} · Not published · No live booking or reservation`;
      document.querySelector('.site-header')?.insertAdjacentElement('afterend', banner);
    }
  }
  catch {
    current = null;
    document.documentElement.removeAttribute('data-service-facts-revision');
    document.querySelectorAll('[data-service-facts-status]').forEach(element => { element.innerHTML = `<p>Current treatment details are unavailable. ${contact}</p>`; });
    document.querySelectorAll('.treatment-grid [data-service-key]').forEach(card => { card.hidden = true; });
    const cards = document.querySelector('.treatment-grid');
    if (cards && !document.querySelector('.treatments-empty')) cards.insertAdjacentHTML('afterend', `<p class="treatments-empty">Current treatments cannot be verified right now. ${contact}</p>`);
    const empty = document.querySelector('.treatments-empty');
    if (empty) empty.hidden = false;
    document.querySelectorAll('.treatment-detail[data-service-key]').forEach(section => {
      section.querySelector('[data-service-name]')?.replaceChildren(document.createTextNode('Current details unavailable'));
      section.querySelector('[data-service-details]')?.replaceChildren(document.createTextNode('Contact Casa Hijama for current session details.'));
    });
    const treatments = document.querySelector('#questions details:nth-of-type(1) p');
    if (treatments) treatments.textContent = 'Current treatments cannot be verified. Please contact Casa Hijama.';
    const therapist = document.querySelector('#questions details:nth-of-type(4) p');
    if (therapist) therapist.textContent = 'Please ask Casa Hijama about current therapist availability.';
    const prices = document.querySelector('#questions details:nth-of-type(5) p');
    if (prices) prices.textContent = 'Please contact Casa Hijama for current prices.';
    document.querySelectorAll('[data-claim-slot]').forEach(element => { element.textContent = element.dataset.claimFallback || 'Ask Casa Hijama for current details.'; });
    window.dispatchEvent(new Event('casa:service-facts-unavailable'));
  }
}

if (typeof window !== 'undefined') {
  const refreshVisibleFacts = () => {
    if (document.visibilityState !== 'visible' || !document.querySelector('.price-grid,.treatment-detail,.info-stories')) return;
    void hydrateServiceFacts({ refresh: true });
  };
  window.addEventListener('focus', refreshVisibleFacts);
  document.addEventListener('visibilitychange', refreshVisibleFacts);
  const millisecondsToNextSastDay = () => {
    const now = Date.now();
    const next = (Math.floor((now + 2 * 60 * 60 * 1000) / 86400000) + 1) * 86400000 - 2 * 60 * 60 * 1000;
    return Math.max(1000, next - now + 1000);
  };
  const schedule = () => setTimeout(() => { refreshVisibleFacts(); schedule(); }, millisecondsToNextSastDay());
  schedule();
}
