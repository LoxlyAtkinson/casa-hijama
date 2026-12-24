import './order-payment.css';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const referencePattern = /^CHO-\d{6,20}$/;
const money = cents => `R${(Number(cents) / 100).toFixed(2)}`;
const storeKey = reference => `casa-test-checkout:${reference}`;

export function orderPaymentPage(header, footer) {
  return `${header('products')}<main class="payment-page"><section class="payment-panel wrap" aria-labelledby="payment-title"><span class="eyebrow">CASA HIJAMA / ORDER</span><h1 id="payment-title">Your order,<br><em>at a glance.</em></h1><p class="payment-intro">Review your order status here. Casa Hijama confirms each order before payment becomes available.</p><div id="payment-status" class="payment-status" role="status" aria-live="polite"><p>Checking your private order link…</p></div><div class="payment-actions"><button type="button" class="button button-primary" id="payment-start" hidden>Continue to test checkout <span aria-hidden="true">↗</span></button><button type="button" class="payment-refresh" id="payment-refresh">Refresh status</button><button type="button" class="payment-refresh" id="payment-contact">Ask Casa Hijama</button></div><p class="payment-disclosure">Test checkout only. A return from checkout does not confirm payment. The status changes only after Casa Hijama receives a verified provider notice.</p><a class="underline-link" href="/products">Return to the collection <span aria-hidden="true">↗</span></a></section></main>${footer()}`;
}

export function initOrderPayment() {
  const status = document.querySelector('#payment-status');
  if (!status) return;
  const start = document.querySelector('#payment-start');
  const refresh = document.querySelector('#payment-refresh');
  document.querySelector('#payment-contact')?.addEventListener('click', () => document.querySelector('.enquiry-fab')?.click());
  const params = new URLSearchParams(location.search);
  const reference = params.get('reference') || '';
  const access = params.get('access');
  const returned = params.get('result');
  if (access && referencePattern.test(reference)) {
    try { sessionStorage.setItem(storeKey(reference), access); } catch { /* The link still works for this visit. */ }
  }
  // Strip the bearer token and provider result before any other page request or navigation.
  if (access || returned) history.replaceState(null, '', `/order-payment${referencePattern.test(reference) ? `?reference=${encodeURIComponent(reference)}` : ''}`);
  let token = access;
  if (!token && referencePattern.test(reference)) {
    try { token = sessionStorage.getItem(storeKey(reference)); } catch { /* Private storage may be disabled. */ }
  }
  if (!referencePattern.test(reference) || !token) {
    status.innerHTML = '<h2>Private link needed.</h2><p>Open the private link from your saved order request, or ask Casa Hijama for help with your reference.</p>';
    refresh.hidden = true;
    return;
  }
  const endpoint = `/api/orders/${encodeURIComponent(reference)}`;
  let loading = false;
  async function load() {
    if (loading) return;
    loading = true;
    refresh.disabled = true;
    try {
      const response = await fetch(`${endpoint}/test-payment`, { headers: { 'X-Order-Access': token }, cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.data) throw new Error(payload?.error?.message || 'We could not check this order right now.');
      const data = payload.data;
      const state = data.attempt?.state || '';
      const paid = data.orderStatus === 'PAID';
      const pending = data.orderStatus === 'AWAITING_PAYMENT' && ['READY', 'CREATING', 'EXPIRY_REVIEW'].includes(state);
      const failed = pending && data.attempt?.issue === 'PAYMENT_FAILED';
      const title = paid ? 'Test payment verified.' : failed ? 'Test payment did not go through.' : pending ? 'Payment awaiting verification.' : data.orderStatus === 'PAYMENT_REVIEW' ? 'Staff review needed.' : data.orderStatus === 'PAYMENT_EXPIRED' ? 'This checkout expired.' : data.orderStatus === 'AWAITING_PAYMENT' ? 'Ready for the next step.' : 'Casa Hijama is reviewing your order.';
      status.innerHTML = `<span class="payment-state">${escapeHtml(data.orderStatus.replaceAll('_', ' '))}</span><h2>${title}</h2><p class="payment-reference">Reference <strong>${escapeHtml(data.reference)}</strong></p>${data.totalCents != null ? `<p class="payment-total"><span>${data.totalFrozen ? 'Frozen test checkout total' : 'Current priced collection total'}</span><strong>${money(data.totalCents)}</strong></p>` : ''}<p>${escapeHtml(data.nextStep)}</p>${returned && !paid ? '<p class="payment-return-note">The checkout page has returned. Payment is still awaiting a verified provider notice.</p>' : ''}`;
      start.hidden = !(data.canStart || data.canResume);
      start.firstChild.textContent = data.canResume ? 'Return to test checkout ' : 'Continue to test checkout ';
      start.disabled = false;
    } catch (error) {
      start.hidden = true;
      status.innerHTML = `<h2>We could not check this order.</h2><p>${escapeHtml(error.message)}</p><p>Try refreshing or contact Casa Hijama with reference <strong>${escapeHtml(reference)}</strong>.</p>`;
    } finally { loading = false; refresh.disabled = false; }
  }
  refresh.addEventListener('click', load);
  start.addEventListener('click', async () => {
    if (loading) return;
    loading = true;
    start.disabled = true;
    status.innerHTML = '<h2>Preparing test checkout…</h2><p>Please wait while we confirm your order total.</p>';
    try {
      const response = await fetch(`${endpoint}/test-checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessToken: token }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.data) throw new Error(payload?.error?.message || 'The test checkout is unavailable.');
      if (payload.data.state === 'READY' && /^https?:\/\//.test(payload.data.redirectUrl || '')) { location.assign(payload.data.redirectUrl); return; }
      status.innerHTML = '<h2>Checkout is being prepared.</h2><p>Refresh this page shortly. If it has expired, contact Casa Hijama with your reference.</p>';
    } catch (error) {
      status.innerHTML = `<h2>Checkout could not open.</h2><p>${escapeHtml(error.message)}</p><p>Contact Casa Hijama with reference <strong>${escapeHtml(reference)}</strong> if this continues.</p>`;
    } finally { loading = false; start.disabled = false; }
  });
  load();
}
