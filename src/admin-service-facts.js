const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const statusLabel = value => String(value || 'UNKNOWN').replaceAll('_', ' ').toLowerCase();
const kinds = ['SERVICE_NAME', 'SERVICE_ACTIVE', 'OFFER', 'OFFER_WITHDRAW', 'OFFER_RESTORE', 'THERAPIST_ELIGIBILITY', 'CLAIM', 'CLAIM_WITHDRAW', 'CLAIM_RESTORE', 'POLICY'];

function formMarkup(facts) {
  const serviceChoices = (facts.adminServices || facts.services || []).map(service => `<option value="${Number(service.id)}">${esc(service.name)} · #${Number(service.id)}${service.active === false ? ' · inactive' : ''}</option>`).join('');
  const approvedOffers = (facts.proposals || []).filter(item => item.kind === 'OFFER' && item.status === 'APPROVED');
  const approvedClaims = (facts.proposals || []).filter(item => item.kind === 'CLAIM' && item.status === 'APPROVED');
  const currentClaims = Object.keys(facts.claims || {});
  return `<section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">PROPOSE A CHANGE</span><h2>Reviewed service details</h2><p>Operational duration and studio gap remain in Booking setup. Names, activation, offers, therapist choices, claims and policy changes need Super Admin review before publication.</p></div><form class="admin-service-facts-form"><label>Change type<select name="kind" required>${kinds.map(kind => `<option value="${kind}">${esc(statusLabel(kind))}</option>`).join('')}</select></label><label>Treatment<select name="subjectId">${serviceChoices}</select></label><label class="facts-therapist-id" hidden>Therapist ID<input name="therapistId" type="number" min="1" step="1"></label><label class="facts-service-name">Public treatment name<input name="name" maxlength="100" placeholder="Name to publish"></label><label class="facts-active" hidden>Offer treatment<select name="active"><option value="true">Offer this treatment</option><option value="false">Stop new requests</option></select></label><div class="facts-offer" hidden><label>Price<select name="priceKind"><option value="on_request">Price on request</option><option value="amount">Published amount</option></select></label><label>Amount in rand<input name="amountRand" type="number" min="0" step="0.01" placeholder="Only for a published amount"></label><label>Cup count wording<input name="cupCountText" maxlength="120" placeholder="Leave empty if unverified"></label><label>Eligibility wording<input name="eligibilityText" maxlength="160" placeholder="Leave empty if unverified"></label><label>Included massage minutes<input name="includedMassageMinutes" type="number" min="0" step="1" placeholder="Leave empty if none"></label></div><div class="facts-offer-restore" hidden><label>Reviewed offer to restore<select name="sourceOfferProposalId"><option value="">Choose a prior approved offer</option>${approvedOffers.map(item => `<option value="${Number(item.id)}">Proposal #${Number(item.id)} · service #${Number(item.subjectId)}</option>`).join('')}</select></label></div><div class="facts-eligibility" hidden><label>Eligibility<select name="eligible"><option value="true">Eligible for selected treatment</option><option value="false">No longer eligible</option></select></label><label>Public preference label<input name="preferenceLabel" maxlength="100" placeholder="Optional, owner approved"></label></div><div class="facts-claim" hidden><label>Claim slot<select name="slotKey"><option value="home_tradition_quote">Home tradition quote</option><option value="treatment_wet_lead">Wet cupping explanation</option><option value="information_hijama_body">Information: Hijama</option></select></label><label>Claim type<select name="claimType"><option value="HISTORICAL">Historical</option><option value="MEDICAL">Medical</option><option value="RELIGIOUS">Religious</option><option value="EFFICACY">Efficacy</option></select></label><label>Exact reviewed text<textarea name="text" rows="3" maxlength="700"></textarea></label></div><div class="facts-claim-withdraw" hidden><label>Published claim to withdraw<select name="withdrawClaimKey"><option value="">Choose a current claim</option>${currentClaims.map(key => `<option value="${esc(key)}">${esc(key.replaceAll('_',' '))}</option>`).join('')}</select></label></div><div class="facts-claim-restore" hidden><label>Reviewed claim to restore<select name="sourceClaimProposalId"><option value="">Choose a prior approved claim</option>${approvedClaims.map(item => `<option value="${Number(item.id)}">Proposal #${Number(item.id)} · ${esc(item.payload?.slotKey || 'claim')}</option>`).join('')}</select></label></div><div class="facts-policy" hidden><label>Cancellation notice hours<input name="cancellationWindowHours" type="number" min="0" step="1" placeholder="Leave blank if unpublished"></label><label>Cancellation fee in rand<input name="cancellationFeeRand" type="number" min="0" step="0.01" placeholder="Leave blank if unpublished"></label></div><label>Source or reason for review<textarea name="sourceNote" rows="2" maxlength="700" required placeholder="Where this fact came from"></textarea></label><button class="admin-primary" type="submit">Send for review ↗</button><p class="admin-section-feedback" role="status" aria-live="polite"></p></form></section>`;
}

