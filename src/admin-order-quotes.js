import './admin-order-quotes.css';
import { quoteChangeLines } from './quote-change-summary.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const money = cents => cents != null && Number.isSafeInteger(Number(cents)) ? `R${(Number(cents) / 100).toFixed(2)}` : 'Unconfigured';
const inputMoney = cents => cents == null ? '' : (Number(cents) / 100).toFixed(2);
const toCents = (value, label, optional = false) => {
  const text = String(value ?? '').trim();
  if (optional && !text) return null;
  if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(text)) throw new Error(`${label} needs a valid rand amount with at most two decimal places.`);
  const [rand, cents = ''] = text.split('.');
  const amount = Number(rand) * 100 + Number(cents.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount)) throw new Error(`${label} is too large.`);
  return amount;
};
const boolOption = (value, label, current) => `<option value="${value}"${String(current ?? '') === value ? ' selected' : ''}>${label}</option>`;
const selectBool = current => `${boolOption('', 'Choose', current)}${boolOption('true', 'Yes', current)}${boolOption('false', 'No', current)}`;
const dateTime = value => value ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' }) : '—';
const safeLocalDecisionPath = (value, reference) => {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return '';
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin && url.pathname === '/order-status' && url.searchParams.get('reference') === reference && /^#decision=[a-f0-9]{64}$/.test(url.hash) ? `${url.pathname}${url.search}${url.hash}` : '';
  } catch { return ''; }
};
const safeStatusRecoveryPath = (value, reference) => {
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin && url.pathname === '/order-status' && url.searchParams.get('reference') === reference && /^#status=[a-f0-9]{64}$/.test(url.hash) ? `${url.pathname}${url.search}${url.hash}` : '';
  } catch { return ''; }
};

