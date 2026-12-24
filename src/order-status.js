import './order-status.css';
import { quoteChangeLines } from './quote-change-summary.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const referencePattern = /^CHO-\d{6,20}$/;
const secretPattern = /^[A-Za-z0-9_-]{32,256}$/;
const money = cents => cents != null && Number.isSafeInteger(Number(cents)) ? `R${(Number(cents) / 100).toFixed(2)}` : 'To confirm';
const storeKey = reference => `casa-private-order:${reference}`;

export function orderStatusPage(header, footer) {
  return `${header('products')}<main class="order-status-page"><section class="order-status-shell wrap" aria-labelledby="order-status-title"><div class="order-status-intro"><span class="eyebrow">CASA HIJAMA / YOUR ORDER</span><h1 id="order-status-title">A clearer<br><em>next step.</em></h1><p>Keep this private link for your own use. Your request, a final quote, payment and fulfilment are separate steps.</p></div><div class="order-status-card"><div class="order-status-live" role="status" aria-live="polite"><h2>Checking your private order link…</h2><p>Please wait while we retrieve the current status.</p></div><div class="order-status-actions"><button type="button" class="button button-primary" data-private-refresh>Refresh status <span aria-hidden="true">↻</span></button><button type="button" class="order-status-contact" data-private-contact>Ask Casa Hijama</button></div></div><a href="/products" class="underline-link">Return to the collection <span aria-hidden="true">↗</span></a></section></main>${footer()}`;
}