function readinessMarkup(facts) {
  const missingOffers = new Set((facts.missing?.offers || []).map(Number));
  const missingTherapists = new Set((facts.missing?.therapistEligibility || []).map(Number));
  const incomplete = (facts.adminServices || []).filter(service => service.active !== false && service.active !== 0)
    .filter(service => missingOffers.has(Number(service.id)) || missingTherapists.has(Number(service.id)));
  if (!incomplete.length && !facts.missing?.policy) return '';
  const rows = incomplete.map(service => `<li><strong>${esc(service.name)}</strong> — ${[missingOffers.has(Number(service.id)) ? 'approved offer' : null, missingTherapists.has(Number(service.id)) ? 'approved eligible therapist' : null].filter(Boolean).join(' and ')} needed before exact online times can be offered.</li>`).join('');
  return `<section class="admin-panel admin-facts-readiness" aria-labelledby="facts-readiness-title"><span class="admin-kicker">PUBLICATION READINESS</span><h2 id="facts-readiness-title">Some details need review.</h2><p>Propose the missing offer or therapist eligibility below. A Super Admin must approve it before visitors can request an exact slot.</p>${rows ? `<ul>${rows}</ul>` : ''}${facts.missing?.policy ? '<p>Cancellation terms have not been reviewed. Appointment requests still need Casa Hijama confirmation; do not promise a cancellation fee or window yet.</p>' : ''}</section>`;
}