export async function mountOrderQuotes(root, api, shell, superPortal, preferredOrderId = null) {
  const state = { orders: [], offset: 0, nextOffset: null, pageCount: 0, policy: null, detail: null, selectedId: preferredOrderId, busy: false, feedback: '', oneTimeDecisionPath: '', oneTimeAccess: null, operationIds: new Map() };
  shell(`<section class="admin-page-heading"><div><span class="admin-kicker">PRODUCT ORDERS / QUOTES</span><h1>A clear amount,<br><em>before a decision.</em></h1><p>Prepare an exact final quote, then let the customer accept or decline its current version. Acceptance does not mean paid or dispatched.</p></div></section><div class="admin-quote-workspace"><div class="admin-loading" role="status"><p>Checking requests and quote policy…</p></div></div>`);
  const workspace = root.querySelector('.admin-quote-workspace');
  const alert = message => { state.feedback = message; const target = workspace.querySelector('.admin-quote-feedback'); if (target) { target.textContent = message; target.hidden = !message; } };
  const revisionSummary = (summary, title, note) => {
    if (!summary) return '';
    const lines = quoteChangeLines(summary, money);
    return `<section class="admin-quote-revision" aria-label="${escapeHtml(title)}"><h4>${escapeHtml(title)}</h4><p>${escapeHtml(note)}</p>${lines.length ? `<ul>${lines.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : '<p>Amounts and terms match the previous version. The new version and deadline still require review.</p>'}</section>`;
  };
  const policyForm = () => {
    const policy = state.policy || {};
    const values = policy.values || {};
    const missing = Array.isArray(policy.missing) ? policy.missing : [];
    const ready = policy.configured === true;
    const summary = `<div class="admin-quote-policy-state ${ready ? 'is-ready' : ''}"><strong>${ready ? `Policy revision ${Number(policy.revision) || 1} configured` : 'Final quote policy is unconfigured'}</strong><p>${ready ? 'Staff may prepare offers only when each order and draft also passes its own checks.' : 'Staff can save a provisional draft. A final offer remains locked until the owner sets real delivery, tax, contact, validity and cancellation terms.'}</p>${missing.length ? `<small>Still needed: ${missing.map(escapeHtml).join(', ')}</small>` : ''}</div>`;
    if (!superPortal) return summary;
    return `${summary}<details class="admin-quote-policy-editor"><summary>Edit owner quote policy</summary><form data-quote-form="policy" class="admin-quote-form"><div class="admin-quote-fields"><label>Collection offered<select name="collectionEnabled">${selectBool(values.collectionEnabled)}</select></label><label>Delivery offered<select name="deliveryEnabled">${selectBool(values.deliveryEnabled)}</select></label><label>Delivery areas (one per line)<textarea name="deliveryAreas" rows="3" placeholder="Owner-approved areas">${escapeHtml(Array.isArray(values.deliveryAreas) ? values.deliveryAreas.join('\n') : '')}</textarea></label><label>Delivery fee (ZAR)<input name="deliveryFee" inputmode="decimal" value="${escapeHtml(inputMoney(values.deliveryFeeCents))}" placeholder="Leave blank until decided"></label><label>Tax treatment<select name="taxMode"><option value="">Choose</option>${['included', 'excluded', 'exempt'].map(option => `<option value="${option}"${values.taxMode === option ? ' selected' : ''}>${option[0].toUpperCase() + option.slice(1)}</option>`).join('')}</select></label><label>Tax rate (basis points)<input name="taxRateBasisPoints" type="number" min="0" max="10000" step="1" value="${values.taxRateBasisPoints ?? ''}" placeholder="Owner to confirm"></label><label>Tax display text<input name="taxDisplay" maxlength="180" value="${escapeHtml(values.taxDisplay || '')}" placeholder="How tax appears to customers"></label><label>Quote validity (hours)<input name="validityHours" type="number" min="1" max="720" step="1" value="${values.validityHours ?? ''}" placeholder="Owner to confirm"></label><label>Allow zero-price lines?<select name="allowZeroPrice">${selectBool(values.allowZeroPrice)}</select></label><label>Stock tracking policy<select name="stockTracking">${selectBool(values.stockTracking)}</select></label><label>Approved contact route<select name="contactRoute"><option value="">Choose</option><option value="email"${values.contactRoute === 'email' ? ' selected' : ''}>Email</option><option value="manual"${values.contactRoute === 'manual' ? ' selected' : ''}>Manual verified handoff</option></select></label><label class="admin-quote-wide">Cancellation and refund terms<textarea name="cancellationTerms" rows="4" maxlength="2000" placeholder="Owner-approved customer terms">${escapeHtml(values.cancellationTerms || '')}</textarea></label></div><p>Saving a policy revision does not rewrite an offer already sent. Review affected offers and issue a new version when needed.</p><button type="submit" class="admin-primary">Save policy revision ↗</button></form></details>`;
  };
  const preview = detail => {
    const quote = detail?.currentQuote;
    if (!quote) return '<div class="admin-quote-empty"><h3>No final quote offered yet.</h3><p>Save a draft, check the policy and order blockers, then issue an immutable version when ready.</p></div>';
    const snap = quote.snapshot || {};
    const rows = Array.isArray(snap.items) ? snap.items : [];
    const fulfillment = `<div class="admin-quote-fulfillment"><strong>${escapeHtml(snap.fulfillmentMethod === 'delivery' ? 'Delivery' : snap.fulfillmentMethod === 'collection' ? 'Collection' : 'Fulfilment to confirm')}</strong>${snap.fulfillmentMethod === 'delivery' ? `<span>${escapeHtml(snap.deliveryArea || 'Area to confirm')} · ${escapeHtml(snap.deliveryAddress || 'Address to confirm')}</span>` : ''}</div>`;
    const changes = revisionSummary(quote.changesFromPrevious, `Changes from version ${Number(quote.changesFromPrevious?.previousVersion) || Math.max(1, Number(quote.version) - 1)}`, 'This issued version is immutable. Review its exact changes before sharing the current private link.');
    return `<section class="admin-quote-offer"><div class="admin-quote-offer-head"><div><span class="admin-kicker">OFFER VERSION ${Number(quote.version) || 1}</span><h3>${escapeHtml(quote.status || 'Review')}</h3></div><strong>${money(snap.totalCents)}</strong></div><p>Created ${escapeHtml(dateTime(quote.createdAt))}${quote.expiresAt ? ` · Expires ${escapeHtml(dateTime(quote.expiresAt))}` : ''}. Quote acceptance is separate from stock confirmation and payment.</p>${fulfillment}<div class="admin-quote-line-list">${rows.map(row => `<div><span>${escapeHtml(row.productName)} × ${Number(row.quantity) || 1}</span><strong>${money(row.lineTotalCents)}</strong></div>`).join('')}</div><dl><div><dt>Items</dt><dd>${money(snap.itemSubtotalCents)}</dd></div><div><dt>Delivery</dt><dd>${money(snap.deliveryCents)}</dd></div><div><dt>Tax</dt><dd>${money(snap.taxCents)}</dd></div><div class="admin-quote-total"><dt>Final total</dt><dd>${money(snap.totalCents)}</dd></div></dl>${changes}${snap.terms ? `<p class="admin-quote-terms">${escapeHtml(snap.terms)}</p>` : ''}${snap.quoteNote ? `<p class="admin-quote-terms"><strong>Offer note:</strong> ${escapeHtml(snap.quoteNote)}</p>` : ''}${['OFFERED','ACCEPTED'].includes(quote.status) ? `<form data-quote-form="withdraw" class="admin-quote-withdraw"><label>Reason for withdrawing this offer<input name="reason" required maxlength="300" placeholder="What changed for the customer?"></label><button type="submit" class="admin-outline">Withdraw current offer</button></form>` : ''}</section>`;
  };
  const draftForm = detail => {
    const order = detail?.order;
    if (!order) return '';
    const draft = detail.draft || {};
    const draftItems = new Map((Array.isArray(draft.items) ? draft.items : []).map(item => [Number(item.orderItemId), item]));
    const items = Array.isArray(order.items) ? order.items : [];
    const blocked = Array.isArray(detail.eligibility?.blockers) ? detail.eligibility.blockers : [];
    const issueReady = detail.eligibility?.canIssue === true && state.policy?.configured === true;
    const proposed = detail.draftPreview;
    const proposedMarkup = proposed ? `<section class="admin-quote-proposed"><h4>Provisional next offer</h4><p>Calculated by the server from the saved draft and current policy. The final offer is created only after Issue checks pass.</p><dl><div><dt>Items</dt><dd>${money(proposed.itemSubtotalCents)}</dd></div><div><dt>Delivery</dt><dd>${money(proposed.deliveryCents)}</dd></div><div><dt>Tax</dt><dd>${money(proposed.taxCents)}</dd></div><div><dt>Proposed total</dt><dd>${money(proposed.totalCents)}</dd></div></dl><p>${escapeHtml(proposed.fulfillmentMethod === 'delivery' ? `Delivery to ${proposed.deliveryArea || 'area to confirm'} · ${proposed.deliveryAddress || 'address to confirm'}` : 'Collection')}${proposed.quoteNote ? ` · Offer note: ${escapeHtml(proposed.quoteNote)}` : ''}</p>${revisionSummary(detail.draftChangesFromPrevious, `Proposed changes from version ${Number(detail.draftChangesFromPrevious?.previousVersion) || Number(detail.currentQuote?.version) || 1}`, 'Compare the saved draft with the last issued offer. The new deadline is set only when an offer is issued.')}</section>` : '<p class="admin-quote-locked">Save a complete provisional draft to see the server-calculated amount before issue.</p>';
    const delivery = detail.delivery;
    const deliveryGuidance = {
      MANUAL_ACTION_REQUIRED: 'The quote exists, but no customer delivery is confirmed. Verify the current version and contact route before sharing its private link.',
      EMAIL_QUEUED: 'An email task is queued. No gateway acceptance or customer receipt is confirmed.',
      EMAIL_CLAIMED: 'The email attempt is in progress. Wait for its recorded result before taking another action.',
      ACCEPTED_BY_GATEWAY: 'The email gateway accepted this attempt. Customer receipt is still unverified; do not describe it as delivered.',
      VERIFIED_RECEIPT: 'A Super Admin recorded receipt evidence for this exact gateway message. Payment and fulfilment remain separate.',
      FAILED: 'The email attempt failed. Review the error and verify an approved handoff route before another offer or link.',
      UNKNOWN: 'The email outcome is unknown. Operator review is required; do not retry or reissue automatically.',
      SKIPPED: 'No email was sent. Confirm an approved manual route and record the handoff separately.',
      MATERIAL_EXPIRED: 'The stored one-time delivery material expired. Verify identity before issuing a fresh link.',
      MANUAL_HANDOFF_RECORDED: 'A staff member attested a manual handoff. This is not a verified customer receipt.',
      EXPIRY_NOTICE_REQUIRED: 'This offer expired. Tell the customer that the old decision link is no longer valid before sharing a revised version.',
      CORRECTION_REQUIRED: 'This offer was withdrawn. Tell the customer about the correction and do not reuse the old decision link.',
      BUYER_ACTION_OBSERVED: 'The buyer used the current private link. The decision is recorded; payment and fulfilment remain separate.',
      RESTORED_REVIEW: 'This restored task needs a fresh review. An old link or message is not proof of delivery.',
    };
    const handoffForm = delivery?.status === 'MANUAL_ACTION_REQUIRED' ? `<form data-quote-form="handoff" class="admin-quote-form admin-quote-task-form"><label>How was the private link handed over?<select name="method" required><option value="">Choose</option><option value="CALLBACK">Original-channel callback</option><option value="EMAIL_REPLY">Original email reply</option><option value="IN_PERSON">In person</option><option value="WHATSAPP">Verified WhatsApp contact</option></select></label><label class="admin-quote-phone-proof" hidden>Exact original phone or email used for handoff<input name="destinationValue" autocomplete="off" placeholder="Enter the original phone or email"></label><label>Staff record of the handoff<textarea name="note" rows="2" required maxlength="450" placeholder="Record who was contacted, how, and when; do not paste a private link or token"></textarea></label><label class="admin-quote-proof"><input type="checkbox" name="recipientConfirmed" required> I confirmed the recipient through the approved contact route. This does not prove they received or read the message.</label><button type="submit" class="admin-outline">Record manual handoff</button></form>` : '';
    const receiptForm = superPortal && delivery?.status === 'ACCEPTED_BY_GATEWAY' && delivery.gatewayMessageId ? `<form data-quote-form="receipt" class="admin-quote-form admin-quote-task-form"><p>Only record a verified receipt for this exact gateway message. Gateway acceptance alone is insufficient.</p><label>Gateway message ID<input name="gatewayMessageId" required readonly value="${escapeHtml(delivery.gatewayMessageId)}"></label><label>Receipt evidence<textarea name="receiptEvidence" rows="2" required maxlength="300" placeholder="Record provider delivery receipt or customer confirmation; no link or token"></textarea></label><button type="submit" class="admin-outline">Record verified receipt</button></form>` : '';
    const deliveryMeta = delivery ? `<div class="admin-quote-delivery-meta">${delivery.attempts != null ? `<span>Attempts: ${Number(delivery.attempts) || 0}</span>` : ''}${delivery.lastErrorCode ? `<span>Last error: ${escapeHtml(delivery.lastErrorCode)}</span>` : ''}${delivery.operatorDeadlineAt ? `<span>Operator review by ${escapeHtml(dateTime(delivery.operatorDeadlineAt))}</span>` : ''}${delivery.manualHandoffMethod ? `<span>Staff handoff: ${escapeHtml(delivery.manualHandoffMethod)} by ${escapeHtml(delivery.manualHandoffActorEmail || 'staff')}</span>` : ''}${delivery.receiptVerifiedAt ? `<span>Receipt verified ${escapeHtml(dateTime(delivery.receiptVerifiedAt))}</span>` : ''}</div>` : '';
    const deliveryMarkup = delivery ? `<section class="admin-quote-delivery"><span class="admin-kicker">VERSION ${Number(delivery.version) || 1} DELIVERY TASK</span><h3>Customer handoff: ${escapeHtml(String(delivery.status || 'Review').replaceAll('_', ' '))}</h3><p>${deliveryGuidance[delivery.status] || 'Review the recorded handoff state before contacting the customer.'}</p>${deliveryMeta}<small>Recorded ${escapeHtml(dateTime(delivery.createdAt))}${delivery.resolvedAt ? ` · Resolved ${escapeHtml(dateTime(delivery.resolvedAt))}` : ''}</small>${handoffForm}${receiptForm}</section>` : '';
    const correctionTasks = Array.isArray(detail.correctionTasks) ? detail.correctionTasks : [];
    const targetReviews = Array.isArray(detail.targetReviews) ? detail.targetReviews : [];
    const reviewHistory = targetReviews.length ? `<div class="admin-quote-target-reviews"><h4>Recipient target reviews</h4><ol>${targetReviews.map(review => `<li><strong>Correction #${Number(review.correctionTaskId)}: ${escapeHtml(String(review.priorTargetKind || 'Unknown').replaceAll('_', ' '))} → ${escapeHtml(String(review.targetKind || 'Review').replaceAll('_', ' '))}</strong><span>Original ${escapeHtml(String(review.verificationChannel || 'channel').replaceAll('_', ' '))} verified by ${escapeHtml(String(review.verificationMethod || 'method').replaceAll('_', ' '))}. ${escapeHtml(review.actorEmail || 'Actor unavailable')} · ${escapeHtml(dateTime(review.createdAt))}</span><span>${escapeHtml(review.reason || 'No reason recorded')}${review.approvalReason ? ` · Super Admin approval: ${escapeHtml(review.approvalReason)}` : ''}</span></li>`).join('')}</ol></div>` : '';
    const correctionMarkup = correctionTasks.length ? `<section class="admin-quote-corrections"><span class="admin-kicker">CUSTOMER CORRECTION TASKS</span><h3>Follow up on changed offers.</h3><p>These are staff tasks. A recorded task does not mean the customer was notified.</p><ol>${correctionTasks.map(task => `<li><strong>Version ${Number(task.version) || 1}: ${escapeHtml(task.eventKind || 'Changed offer')} · ${escapeHtml(String(task.status || 'Review').replaceAll('_', ' '))}</strong><span>Prior handoff: ${escapeHtml(String(task.priorDeliveryState || 'Unknown').replaceAll('_', ' '))}</span><span>${escapeHtml(task.reason || 'No reason recorded')} · ${escapeHtml(task.actorEmail || 'Actor unavailable')} · ${escapeHtml(dateTime(task.createdAt))}</span></li>`).join('')}</ol>${reviewHistory}</section>` : '';
    const actions = Array.isArray(detail.actions) ? detail.actions : [];
    const deliveries = Array.isArray(detail.deliveryHistory) ? detail.deliveryHistory : [];
    const historyMarkup = Array.isArray(detail.history) && detail.history.length ? `<ol>${detail.history.map(item => {
      const quoteActions = actions.filter(action => Number(action.quoteId) === Number(item.id));
      const task = deliveries.find(entry => Number(entry.version) === Number(item.version));
      return `<li><strong>Version ${Number(item.version) || 1}: ${escapeHtml(item.status || 'Review')}</strong><span>${escapeHtml(dateTime(item.createdAt))}${item.decidedAt ? ` · Decision ${escapeHtml(dateTime(item.decidedAt))}` : ''}${item.issuedBy ? ` · Issued by ${escapeHtml(item.issuedBy)}` : ''}</span>${item.issueReason ? `<span>Issue reason: ${escapeHtml(item.issueReason)}</span>` : ''}${task ? `<span>Customer handoff: ${escapeHtml(String(task.status || 'Review').replaceAll('_', ' '))}</span>` : ''}${quoteActions.map(action => `<span>${escapeHtml(action.action || 'Action')} · ${escapeHtml(dateTime(action.createdAt))}${action.actorEmail ? ` · ${escapeHtml(action.actorEmail)}` : ''}${action.reason ? ` · ${escapeHtml(action.reason)}` : ''}</span>`).join('')}<small>Hash ${escapeHtml(String(item.contentHash || '').slice(0, 16))}</small>${revisionSummary(item.changesFromPrevious, `Changes from version ${Number(item.changesFromPrevious?.previousVersion) || Math.max(1, Number(item.version) - 1)}`, `Immutable version comparison for staff review.`)}</li>`;
    }).join('')}</ol>` : '<p>No prior versions. Changes to an issued offer will create a new version.</p>';
    state.auditMarkup = { deliveryMarkup, correctionMarkup, historyMarkup };
    return `<section class="admin-quote-detail" aria-labelledby="admin-quote-order-title"><div class="admin-quote-order-head"><div><span class="admin-kicker">REQUEST ${escapeHtml(order.reference || '')}</span><h2 id="admin-quote-order-title">${escapeHtml(order.customerName || 'Customer request')}</h2><p>${escapeHtml(order.status || 'REQUESTED')} · ${escapeHtml(order.fulfillmentMethod || 'Collection')}${order.deliveryAddress ? ` · ${escapeHtml(order.deliveryAddress)}` : ''}</p></div><button type="button" class="admin-outline" data-quote-refresh>Refresh order</button></div><div class="admin-quote-grid"><div><h3>Prepare a provisional draft</h3><p>Enter each final item price. The server calculates the offered total and rechecks the current owner policy at issue.</p><form data-quote-form="draft" class="admin-quote-form"><div class="admin-quote-line-list">${items.map(item => {
      const draftItem = draftItems.get(Number(item.orderItemId));
      return `<label class="admin-quote-item"><span><strong>${escapeHtml(item.productName)}</strong><small>${Number(item.quantity) || 1} requested · original ${money(item.originalUnitPriceCents)} · current catalogue ${money(item.currentUnitPriceCents)} · stock ${item.stockQuantity == null ? 'untracked' : Number(item.stockQuantity)}</small></span><span>Final unit price (ZAR)<input name="price-${Number(item.orderItemId)}" data-order-item-id="${Number(item.orderItemId)}" inputmode="decimal" value="${escapeHtml(inputMoney(draftItem?.unitPriceCents))}" placeholder="Set final price" required></span></label>`;
    }).join('')}</div><div class="admin-quote-fields"><label>Delivery area<input name="deliveryArea" value="${escapeHtml(draft.deliveryArea || '')}" placeholder="Confirm against owner-approved coverage"></label><label>Delivery amount (ZAR)<input name="deliveryFee" inputmode="decimal" value="${escapeHtml(inputMoney(draft.deliveryFeeCents))}" placeholder="Set only after owner policy"></label><label class="admin-quote-wide">Offer-specific note<textarea name="terms" rows="4" maxlength="2000" placeholder="Details specific to this offer; owner cancellation terms are set in policy">${escapeHtml(draft.terms || '')}</textarea></label></div><button class="admin-primary" type="submit"${detail.eligibility?.canDraft === false ? ' disabled' : ''}>Save provisional draft ↗</button></form></div><div class="admin-quote-preview"><h3>Current offer</h3>${preview(detail)}<div class="admin-quote-issue"><h3>Issue a new version</h3>${proposedMarkup}${blocked.length ? `<ul>${blocked.map(reason => `<li>${escapeHtml(reason)}</li>`).join('')}</ul>` : '<p>Refresh the order and policy before sending a final offer.</p>'}<form data-quote-form="issue"><label>Reason for this issue or revision<input name="reason" maxlength="300" placeholder="Optional for first offer; required when details change"></label><button class="admin-primary" type="submit"${issueReady ? '' : ' disabled'}>Issue immutable quote ↗</button></form>${!issueReady ? '<p class="admin-quote-locked">Final offer is locked until the server confirms policy, draft, stock/payment safety and local test delivery eligibility.</p>' : ''}${state.oneTimeDecisionPath ? `<p class="admin-quote-test-link">Local synthetic test link: <a href="${escapeHtml(state.oneTimeDecisionPath)}" target="_blank" rel="noopener">Open the private offer ↗</a>. This link is shown once in this workspace; no customer message was sent.</p>` : ''}</div></div></div><section class="admin-quote-history"><h3>Quote history</h3>${(Array.isArray(detail.history) && detail.history.length) ? `<ol>${detail.history.map(item => `<li><strong>Version ${Number(item.version) || 1}: ${escapeHtml(item.status || 'Review')}</strong><span>${escapeHtml(dateTime(item.createdAt))}${item.decidedAt ? ` · Decision ${escapeHtml(dateTime(item.decidedAt))}` : ''}</span><small>Hash ${escapeHtml(String(item.contentHash || '').slice(0, 16))}</small>${revisionSummary(item.changesFromPrevious, `Changes from version ${Number(item.changesFromPrevious?.previousVersion) || Math.max(1, Number(item.version) - 1)}`, `Immutable version comparison for staff review.`)}</li>`).join('')}</ol>` : '<p>No prior versions. Changes to an issued offer will create a new version.</p>'}</section></section>`;
  };
  const accessRecovery = detail => {
    const order = detail?.order;
    if (!order) return '';
    const canReissueDecision = detail.currentQuote?.status === 'OFFERED' && ['localhost', '127.0.0.1'].includes(location.hostname) &&
      !['EMAIL_CLAIMED', 'UNKNOWN', 'ACCEPTED_BY_GATEWAY', 'VERIFIED_RECEIPT'].includes(detail.delivery?.status);
    const history = Array.isArray(detail.accessHistory) ? detail.accessHistory : [];
    const oneTime = state.oneTimeAccess;
    return `<section class="admin-quote-access"><span class="admin-kicker">PRIVATE LINK RECOVERY</span><h3>Verify first, then rotate access.</h3><p>Use a callback to the original phone or a reply from the original email. Ask for one order item and quantity that are not in a public message. A new destination needs Super Admin review.</p><form data-quote-form="access" class="admin-quote-form"><div class="admin-quote-fields"><label class="admin-quote-wide">What needs replacing?<select name="accessKind"><option value="status">Lost order status link — rotate status access</option><option value="decision"${canReissueDecision ? '' : ' disabled'}>Current quote decision link — same version only</option></select></label><label>Verified original channel<select name="verifiedChannel"><option value="ORIGINAL_PHONE">Original phone callback</option><option value="ORIGINAL_EMAIL">Original email reply</option></select></label><label>Original phone or email used for verification<input name="originalContact" required autocomplete="off" placeholder="Enter the original contact exactly"></label><label>Non-public order item named by customer<input name="productName" required autocomplete="off" placeholder="Product name"></label><label>Quantity named by customer<input name="quantity" type="number" min="1" max="999" step="1" required placeholder="Quantity"></label><label class="admin-quote-wide">Why is access being replaced?<textarea name="reason" rows="2" required maxlength="500" placeholder="Record the lost-link reason and callback/reply outcome"></textarea></label><label class="admin-quote-wide">Where should the new link go?<select name="destinationKind"><option value="ORIGINAL_CHANNEL">Original verified channel</option>${superPortal ? '<option value="NEW_PHONE">New phone — Super Admin approval</option><option value="NEW_EMAIL">New email — Super Admin approval</option>' : ''}</select></label><div class="admin-quote-wide admin-quote-new-destination" hidden><label>New destination<input name="destinationValue" autocomplete="off" placeholder="New phone or email"></label><label>Super Admin approval reason<textarea name="approvalReason" rows="2" maxlength="500" placeholder="Why the destination changed"></textarea></label></div><label class="admin-quote-wide admin-quote-proof"><input name="contactConfirmed" type="checkbox" required> I completed the original-channel callback or reply and checked the item and quantity.</label></div><button type="submit" class="admin-primary">Record verification and rotate link ↗</button></form>${oneTime ? `<div class="admin-quote-access-result" role="status"><strong>One-time private ${oneTime.kind === 'decision' ? 'decision' : 'status'} link ready.</strong><p>Copy it for the verified handoff. Copying does not confirm the customer received it. The link will disappear from this workspace after you leave or refresh.</p><button type="button" class="admin-outline" data-access-copy>Copy private link</button></div>` : ''}<div class="admin-quote-access-history"><h4>Access changes</h4>${history.length ? `<ol>${history.map(entry => `<li><strong>${escapeHtml(String(entry.kind || 'ACCESS').replaceAll('_', ' '))}</strong><span>${escapeHtml(dateTime(entry.createdAt))} · ${escapeHtml(entry.actorEmail || 'Actor unavailable')}</span><span>${escapeHtml(entry.verifiedChannel || 'Original channel')} · ${escapeHtml(entry.verificationMethod || 'Verification recorded')} · ${escapeHtml(entry.verifiedDetailType || 'Order detail')} · ${escapeHtml(entry.destinationKind || 'Original destination')}</span><span>${escapeHtml(entry.reason || 'No reason recorded')} · ${escapeHtml(entry.handoffState || 'Handoff needs review')}</span></li>`).join('')}</ol>` : '<p>No link recovery or reissue has been recorded.</p>'}</div></section>`;
  };
  const queueMarkup = () => {
    const list = state.orders;
    return `<div class="admin-quote-section-head"><span class="admin-kicker">REQUEST QUEUE</span><h2>${list.length} orders on this page</h2></div>${list.length ? `<div class="admin-quote-queue-list">${list.map(order => `<button type="button" class="admin-quote-queue-item${Number(order.id) === Number(state.selectedId) ? ' is-current' : ''}" data-quote-order="${Number(order.id)}" aria-current="${Number(order.id) === Number(state.selectedId) ? 'true' : 'false'}"><strong>${escapeHtml(order.reference || `Order #${order.id}`)}</strong><span>${escapeHtml(order.customerName || 'Customer')} · ${escapeHtml(order.status || 'Requested')}</span><small>${escapeHtml(order.fulfillmentMethod || 'Collection')}${order.hasUnknownPrices ? ' · price to confirm' : ''}</small></button>`).join('')}</div>` : '<p>No product requests yet. New requests from the Shop will appear here.</p>'}${state.offset || state.nextOffset != null ? `<nav class="admin-list-pager" aria-label="Order quote pages"><span>Records ${state.offset + 1}–${state.offset + state.pageCount}</span><div><button type="button" class="admin-outline" data-quote-page="${Math.max(0, state.offset - 200)}" ${state.offset ? '' : 'disabled'}>← Newer</button><button type="button" class="admin-outline" data-quote-page="${state.nextOffset ?? ''}" ${state.nextOffset == null ? 'disabled' : ''}>Older →</button></div></nav>` : ''}`;
  };
  const markQuoted = () => {
    workspace.querySelectorAll('[data-quote-order]').forEach(button => {
      const order = state.orders.find(row => Number(row.id) === Number(button.dataset.quoteOrder));
      if (order?.hasQuote) button.insertAdjacentHTML('beforeend', `<small class="admin-quote-queue-status">Quote v${Number(order.quoteVersion) || 1}: ${escapeHtml(String(order.quoteStatus || 'Review').replaceAll('_', ' '))}</small>`);
    });
  };
  const render = () => {
    if (state.detail?.order) {
      const quote = state.detail.currentQuote;
      state.orders = state.orders.map(order => Number(order.id) === Number(state.detail.order.id)
        ? { ...order, hasQuote: Boolean(quote), quoteVersion: quote?.version ?? null, quoteStatus: quote?.status ?? null }
        : order);
    }
    workspace.innerHTML = `<p class="admin-quote-feedback" role="status" aria-live="polite"${state.feedback ? '' : ' hidden'}>${escapeHtml(state.feedback)}</p><section class="admin-quote-policy"><div class="admin-quote-section-head"><span class="admin-kicker">OWNER POLICY</span><h2>Offer rules</h2></div>${policyForm()}</section><div class="admin-quote-layout"><aside class="admin-quote-queue">${queueMarkup()}</aside><div class="admin-quote-content">${state.detail ? draftForm(state.detail) : '<div class="admin-quote-empty"><h3>Choose an order to review.</h3><p>Its original request, provisional draft, quote versions and issue blockers will appear here.</p></div>'}</div></div>`;
    if (state.detail && state.auditMarkup) {
      const history = workspace.querySelector('.admin-quote-history');
      if (history) {
        history.innerHTML = `<h3>Quote history</h3>${state.auditMarkup.historyMarkup}`;
        if (state.auditMarkup.deliveryMarkup) history.insertAdjacentHTML('beforebegin', state.auditMarkup.deliveryMarkup);
        if (state.auditMarkup.correctionMarkup) history.insertAdjacentHTML('beforebegin', state.auditMarkup.correctionMarkup);
      }
    }
    if (state.detail) {
      workspace.querySelector('.admin-quote-content')?.insertAdjacentHTML('beforeend', accessRecovery(state.detail));
      const accessRows = Array.isArray(state.detail.accessHistory) ? state.detail.accessHistory : [];
      workspace.querySelectorAll('.admin-quote-access-history li').forEach((row, index) => {
        const entry = accessRows[index];
        if (!entry) return;
        for (const value of [entry.approvalReason ? `Super Admin approval: ${entry.approvalReason}` : '',
          entry.handoffAt ? `Handoff outcome ${entry.handoffState} · ${entry.handoffMethod || 'method unavailable'} · ${entry.handoffActorEmail || 'actor unavailable'} · ${dateTime(entry.handoffAt)}${entry.handoffNote ? ` · ${entry.handoffNote}` : ''}` : '']) {
          if (!value) continue;
          const note = document.createElement('span'); note.textContent = value; row.append(note);
        }
        if (entry.handoffState !== 'MANUAL_ACTION_REQUIRED' || (entry.destinationKind !== 'ORIGINAL_CHANNEL' && !superPortal)) return;
        const latestOfKind = [...accessRows].reverse().find(item => item.kind === entry.kind);
        const current = Number(latestOfKind?.id) === Number(entry.id) && (entry.kind !== 'DECISION' || state.detail.currentQuote?.status === 'OFFERED');
        row.insertAdjacentHTML('beforeend', `<form data-quote-form="access-handoff" data-access-id="${Number(entry.id)}" class="admin-quote-form admin-quote-followup-form"><p>Record the outcome for this exact recovery task. The approved destination must be entered again; no contact or token is shown here.</p><label>Outcome<select name="outcome" required><option value="">Choose</option><option value="HANDOFF_RECORDED"${current ? '' : ' disabled'}>Link shared with confirmed recipient</option><option value="FAILED">Handoff failed</option><option value="UNKNOWN">Outcome unknown — operator review</option></select></label><label>Contact method<select name="method" required><option value="">Choose</option><option value="CALLBACK">Callback</option><option value="EMAIL_REPLY">Email reply</option><option value="WHATSAPP">WhatsApp</option><option value="IN_PERSON">In person</option></select></label><label>Exact approved destination<input name="destinationValue" required autocomplete="off" placeholder="Enter original or Super Admin approved destination"></label><label>Handoff outcome note<textarea name="note" required maxlength="400" rows="2" placeholder="Record evidence or failure; never paste a private link or key"></textarea></label><label class="admin-quote-proof"><input type="checkbox" name="recipientConfirmed"> Recipient confirmed through the approved contact route.</label><label class="admin-quote-proof"><input type="checkbox" name="linkWasShared"> The current private link was actually shared with that recipient.</label><button type="submit" class="admin-outline">Record handoff outcome</button></form>`);
      });
      const correctionRows = Array.isArray(state.detail.correctionTasks) ? state.detail.correctionTasks : [];
      workspace.querySelectorAll('.admin-quote-corrections li').forEach((row, index) => {
        const task = correctionRows[index];
        if (!task) return;
        const target = document.createElement('span');
        target.textContent = `Recipient target: ${String(task.targetKind || 'TARGET_REVIEW_REQUIRED').replaceAll('_', ' ')}${task.targetChannel ? ` · ${String(task.targetChannel).replaceAll('_', ' ')}` : ''}. Each exposed recipient has its own task.`;
        row.append(target);
        if (task.resolvedAt) {
          const note = document.createElement('span');
          note.textContent = `Staff-attested correction: ${task.completionMethod || 'method unavailable'} · ${task.completionActorEmail || 'actor unavailable'} · ${dateTime(task.resolvedAt)}${task.completionNote ? ` · ${task.completionNote}` : ''}. Customer receipt is not verified here.`;
          row.append(note);
        }
        if (task.status === 'TARGET_REVIEW_REQUIRED' || !task.targetKind) {
          const warning = document.createElement('span');
          warning.textContent = 'Recipient target is uncertain. A Super Admin must verify identity and review this exact task before customer correction can be recorded.';
          row.append(warning);
          if (superPortal) row.insertAdjacentHTML('beforeend', `<form data-quote-form="correction-target-review" data-correction-id="${Number(task.id)}" class="admin-quote-form admin-quote-followup-form"><p>First verify the original phone by callback or original email by reply, including one private order item and quantity. Review the actual recipient of this offer. This changes only the task target; it does not contact the customer.</p><label>Verified original channel<select name="verifiedChannel" required><option value="">Choose</option><option value="ORIGINAL_PHONE">Original phone callback</option><option value="ORIGINAL_EMAIL">Original email reply</option></select></label><label>Exact original contact<input name="originalContact" required autocomplete="off" placeholder="Original phone or email"></label><label>Private item named by customer<input name="productName" required autocomplete="off" placeholder="Product name"></label><label>Quantity named by customer<input name="quantity" type="number" min="1" max="999" step="1" required></label><label>Reviewed recipient target<select name="destinationKind" required><option value="ORIGINAL_CHANNEL">Verified original channel</option><option value="NEW_EMAIL">Approved new email</option><option value="NEW_PHONE">Approved new phone</option><option value="IN_PERSON">In-person recipient</option></select></label><div class="admin-quote-wide admin-quote-new-destination" hidden><label>Exact reviewed destination<input name="destinationValue" autocomplete="off" placeholder="Approved new email or phone"></label><label>Super Admin approval reason<textarea name="approvalReason" rows="2" maxlength="500" placeholder="Why this changed destination is the recipient"></textarea></label></div><label class="admin-quote-proof admin-quote-in-person" hidden><input type="checkbox" name="recipientPresent"> I verified this in-person recipient was present at handoff.</label><label>Why is this target correct?<textarea name="reason" rows="2" required maxlength="500" placeholder="Record how the original-channel check established this recipient"></textarea></label><label class="admin-quote-proof"><input type="checkbox" name="contactConfirmed" required> I completed the original-channel callback or reply and checked the item and quantity.</label><button type="submit" class="admin-outline">Review recipient target</button></form>`);
          return;
        }
        if (task.status !== 'MANUAL_ACTION_REQUIRED') return;
        if (['NEW_EMAIL', 'NEW_PHONE'].includes(task.targetKind) && !superPortal) {
          const warning = document.createElement('span'); warning.textContent = 'A Super Admin must complete this changed-destination correction.'; row.append(warning);
          return;
        }
        const inPerson = task.targetKind === 'IN_PERSON';
        row.insertAdjacentHTML('beforeend', `<form data-quote-form="correction" data-correction-id="${Number(task.id)}" data-target-kind="${escapeHtml(task.targetKind)}" data-target-channel="${escapeHtml(task.targetChannel || '')}" class="admin-quote-form admin-quote-followup-form"><p>Contact this specific recipient about the changed offer. Recording the handoff is staff-attested, not a verified receipt.</p>${inPerson ? `<label>In-person item named by recipient<input name="productName" required autocomplete="off" placeholder="Product name"></label><label>Quantity named by recipient<input name="quantity" type="number" min="1" max="999" required></label><label class="admin-quote-proof"><input type="checkbox" name="inPersonIdentityConfirmed" required> I verified the in-person recipient and the private item.</label>` : `<label>Exact approved destination<input name="destinationValue" required autocomplete="off" placeholder="Enter this target's original or approved phone/email"></label><label>Contact method<select name="method" required><option value="">Choose</option><option value="CALLBACK">Callback</option><option value="EMAIL_REPLY">Email reply</option><option value="WHATSAPP">WhatsApp</option></select></label>`}<label>Correction handoff note<textarea name="note" required maxlength="400" rows="2" placeholder="Record who was contacted and what changed; no private link or key"></textarea></label><label class="admin-quote-proof"><input type="checkbox" name="recipientConfirmed" required> I confirmed this recipient and communicated the correction.</label><button type="submit" class="admin-outline">Record correction handoff</button></form>`);
      });
    }
    markQuoted();
  };
  const loadPage = async offset => {
    const page = await api(`/api/admin/orders?offset=${offset}`);
    Object.assign(state, { orders: page.orders || [], offset, nextOffset: page.nextOffset ?? null, pageCount: page.orders?.length || 0 });
  };
  const loadDetail = async id => {
    state.selectedId = Number(id);
    state.detail = null;
    state.oneTimeDecisionPath = '';
    state.oneTimeAccess = null;
    state.busy = true;
    render();
    alert('Checking this order and its quote history…');
    try {
      state.detail = await api(`/api/admin/orders/${state.selectedId}/quote`);
      if (state.detail?.policy) state.policy = state.detail.policy;
      alert('');
    } catch (error) { state.detail = null; alert(`We could not load this order: ${error.message}`); }
    finally { state.busy = false; render(); }
  };
  try {
    const [, policy] = await Promise.all([loadPage(0), api('/api/admin/order-quote-policy')]);
    state.policy = policy;
    // An order opened from its card can be older than the first page.
    if (state.selectedId && !state.orders.some(order => Number(order.id) === Number(state.selectedId))) {
      const linked = await api(`/api/admin/orders?orderId=${Number(state.selectedId)}`);
      state.orders = [...linked.orders, ...state.orders];
    }
    render();
    if (state.selectedId) await loadDetail(state.selectedId);
  } catch (error) {
    workspace.innerHTML = `<div class="admin-quote-empty" role="alert"><h2>Quote workspace unavailable.</h2><p>${escapeHtml(error.message)}</p><p>No offer was issued. Refresh this view or ask a Super Admin to check the quote setup.</p></div>`;
    return;
  }
  workspace.addEventListener('click', async event => {
    const copy = event.target.closest('[data-access-copy]');
    if (copy && state.oneTimeAccess?.path) {
      try {
        await navigator.clipboard.writeText(new URL(state.oneTimeAccess.path, location.origin).href);
        alert('Private link copied. Verify the recipient and complete the handoff; copying alone is not delivery.');
      } catch {
        const result = workspace.querySelector('.admin-quote-access-result');
        if (result && !result.querySelector('.admin-quote-access-fallback')) {
          const field = document.createElement('textarea');
          field.className = 'admin-quote-access-fallback';
          field.readOnly = true;
          field.value = new URL(state.oneTimeAccess.path, location.origin).href;
          field.setAttribute('aria-label', 'One-time private link for verified handoff');
          result.append(field);
          field.focus(); field.select();
        }
        alert('Clipboard access is unavailable. The one-time link is selected below for manual copying; this is not proof of customer delivery.');
      }
      return;
    }
    const select = event.target.closest('[data-quote-order]');
    if (select && !state.busy) await loadDetail(select.dataset.quoteOrder);
    const page = event.target.closest('[data-quote-page]');
    if (page && !state.busy) {
      state.busy = true;
      try { await loadPage(Number(page.dataset.quotePage));
        // Only the queue changes, so prices or terms being typed for the open order stay in place.
        workspace.querySelector('.admin-quote-queue').innerHTML = queueMarkup();
        markQuoted();
        workspace.querySelector('[data-quote-order]')?.focus();
      }
      catch (error) { alert(`We could not load that page: ${error.message}`); }
      finally { state.busy = false; }
      return;
    }
    const refresh = event.target.closest('[data-quote-refresh]');
    if (refresh && state.selectedId && !state.busy) await loadDetail(state.selectedId);
  });
  workspace.addEventListener('change', event => {
    if (event.target.name === 'method' && event.target.closest('[data-quote-form="handoff"]')) {
      const proof = event.target.closest('form')?.querySelector('.admin-quote-phone-proof');
      if (!proof) return;
      const contact = ['CALLBACK', 'WHATSAPP', 'EMAIL_REPLY'].includes(event.target.value);
      proof.hidden = !contact;
      proof.querySelector('input').required = contact;
      return;
    }
    if (event.target.name !== 'destinationKind') return;
    const form = event.target.closest('form');
    const container = form?.querySelector('.admin-quote-new-destination');
    if (!container) return;
    const reviewing = form?.dataset.quoteForm === 'correction-target-review';
    const changed = reviewing ? ['NEW_EMAIL', 'NEW_PHONE'].includes(event.target.value) : event.target.value !== 'ORIGINAL_CHANNEL';
    container.hidden = !changed;
    container.querySelectorAll('input,textarea').forEach(field => { field.required = changed; });
    if (reviewing) {
      const present = form.querySelector('.admin-quote-in-person');
      present.hidden = event.target.value !== 'IN_PERSON';
      present.querySelector('input').required = event.target.value === 'IN_PERSON';
    }
  });
  workspace.addEventListener('submit', async event => {
    const form = event.target.closest('[data-quote-form]');
    if (!form) return;
    event.preventDefault();
    if (state.busy) return;
    const kind = form.dataset.quoteForm;
    const fields = new FormData(form);
    const id = state.selectedId;
    state.busy = true;
    form.querySelectorAll('button[type=submit]').forEach(button => { button.disabled = true; });
    alert('Saving and checking the current state…');
    try {
      if (kind === 'policy') {
        if (!superPortal) throw new Error('Only a Super Admin can change offer policy.');
        const pickBool = name => fields.get(name) === '' ? null : fields.get(name) === 'true';
        const pickInt = name => fields.get(name) === '' ? null : Number(fields.get(name));
        const values = { collectionEnabled: pickBool('collectionEnabled'), deliveryEnabled: pickBool('deliveryEnabled'), deliveryAreas: String(fields.get('deliveryAreas') || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean), deliveryFeeCents: toCents(fields.get('deliveryFee'), 'Delivery fee', true), taxMode: String(fields.get('taxMode') || '') || null, taxRateBasisPoints: pickInt('taxRateBasisPoints'), taxDisplay: String(fields.get('taxDisplay') || '').trim() || null, validityHours: pickInt('validityHours'), allowZeroPrice: pickBool('allowZeroPrice'), stockTracking: pickBool('stockTracking'), contactRoute: String(fields.get('contactRoute') || '') || null, cancellationTerms: String(fields.get('cancellationTerms') || '').trim() || null };
        state.policy = await api('/api/admin/order-quote-policy', { method: 'PUT', body: JSON.stringify(values) });
        if (id) state.detail = await api(`/api/admin/orders/${id}/quote`);
        alert('Policy revision saved. Existing issued offers were not rewritten.');
      } else if (kind === 'draft') {
        if (!id || !state.detail?.order) throw new Error('Choose an order first.');
        const items = (state.detail.order.items || []).map(item => ({ orderItemId: Number(item.orderItemId), unitPriceCents: toCents(fields.get(`price-${Number(item.orderItemId)}`), `Final price for ${item.productName}`) }));
        await api(`/api/admin/orders/${id}/quote-draft`, { method: 'PUT', body: JSON.stringify({ items, deliveryArea: String(fields.get('deliveryArea') || '').trim() || null, deliveryFeeCents: toCents(fields.get('deliveryFee'), 'Delivery amount', true), terms: String(fields.get('terms') || '').trim() || null }) });
        state.detail = await api(`/api/admin/orders/${id}/quote`);
        alert('Provisional draft saved. No final offer or customer message was sent.');
      } else if (kind === 'handoff' || kind === 'receipt') {
        if (!id || !state.detail?.delivery) throw new Error('Choose a current quote task first.');
        const task = state.detail.delivery;
        if (kind === 'handoff' && task.status !== 'MANUAL_ACTION_REQUIRED') throw new Error('This manual handoff task is no longer open. Refresh the order.');
        if (kind === 'receipt' && (!superPortal || task.status !== 'ACCEPTED_BY_GATEWAY')) throw new Error('A Super Admin can verify receipt only after the gateway accepts this exact message.');
        const operationKey = `${id}:${kind}:${task.version}:${task.generation ?? 1}`;
        const operationId = state.operationIds.get(operationKey) || crypto.randomUUID();
        state.operationIds.set(operationKey, operationId);
        const body = kind === 'handoff' ? { operationId, method: String(fields.get('method') || ''), recipientConfirmed: fields.get('recipientConfirmed') === 'on', note: String(fields.get('note') || '').trim(),
          ...(['CALLBACK', 'WHATSAPP', 'EMAIL_REPLY'].includes(String(fields.get('method'))) ? { destinationValue: String(fields.get('destinationValue') || '').trim() } : {}) }
          : { operationId, gatewayMessageId: String(fields.get('gatewayMessageId') || ''), receiptEvidence: String(fields.get('receiptEvidence') || '').trim() };
        if (kind === 'handoff' && (!['CALLBACK', 'EMAIL_REPLY', 'IN_PERSON', 'WHATSAPP'].includes(body.method) || !body.recipientConfirmed || !body.note || (body.method !== 'IN_PERSON' && !body.destinationValue))) throw new Error('Complete the exact original destination, recipient confirmation and handoff record.');
        if (kind === 'receipt' && (!body.gatewayMessageId || body.gatewayMessageId !== task.gatewayMessageId || !body.receiptEvidence)) throw new Error('Record verified evidence for the current gateway message.');
        await api(`/api/admin/orders/${id}/quote-${kind === 'handoff' ? 'manual-handoff' : 'email-receipt'}`, { method: 'POST', body: JSON.stringify(body) });
        state.operationIds.delete(operationKey);
        state.detail = await api(`/api/admin/orders/${id}/quote`);
        alert(kind === 'handoff' ? 'Staff-attested manual handoff recorded. This does not verify customer receipt.' : 'Verified receipt evidence recorded for this gateway message. Payment and fulfilment remain separate.');
      } else if (kind === 'correction-target-review') {
        if (!superPortal || !id || !state.detail?.order) throw new Error('Only a Super Admin can review an uncertain recipient target.');
        const taskId = Number(form.dataset.correctionId);
        const task = (state.detail.correctionTasks || []).find(row => Number(row.id) === taskId);
        if (!task || task.status !== 'TARGET_REVIEW_REQUIRED') throw new Error('This target review is no longer open. Refresh the order.');
        const verifiedChannel = String(fields.get('verifiedChannel') || '');
        const destinationKind = String(fields.get('destinationKind') || '');
        const quantity = Number(fields.get('quantity'));
        const originalContact = String(fields.get('originalContact') || '').trim();
        const productName = String(fields.get('productName') || '').trim();
        const reason = String(fields.get('reason') || '').trim();
        const destinationValue = String(fields.get('destinationValue') || '').trim();
        const approvalReason = String(fields.get('approvalReason') || '').trim();
        const newDestination = ['NEW_EMAIL', 'NEW_PHONE'].includes(destinationKind);
        if (!['ORIGINAL_PHONE', 'ORIGINAL_EMAIL'].includes(verifiedChannel) || !['ORIGINAL_CHANNEL', 'NEW_EMAIL', 'NEW_PHONE', 'IN_PERSON'].includes(destinationKind) ||
          fields.get('contactConfirmed') !== 'on' || !originalContact || !productName || !Number.isSafeInteger(quantity) || quantity < 1 || !reason ||
          (newDestination && (!destinationValue || !approvalReason)) || (destinationKind === 'IN_PERSON' && fields.get('recipientPresent') !== 'on'))
          throw new Error('Verify the original contact and private item, then record the reviewed target and reason.');
        const operationKey = `${id}:correction-target-review:${taskId}`;
        const operationId = state.operationIds.get(operationKey) || crypto.randomUUID();
        state.operationIds.set(operationKey, operationId);
        const body = { correctionTaskId: taskId, operationId,
          identity: { verifiedChannel, verificationMethod: verifiedChannel === 'ORIGINAL_PHONE' ? 'CALLBACK' : 'REPLY', contactConfirmed: true,
            originalContact, orderItem: { productName, quantity } },
          destination: { kind: destinationKind, ...(newDestination ? { value: destinationValue } : {}) },
          ...(destinationKind === 'IN_PERSON' ? { recipientPresent: true } : {}), reason,
          ...(newDestination ? { approvalReason } : {}) };
        state.detail = await api(`/api/admin/orders/${id}/quote-correction-target-review`, { method: 'POST', body: JSON.stringify(body) });
        state.operationIds.delete(operationKey);
        alert('Recipient target reviewed. The correction task is now ready for its separate customer handoff; no customer message was sent.');
      } else if (kind === 'access-handoff' || kind === 'correction') {
        if (!id || !state.detail?.order) throw new Error('Choose a current order first.');
        const taskId = Number(kind === 'access-handoff' ? form.dataset.accessId : form.dataset.correctionId);
        const correctionTask = kind === 'correction' ? (state.detail.correctionTasks || []).find(task => Number(task.id) === taskId) : null;
        const method = correctionTask?.targetKind === 'IN_PERSON' ? 'IN_PERSON' : String(fields.get('method') || '');
        const note = String(fields.get('note') || '').trim();
        if (!['CALLBACK', 'EMAIL_REPLY', 'WHATSAPP', 'IN_PERSON'].includes(method) || !note) throw new Error('Record the contact method and a brief outcome note.');
        if (!Number.isSafeInteger(taskId) || taskId < 1) throw new Error('Refresh the order and choose a valid follow-up task.');
        const operationKey = `${id}:${kind}:${taskId}`;
        const operationId = state.operationIds.get(operationKey) || crypto.randomUUID();
        state.operationIds.set(operationKey, operationId);
        let body;
        if (kind === 'access-handoff') {
          const outcome = String(fields.get('outcome') || '');
          const destinationValue = String(fields.get('destinationValue') || '').trim();
          const recipientConfirmed = fields.get('recipientConfirmed') === 'on';
          const linkWasShared = fields.get('linkWasShared') === 'on';
          if (!['HANDOFF_RECORDED', 'FAILED', 'UNKNOWN'].includes(outcome) || !destinationValue || (outcome === 'HANDOFF_RECORDED' && (!recipientConfirmed || !linkWasShared))) throw new Error('Choose an outcome and enter the exact approved destination. Confirm recipient and link sharing only if they occurred.');
          body = { accessReissueId: taskId, operationId, outcome, method, destinationValue, recipientConfirmed, linkWasShared, note };
        } else {
          if (!correctionTask || correctionTask.status !== 'MANUAL_ACTION_REQUIRED' || (['NEW_EMAIL', 'NEW_PHONE'].includes(correctionTask.targetKind) && !superPortal)) throw new Error('This target needs Super Admin or operator review before closure.');
          const recipientConfirmed = fields.get('recipientConfirmed') === 'on';
          if (!recipientConfirmed) throw new Error('Confirm this specific recipient before recording the correction.');
          if (correctionTask.targetKind === 'IN_PERSON') {
            const quantity = Number(fields.get('quantity'));
            const productName = String(fields.get('productName') || '').trim();
            if (fields.get('inPersonIdentityConfirmed') !== 'on' || !productName || !Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Verify the in-person recipient and a private order item first.');
            body = { correctionTaskId: taskId, operationId, method: 'IN_PERSON', recipientConfirmed, inPersonIdentityConfirmed: true, orderItem: { productName, quantity }, note };
          } else {
            const destinationValue = String(fields.get('destinationValue') || '').trim();
            if (!destinationValue || !['ORIGINAL_CHANNEL', 'NEW_EMAIL', 'NEW_PHONE'].includes(correctionTask.targetKind)) throw new Error('Enter the exact approved destination for this correction task.');
            body = { correctionTaskId: taskId, operationId, method, destinationValue, recipientConfirmed, note };
          }
        }
        await api(`/api/admin/orders/${id}/${kind === 'access-handoff' ? 'access-handoff' : 'quote-correction-complete'}`, { method: 'POST', body: JSON.stringify(body) });
        state.operationIds.delete(operationKey);
        state.oneTimeAccess = null;
        state.detail = await api(`/api/admin/orders/${id}/quote`);
        alert(kind === 'correction' ? 'Staff-attested correction handoff recorded. Customer receipt is not verified here.'
          : body.outcome === 'HANDOFF_RECORDED' ? 'Staff-attested private link handoff recorded. This does not verify customer receipt.'
            : `Handoff marked ${body.outcome.toLowerCase()}. Operator review is required; no delivery was confirmed.`);
      } else if (kind === 'access') {
        if (!id || !state.detail?.order) throw new Error('Choose an order first.');
        const accessKind = String(fields.get('accessKind') || '');
        if (!['status', 'decision'].includes(accessKind)) throw new Error('Choose which private link needs replacing.');
        if (accessKind === 'decision' && !(state.detail.currentQuote?.status === 'OFFERED' && ['localhost', '127.0.0.1'].includes(location.hostname) && !['EMAIL_CLAIMED', 'UNKNOWN', 'ACCEPTED_BY_GATEWAY', 'VERIFIED_RECEIPT'].includes(state.detail.delivery?.status))) throw new Error('This decision link needs operator review before reissue. Refresh the order and check its handoff state.');
        const verifiedChannel = String(fields.get('verifiedChannel') || '');
        const destinationKind = String(fields.get('destinationKind') || '');
        const newDestination = destinationKind !== 'ORIGINAL_CHANNEL';
        if (!['ORIGINAL_PHONE', 'ORIGINAL_EMAIL'].includes(verifiedChannel)) throw new Error('Choose the original verified contact channel.');
        if (!['ORIGINAL_CHANNEL', 'NEW_PHONE', 'NEW_EMAIL'].includes(destinationKind) || (newDestination && !superPortal)) throw new Error('A Super Admin must review any new contact destination.');
        if (fields.get('contactConfirmed') !== 'on') throw new Error('Complete the original-channel verification first.');
        const quantity = Number(fields.get('quantity'));
        if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Enter the item quantity named by the customer.');
        const operationKey = `${id}:access:${accessKind}`;
        const operationId = state.operationIds.get(operationKey) || crypto.randomUUID();
        state.operationIds.set(operationKey, operationId);
        const body = { operationId, reason: String(fields.get('reason') || '').trim(), identity: {
          verifiedChannel, verificationMethod: verifiedChannel === 'ORIGINAL_PHONE' ? 'CALLBACK' : 'REPLY', contactConfirmed: true,
          originalContact: String(fields.get('originalContact') || '').trim(), orderItem: { productName: String(fields.get('productName') || '').trim(), quantity },
        }, destination: { kind: destinationKind, ...(newDestination ? { value: String(fields.get('destinationValue') || '').trim() } : {}) },
          ...(newDestination ? { approvalReason: String(fields.get('approvalReason') || '').trim() } : {}) };
        if (!body.reason || !body.identity.originalContact || !body.identity.orderItem.productName || (newDestination && (!body.destination.value || !body.approvalReason))) throw new Error('Complete the verification, destination and reason fields.');
        const endpoint = accessKind === 'status' ? 'status-access-recover' : 'quote-decision-reissue';
        const response = await api(`/api/admin/orders/${id}/${endpoint}`, { method: 'POST', body: JSON.stringify(body) });
        state.operationIds.delete(operationKey);
        state.oneTimeDecisionPath = '';
        const path = accessKind === 'status' ? safeStatusRecoveryPath(response.statusPath, state.detail.order.reference)
          : safeLocalDecisionPath(response.decisionPath, state.detail.order.reference);
        state.oneTimeAccess = path ? { kind: accessKind, path } : null;
        state.detail = response;
        alert(path ? 'Access rotated with an audit record. A one-time link is ready for verified manual handoff; no customer delivery is confirmed.'
          : 'Access change recorded, but no new link was returned. Do not assume delivery; repeat the verified recovery if needed.');
      } else if (kind === 'issue' || kind === 'withdraw') {
        if (!id || !state.detail?.order) throw new Error('Choose an order first.');
        if (kind === 'issue' && !(state.policy?.configured === true && state.detail.eligibility?.canIssue === true)) throw new Error('This final offer is still locked. Review the policy and order blockers.');
        const reason = String(fields.get('reason') || '').trim();
        if (kind === 'withdraw' && !reason) throw new Error('Record why this offer is being withdrawn.');
        const operationKey = `${id}:${kind}`;
        const operationId = state.operationIds.get(operationKey) || crypto.randomUUID();
        state.operationIds.set(operationKey, operationId);
        const response = await api(`/api/admin/orders/${id}/quote-${kind}`, { method: 'POST', body: JSON.stringify({ operationId, reason }) });
        state.operationIds.delete(operationKey);
        state.oneTimeDecisionPath = kind === 'issue' ? safeLocalDecisionPath(response.decisionPath, state.detail.order.reference) : '';
        state.detail = await api(`/api/admin/orders/${id}/quote`);
        alert(kind === 'issue' ? 'A new quote version was recorded. Check delivery status; creating a link is not proof that the customer received it.' : 'Offer withdrawn with an audit record. Check the customer notice status.');
      }
    } catch (error) { alert(`Nothing new is confirmed: ${error.message}`); }
    finally { state.busy = false; render(); }
  });
}