export function initOrderStatus(fragment = '') {
  const live = document.querySelector('.order-status-live');
  if (!live) return;
  let robots = document.querySelector('meta[name="robots"]');
  if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.append(robots); }
  robots.content = 'noindex, nofollow, noarchive';
  const params = new URLSearchParams(location.search);
  const reference = params.get('reference') || '';
  const fragmentParams = new URLSearchParams(fragment.replace(/^#/, ''));
  const readStored = () => { try { return JSON.parse(sessionStorage.getItem(storeKey(reference)) || '{}'); } catch { return {}; } };
  const saved = referencePattern.test(reference) ? readStored() : {};
  const validSecret = value => typeof value === 'string' && secretPattern.test(value) ? value : '';
  const hasStatusFragment = fragmentParams.has('status');
  const hasDecisionFragment = fragmentParams.has('decision');
  let statusSecret = hasStatusFragment ? validSecret(fragmentParams.get('status')) : validSecret(saved.statusSecret);
  let decisionSecret = hasDecisionFragment ? validSecret(fragmentParams.get('decision'))
    : hasStatusFragment ? '' : validSecret(saved.decisionSecret);
  if (referencePattern.test(reference) && (statusSecret || decisionSecret)) {
    try { sessionStorage.setItem(storeKey(reference), JSON.stringify({ statusSecret, decisionSecret })); } catch { /* This visit can still use the link. */ }
  }
  const refresh = document.querySelector('[data-private-refresh]');
  document.querySelector('[data-private-contact]')?.addEventListener('click', () => document.querySelector('.enquiry-fab')?.click());
  let busy = false;
  let latest = null;
  let csrfToken = '';
  let linkGeneration = 0;
  let pendingLinkRefresh = false;
  const endpoint = `/api/orders/${encodeURIComponent(reference)}`;
  const show = markup => { live.innerHTML = markup; };
  const readError = async response => {
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.data) {
      const error = new Error(payload?.error?.message || 'We could not check this order right now.');
      error.status = response.status;
      throw error;
    }
    return payload.data;
  };
  const render = data => {
    latest = data;
    const quote = data.quote || null;
    const legacyCompletion = data.orderStatus === 'FULFILLED' && (!data.fulfilment || data.fulfilment.source === 'LEGACY_REVIEW');
    const stage = legacyCompletion ? 'Fulfilled · handover details under review' : String(data.orderStatus || data.status || 'REQUESTED').replaceAll('_', ' ');
    const quoteState = String(quote?.status || '').toUpperCase();
    const lines = Array.isArray(quote?.items) ? quote.items : [];
    const localTest = data.localTestOnly === true && ['localhost', '127.0.0.1'].includes(location.hostname);
    const fulfillmentMethod = String(quote?.fulfillmentMethod || '').toLowerCase();
    const deliveryArea = String(quote?.deliveryArea || '').trim();
    const deliveryAddress = String(quote?.deliveryAddress || '').trim();
    const fulfillmentReady = fulfillmentMethod === 'collection' || (fulfillmentMethod === 'delivery' && deliveryArea && deliveryAddress);
    const canDecide = Boolean(localTest && decisionSecret && csrfToken && quoteState === 'OFFERED' && data.canDecide === true && fulfillmentReady);
    const lineMarkup = lines.map(item => `<div class="order-status-line"><div><strong>${escapeHtml(item.productName || item.name || 'Product')}</strong><small>${Number(item.quantity) || 1} × ${money(item.unitPriceCents)}</small></div><strong>${money(item.lineTotalCents)}</strong></div>`).join('');
    const quoteTiming = quoteState === 'ACCEPTED' ? 'You accepted this quote. Casa Hijama will confirm the next step.'
      : quoteState === 'DECLINED' ? 'You declined this quote.'
        : quoteState === 'WITHDRAWN' ? 'Casa Hijama withdrew this offer.'
          : quoteState === 'EXPIRED' ? 'This offer has expired.'
            : quote?.expiresAt ? `Offer valid until ${new Date(quote.expiresAt).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' })}.`
              : 'Casa Hijama will confirm the offer period with you.';
    const quoteTitle = quoteState === 'ACCEPTED' ? 'Your accepted quote.'
      : quoteState === 'DECLINED' ? 'Your declined quote.'
        : quoteState === 'WITHDRAWN' ? 'This offer was withdrawn.'
          : quoteState === 'EXPIRED' ? 'This offer has expired.' : 'The amount to review.';
    const fulfillmentMarkup = quote ? `<div class="order-status-fulfillment"><span>FULFILMENT FOR THIS QUOTE</span><dl><div><dt>Method</dt><dd>${escapeHtml(fulfillmentMethod === 'delivery' ? 'Delivery' : fulfillmentMethod === 'collection' ? 'Collection' : 'To be confirmed')}</dd></div>${fulfillmentMethod === 'delivery' ? `<div><dt>Area</dt><dd>${escapeHtml(deliveryArea || 'To be confirmed')}</dd></div><div><dt>Address</dt><dd>${escapeHtml(deliveryAddress || 'To be confirmed')}</dd></div>` : ''}</dl></div>` : '';
    const quoteNoteMarkup = quote?.quoteNote ? `<p class="order-status-note"><strong>Offer note:</strong> ${escapeHtml(quote.quoteNote)}</p>` : '';
    const revision = quote?.changesFromPrevious;
    const revisionLines = quoteChangeLines(revision, money);
    const revisionMarkup = revision ? `<section class="order-status-revision" aria-label="Changes from the previous offer"><h4>What changed from version ${Number(revision.previousVersion) || Math.max(1, Number(quote.version) - 1)}?</h4>${revisionLines.length ? `<ul>${revisionLines.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : '<p>Amounts and terms match the prior version. This is a newly issued version; check its current deadline.</p>'}<p>Review this version before deciding. An earlier decision link is no longer current.</p></section>` : '';
    const quoteMarkup = quote ? `<section class="order-status-quote" aria-labelledby="order-quote-title"><div class="order-status-quote-head"><span class="eyebrow">${localTest ? 'LOCAL TEST QUOTE' : 'QUOTE RECORD'} / VERSION ${Number(quote.version) || 1}</span><span class="order-status-chip">${escapeHtml(quoteState || 'REVIEW')}</span></div><h3 id="order-quote-title">${quoteTitle}</h3><p>${escapeHtml(quoteTiming)}</p>${fulfillmentMarkup}<div class="order-status-lines">${lineMarkup || '<p>Item details are being confirmed. Please contact Casa Hijama before deciding.</p>'}</div><dl class="order-status-totals"><div><dt>Items</dt><dd>${money(quote.itemSubtotalCents)}</dd></div><div><dt>Delivery</dt><dd>${money(quote.deliveryCents)}</dd></div><div><dt>Tax${quote.taxDisplay ? `<small>${escapeHtml(quote.taxDisplay)}</small>` : ``}</dt><dd>${money(quote.taxCents)}</dd></div><div class="order-status-grand"><dt>Quoted total</dt><dd>${money(quote.totalCents)}</dd></div></dl>${quote.terms ? `<p class="order-status-terms">${escapeHtml(quote.terms)}</p>` : ''}${quoteNoteMarkup}${revisionMarkup}${canDecide ? `<div class="order-status-decide"><p>This is a local synthetic test. Accepting records a test decision only; it does not confirm stock, payment or dispatch.</p><div><button type="button" class="button button-primary" data-private-decision="accept">Accept test quote <span aria-hidden="true">↗</span></button><button type="button" class="order-status-decline" data-private-decision="decline">Decline test quote</button></div></div>` : `<p class="order-status-next">${escapeHtml(quoteState === 'ACCEPTED' ? 'Quote accepted. Casa Hijama will confirm stock and the next step; no payment is recorded here.' : quoteState === 'DECLINED' ? 'Quote declined. Contact Casa Hijama if you would like a changed offer.' : quoteState === 'EXPIRED' ? 'This quote has expired. Ask Casa Hijama for a current offer.' : quoteState === 'WITHDRAWN' ? 'This offer was withdrawn. The team can explain the change.' : !fulfillmentReady ? 'Fulfilment details are incomplete. Ask Casa Hijama for a corrected offer before deciding.' : 'A decision is unavailable from this link. Refresh or contact Casa Hijama for help.')}</p>`}</section>` : `<section class="order-status-awaiting"><span class="eyebrow">WHAT HAPPENS NEXT</span><h3>Casa Hijama is reviewing your request.</h3><p>The team will confirm product details, stock and a final amount before asking you to decide.</p></section>`;
    const completion = data.fulfilment ? `<div class="order-status-fulfillment"><span>ORDER COMPLETION</span><dl><div><dt>Record</dt><dd>${escapeHtml(data.fulfilment.source === 'LEGACY_REVIEW' ? 'Later staff review of an older order' : data.fulfilment.method === 'delivery' ? 'Delivery completed' : 'Collection completed')}</dd></div><div><dt>${data.fulfilment.source === 'LEGACY_REVIEW' ? 'Reviewed on' : 'Recorded on'}</dt><dd>${escapeHtml(new Date(data.fulfilment.recordedAt).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg' }))} SAST</dd></div>${data.fulfilment.correctedAt ? `<div><dt>Record corrected</dt><dd>${escapeHtml(new Date(data.fulfilment.correctedAt).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg' }))} SAST</dd></div>` : ''}</dl><p>${data.fulfilment.source === 'LEGACY_REVIEW' ? 'The original handover date was not recovered from this older record. ' : ''}For a handover question or correction, contact Casa Hijama using the button below. No email or WhatsApp update is implied by this page.</p></div>` : data.orderStatus === 'FULFILLED' ? '<div class="order-status-fulfillment"><span>OLDER RECORD</span><p>Completion details were not recorded for this older order. Ask Casa Hijama to review the handover. No recipient or date has been assumed.</p></div>' : '';
    const nextSection = !quote && data.orderStatus === 'FULFILLED'
      ? `<section class="order-status-awaiting"><span class="eyebrow">${legacyCompletion ? 'REVIEW THIS OLDER ORDER' : 'ORDER COMPLETE'}</span><h3>${legacyCompletion ? 'Check the handover with Casa Hijama.' : 'Your completion record is ready.'}</h3><p>${legacyCompletion ? 'The original recipient and completion date were not recorded here. Contact the team to verify them.' : 'Keep this private link for your records. Ask Casa Hijama if the handover or delivery does not match your experience.'}</p></section>`
      : quoteMarkup;
    const disclosure = data.orderStatus === 'FULFILLED' && !quote ? '' : '<p class="order-status-disclosure">A quote decision is not a payment confirmation. Do not pay from an old link if Casa Hijama has changed your order.</p>';
    show(`<span class="eyebrow">PRIVATE ORDER STATUS</span><h2>Order ${escapeHtml(data.reference || reference)}</h2><div class="order-status-stage"><span>Current stage</span><strong>${escapeHtml(stage)}</strong></div><p class="order-status-next">${escapeHtml(data.nextStep || 'Casa Hijama will contact you about the next step.')}</p>${completion}${nextSection}${disclosure}`);
  };
  const load = async () => {
    if (busy) { pendingLinkRefresh = true; return; }
    pendingLinkRefresh = false;
    const generation = linkGeneration;
    const currentStatusSecret = statusSecret;
    const currentDecisionSecret = decisionSecret;
    if (!referencePattern.test(reference) || (!currentStatusSecret && !currentDecisionSecret)) {
      show('<h2>Private link needed.</h2><p>Open the saved link from your order request or the latest quote message. If you no longer have it, contact Casa Hijama to verify your details and arrange a new link.</p>');
      refresh.hidden = true;
      return;
    }
    refresh.hidden = false;
    busy = true;
    refresh.disabled = true;
    try {
      const check = async secret => {
        const session = await readError(await fetch(`${endpoint}/private-session`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin', body: JSON.stringify(secret) }));
        csrfToken = typeof session.csrfToken === 'string' ? session.csrfToken : '';
        return readError(await fetch(`${endpoint}/private-status`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin', body: '{}' }));
      };
      let data;
      try { data = await check(currentDecisionSecret ? { decisionSecret: currentDecisionSecret } : { statusSecret: currentStatusSecret }); }
      catch (error) {
        if (generation !== linkGeneration || !currentDecisionSecret || !currentStatusSecret || ![403, 404, 410].includes(error.status)) throw error;
        if ([403, 410].includes(error.status) && decisionSecret === currentDecisionSecret) {
          decisionSecret = '';
          try { sessionStorage.setItem(storeKey(reference), JSON.stringify({ statusSecret, decisionSecret: '' })); } catch { /* The status key still works for this visit. */ }
        }
        data = await check({ statusSecret: currentStatusSecret });
      }
      if (generation === linkGeneration) render(data);
    } catch (error) {
      if (generation === linkGeneration) {
        csrfToken = '';
        show(`<h2>We could not check this order.</h2><p>${escapeHtml(error.message)}</p><p>Try again or contact Casa Hijama with reference <strong>${escapeHtml(reference)}</strong>.</p>`);
      }
    } finally {
      busy = false; refresh.disabled = false;
      if (pendingLinkRefresh) { pendingLinkRefresh = false; queueMicrotask(load); }
    }
  };
  window.addEventListener('hashchange', () => {
    if (!location.pathname.replace(/\/$/, '').endsWith('/order-status') || !location.hash) return;
    const incoming = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    const nextStatus = validSecret(incoming.get('status'));
    const nextDecision = validSecret(incoming.get('decision'));
    if (nextStatus) statusSecret = nextStatus;
    if (nextDecision) decisionSecret = nextDecision;
    else decisionSecret = '';
    if (!nextStatus && !nextDecision) statusSecret = '';
    try {
      if (statusSecret || decisionSecret) sessionStorage.setItem(storeKey(reference), JSON.stringify({ statusSecret, decisionSecret }));
      else sessionStorage.removeItem(storeKey(reference));
    } catch { /* The current link can still be checked during this visit. */ }
    linkGeneration += 1;
    csrfToken = '';
    latest = null;
    show('<h2>Checking your private order link…</h2><p>Please wait while we retrieve the current status.</p>');
    if (busy) pendingLinkRefresh = true;
    else void load();
  });
  refresh.addEventListener('click', load);
  live.addEventListener('click', async event => {
    const action = event.target.closest('[data-private-decision]');
    if (!action || busy || !latest || !decisionSecret || !csrfToken) return;
    const decision = action.dataset.privateDecision;
    if (!['accept', 'decline'].includes(decision)) return;
    const generation = linkGeneration;
    busy = true;
    refresh.disabled = true;
    live.querySelectorAll('[data-private-decision]').forEach(button => { button.disabled = true; });
    const key = `casa-quote-decision:${reference}:${latest.quote?.version}:${decision}`;
    let operationId;
    try { operationId = sessionStorage.getItem(key) || crypto.randomUUID(); sessionStorage.setItem(key, operationId); }
    catch { operationId = crypto.randomUUID(); }
    show('<h2>Checking your decision…</h2><p>Keep this page open while we confirm the current offer.</p>');
    try {
      const response = await fetch(`${endpoint}/quote-decision`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken }, credentials: 'same-origin', body: JSON.stringify({ decision: decision.toUpperCase(), operationId }) });
      const data = await readError(response);
      csrfToken = '';
      if (generation === linkGeneration) {
        render({ ...latest, ...data, localTestOnly: latest.localTestOnly });
        live.insertAdjacentHTML('afterbegin', `<p class="order-status-feedback" role="status">${decision === 'accept' ? 'Your acceptance was saved. Payment is not recorded.' : 'Your decision was saved.'}</p>`);
      }
    } catch (error) {
      if (generation === linkGeneration) {
        csrfToken = '';
        show(`<h2>Decision not verified.</h2><p>${escapeHtml(error.message)}</p><p>We cannot confirm whether your decision was saved. Refresh the status before trying again; contact Casa Hijama if the result remains unclear.</p>`);
      }
    } finally {
      busy = false; refresh.disabled = false;
      if (pendingLinkRefresh) { pendingLinkRefresh = false; queueMicrotask(load); }
    }
  });
  load();
}