export async function mountServiceFactsEditor(root, api, shell, superPortal) {
  const [facts, adminServices, adminTherapists] = await Promise.all([api('/api/admin/service-facts'),api('/api/admin/services'),api('/api/admin/therapists')]);
  facts.adminServices = adminServices.services || [];
  const proposals = Array.isArray(facts.proposals) ? facts.proposals : [];
  shell(`<section class="admin-page-heading"><div><span class="admin-kicker">PUBLIC SERVICE FACTS · REVISION ${Number(facts.revision) || 0}</span><h1>Treatment details.</h1><p>Only approved details appear across the website and booking. Current unreviewed prices and claims stay private.</p></div><button type="button" class="admin-outline" data-admin-view="availability">Booking setup ↗</button></section><div class="admin-two-columns">${formMarkup(facts)}<section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">REVIEW QUEUE</span><h2>Changes and decisions</h2><p>Review the affected public treatment, price and booking journey before publishing. A Super Admin may review and publish their own proposal.</p></div><div class="admin-service-proposals">${proposals.length ? proposals.map(proposal => `<article class="admin-record"><span class="admin-reference">#${Number(proposal.id)} · ${esc(statusLabel(proposal.kind))}</span><h3>${esc(statusLabel(proposal.status))}</h3><p>${esc(proposal.sourceNote || 'No source note')} · ${esc(proposal.proposerEmail || 'Staff')}</p><details><summary>Review proposed fields</summary><pre>${esc(JSON.stringify(proposal.payload || {}, null, 2))}</pre></details>${superPortal && proposal.status === 'PENDING_REVIEW' ? `<div class="admin-fact-preview-links"><strong>Private journey preview · unpublished</strong><div><a href="/?service-facts-preview=${Number(proposal.id)}" target="_blank" rel="noopener">Home ↗</a><a href="/cupping-therapy?service-facts-preview=${Number(proposal.id)}" target="_blank" rel="noopener">Treatments ↗</a><a href="/more-information?service-facts-preview=${Number(proposal.id)}" target="_blank" rel="noopener">Information ↗</a><a href="/?service-facts-preview=${Number(proposal.id)}&booking=open" target="_blank" rel="noopener">Booking ↗</a></div><small>Signed-in reviewers only. No live slots or submissions.</small></div>` : ''}${proposal.reviewReason ? `<p>Decision: ${esc(proposal.reviewReason)}</p>` : ''}${superPortal && proposal.status === 'PENDING_REVIEW' ? `<form class="admin-fact-decision" data-id="${Number(proposal.id)}"><label>Decision reason<textarea name="reason" rows="2" maxlength="500" required></textarea></label><div class="admin-form-row"><button class="admin-primary" name="decision" value="approve" type="submit">Approve and publish</button><button class="admin-outline" name="decision" value="reject" type="submit">Reject</button></div><p class="admin-section-feedback" role="status" aria-live="polite"></p></form>` : ''}</article>`).join('') : '<p>No proposals yet. Submit a reviewed fact to start the queue.</p>'}</div></section></div>`);
  root.querySelector('.admin-page-heading')?.insertAdjacentHTML('afterend', readinessMarkup(facts));
  const bodyClaimSlots = [
    ['body_region_0_guidance', 'Body guide: neck and shoulders'],
    ['body_region_1_guidance', 'Body guide: upper back'],
    ['body_region_2_guidance', 'Body guide: lower back'],
    ['body_safety_guidance', 'Body guide: evidence and safety'],
    ['body_checkin_guidance', 'Body check-in: conversation notes'],
  ];
  const claimSlotSelect = root.querySelector('.facts-claim select[name="slotKey"]');
  for (const [value, label] of bodyClaimSlots) claimSlotSelect?.add(new Option(label, value));
  const form = root.querySelector('.admin-service-facts-form');
  form.querySelector('.facts-therapist-id').innerHTML = `Therapist<select name="therapistId"><option value="">Choose therapist</option>${(adminTherapists.therapists || []).map(therapist => `<option value="${Number(therapist.id)}">${esc(therapist.name)}${therapist.active === false ? ' · inactive' : ''}</option>`).join('')}</select>`;
  root.querySelectorAll('.admin-fact-preview-links a').forEach(link => link.addEventListener('click', async event => {
    const id = Number(new URL(link.href).searchParams.get('service-facts-preview'));
    const card = link.closest('.admin-record');
    const decisionForm = card?.querySelector('.admin-fact-decision');
    try {
      const preview = await api(`/api/admin/service-facts/proposals/${id}/preview`);
      if (!Number.isSafeInteger(preview.baseRevision) || !preview.projection?.preview) throw new Error('Private preview is unavailable.');
      if (decisionForm) {
        if (decisionForm.dataset.previewRevision !== String(preview.baseRevision)) decisionForm.dataset.previewVisited = '0';
        decisionForm.dataset.previewRevision = String(preview.baseRevision);
        const links = [...card.querySelectorAll('.admin-fact-preview-links a')];
        decisionForm.dataset.previewVisited = String(Number(decisionForm.dataset.previewVisited || 0) | (1 << links.indexOf(link)));
      }
    } catch (error) {
      event.preventDefault();
      const feedback = decisionForm?.querySelector('.admin-section-feedback');
      if (feedback) feedback.textContent = error.message;
    }
  }));
  const toggle = () => {
    const kind = form.elements.kind.value;
    for (const [selector, active] of [['.facts-service-name', kind === 'SERVICE_NAME'], ['.facts-active', kind === 'SERVICE_ACTIVE'], ['.facts-offer', kind === 'OFFER'], ['.facts-offer-restore', kind === 'OFFER_RESTORE'], ['.facts-therapist-id', kind === 'THERAPIST_ELIGIBILITY'], ['.facts-eligibility', kind === 'THERAPIST_ELIGIBILITY'], ['.facts-claim', kind === 'CLAIM'], ['.facts-claim-withdraw', kind === 'CLAIM_WITHDRAW'], ['.facts-claim-restore', kind === 'CLAIM_RESTORE'], ['.facts-policy', kind === 'POLICY']]) form.querySelector(selector).hidden = !active;
    form.elements.therapistId.disabled = kind !== 'THERAPIST_ELIGIBILITY';
    form.elements.therapistId.required = kind === 'THERAPIST_ELIGIBILITY';
    form.elements.subjectId.closest('label').hidden = ['POLICY','CLAIM','CLAIM_WITHDRAW','CLAIM_RESTORE'].includes(kind);
  };
  form.elements.kind.addEventListener('change', toggle);
  toggle();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const kind = form.elements.kind.value;
    const data = new FormData(form);
    const value = name => String(data.get(name) || '').trim();
    let payload;
    if (kind === 'SERVICE_NAME') payload = { name: value('name') };
    else if (kind === 'SERVICE_ACTIVE') payload = { active: value('active') === 'true' };
    else if (kind === 'OFFER') payload = { priceOnRequest: value('priceKind') !== 'amount', amountCents: value('priceKind') === 'amount' ? Math.round(Number(value('amountRand')) * 100) : null, cupCountText: value('cupCountText') || null, eligibilityText: value('eligibilityText') || null, includedMassageMinutes: value('includedMassageMinutes') === '' ? null : Number(value('includedMassageMinutes')) };
    else if (kind === 'OFFER_WITHDRAW') {
      const selected = facts.services.find(service => service.id === Number(value('subjectId')));
      payload = { offerId: selected?.offer?.id };
      if (!payload.offerId) { form.querySelector('.admin-section-feedback').textContent = 'The selected treatment has no current approved offer to withdraw.'; return; }
    }
    else if (kind === 'OFFER_RESTORE') { payload = { sourceProposalId: Number(value('sourceOfferProposalId')) }; if (!payload.sourceProposalId) { form.querySelector('.admin-section-feedback').textContent = 'Choose a prior reviewed offer.'; return; } }
    else if (kind === 'THERAPIST_ELIGIBILITY') payload = { serviceId: Number(value('subjectId')), eligible: value('eligible') === 'true', preferenceLabel: value('preferenceLabel') || null };
    else if (kind === 'CLAIM') payload = { slotKey: value('slotKey'), claimType: value('claimType'), text: value('text') };
    else if (kind === 'CLAIM_WITHDRAW') { payload = { slotKey: value('withdrawClaimKey') }; if (!payload.slotKey) { form.querySelector('.admin-section-feedback').textContent = 'Choose a current approved claim.'; return; } }
    else if (kind === 'CLAIM_RESTORE') { payload = { sourceProposalId: Number(value('sourceClaimProposalId')) }; if (!payload.sourceProposalId) { form.querySelector('.admin-section-feedback').textContent = 'Choose a prior reviewed claim.'; return; } }
    else payload = { cancellationWindowHours: value('cancellationWindowHours') === '' ? null : Number(value('cancellationWindowHours')), cancellationFeeCents: value('cancellationFeeRand') === '' ? null : Math.round(Number(value('cancellationFeeRand')) * 100) };
    const subjectId = kind === 'THERAPIST_ELIGIBILITY' ? Number(value('therapistId')) : kind === 'OFFER_RESTORE' ? Number(facts.proposals.find(item => item.id === payload.sourceProposalId)?.subjectId) : ['CLAIM', 'CLAIM_WITHDRAW', 'CLAIM_RESTORE', 'POLICY'].includes(kind) ? undefined : Number(value('subjectId'));
    const feedback = form.querySelector('.admin-section-feedback');
    feedback.textContent = 'Saving draft proposal…';
    try {
      await api('/api/admin/service-facts/proposals', { method: 'POST', body: JSON.stringify({ kind, subjectId, payload, sourceNote: value('sourceNote') }) });
      feedback.textContent = 'Proposal saved for Super Admin review. It is not public yet.';
      await mountServiceFactsEditor(root, api, shell, superPortal);
    } catch (error) { feedback.textContent = error.message; }
  });
  root.querySelectorAll('.admin-fact-decision').forEach(decisionForm => decisionForm.addEventListener('submit', async event => {
    event.preventDefault();
    const decision = event.submitter?.value;
    if (!['approve', 'reject'].includes(decision)) return;
    const feedback = decisionForm.querySelector('.admin-section-feedback');
    feedback.textContent = `${decision === 'approve' ? 'Publishing' : 'Rejecting'} proposal…`;
    const reason = String(new FormData(decisionForm).get('reason') || '').trim();
    if (decision === 'approve' && (!Number.isSafeInteger(Number(decisionForm.dataset.previewRevision)) || Number(decisionForm.dataset.previewVisited) !== 15)) {
      feedback.textContent = 'Open the private Home, Treatments, Information and Booking preview before approving this change.';
      decisionForm.closest('.admin-record')?.querySelector('.admin-fact-preview-links a')?.focus();
      return;
    }
    const expectedRevision = Number(decisionForm.dataset.previewRevision);
    try {
      await api(`/api/admin/service-facts/proposals/${Number(decisionForm.dataset.id)}/${decision}`, { method: 'POST', body: JSON.stringify(decision === 'approve' ? { reason, expectedRevision } : { reason }) });
      await mountServiceFactsEditor(root, api, shell, superPortal);
    } catch (error) {
      feedback.textContent = error.code === 'PREVIEW_STALE' ? 'The published details changed since you opened this preview. Refresh this page and review the staged journey again.' : error.message;
      if (decision === 'approve' && error.code === 'CAPABILITY_CONFLICT' && Array.isArray(error.details?.affectedBookings)) {
        decisionForm.querySelector('.facts-affected')?.remove();
        const panel = document.createElement('div');
        panel.className = 'facts-affected';
        panel.innerHTML = `<strong>Therapist capability cannot be withdrawn yet</strong><p>Reschedule or cancel these future appointments before approving this change. Their existing times have not moved.</p><ul>${error.details.affectedBookings.map(booking => `<li>${esc(booking.reference || `Booking #${booking.id}`)} · ${esc(booking.date || '')} ${esc(booking.time || '')}</li>`).join('')}</ul><button type="button" class="admin-outline" data-admin-view="bookings">Open appointments ↗</button>`;
        decisionForm.append(panel);
        panel.querySelector('[data-admin-view]')?.focus();
        return;
      }
      if (decision !== 'approve' || !['REVIEW_REQUIRED', 'RESOLUTION_REQUIRED'].includes(error.code) || !Array.isArray(error.details?.affectedBookings)) return;
      decisionForm.querySelector('.facts-affected')?.remove();
      const panel = document.createElement('div');
      panel.className = 'facts-affected';
      panel.innerHTML = `<strong>Review ${error.details.affectedBookings.length} affected future appointment${error.details.affectedBookings.length === 1 ? '' : 's'}</strong><p>Publication does not change existing submitted terms. Record the action for each client before approval.</p>${error.details.affectedBookings.map(booking => `<label>${esc(booking.reference || `Booking #${booking.id}`)} · ${esc(booking.date || '')} ${esc(booking.time || '')}<select data-affected-id="${Number(booking.id)}" required><option value="">Choose action</option><option value="honor_existing">Honor original terms</option><option value="contacted">Client contacted</option></select></label>`).join('')}<button type="button" class="admin-outline" data-approve-reviewed>Approve after review</button><p role="status" aria-live="polite"></p>`;
      decisionForm.append(panel);
      panel.querySelector('[data-approve-reviewed]').addEventListener('click', async () => {
        const selects = [...panel.querySelectorAll('[data-affected-id]')];
        if (selects.some(select => !select.value)) { panel.querySelector('[role=status]').textContent = 'Choose an action for each appointment.'; selects.find(select => !select.value)?.focus(); return; }
        const reviewedBookingIds = selects.map(select => Number(select.dataset.affectedId));
        const resolutionActions = Object.fromEntries(selects.map(select => [select.dataset.affectedId, select.value]));
        const button = panel.querySelector('[data-approve-reviewed]');
        button.disabled = true;
        panel.querySelector('[role=status]').textContent = 'Publishing reviewed proposal…';
        try { await api(`/api/admin/service-facts/proposals/${Number(decisionForm.dataset.id)}/approve`, { method: 'POST', body: JSON.stringify({ reason, expectedRevision, reviewedBookingIds, resolutionActions }) }); await mountServiceFactsEditor(root, api, shell, superPortal); }
        catch (retryError) { panel.querySelector('[role=status]').textContent = retryError.message; button.disabled = false; }
      });
    }
  }));
}
