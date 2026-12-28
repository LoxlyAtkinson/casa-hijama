import { bad, denied, HttpError, integer, string } from './api-utils.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';
import { recordAdminAudit } from './operations.mjs';
import { lockContentSourceReview } from './content-sources.mjs';

const kinds = new Set(['SERVICE_NAME', 'SERVICE_ACTIVE', 'OFFER', 'OFFER_WITHDRAW', 'OFFER_RESTORE',
  'THERAPIST_ELIGIBILITY', 'CLAIM', 'CLAIM_WITHDRAW', 'CLAIM_RESTORE', 'POLICY']);
const protectedClaims = new Set(['MEDICAL', 'RELIGIOUS', 'HISTORICAL', 'EFFICACY']);
const seededKeys = new Map([[1, ['Wet Cupping / Hijama','wet-cupping']], [2, ['Dry Cupping','dry-cupping']],
  [3, ['Massage','massage']], [4, ['Hijama + Massage','hijama-massage']]]);

export async function ensureServiceFactsSchema(db) {
  const [[found]] = await db.execute('SELECT COUNT(*) AS n FROM schema_migrations WHERE version = ?', ['009-service-facts-v1']);
  if (Number(found.n)) {
    const [mappingColumns] = await db.query("SHOW COLUMNS FROM therapist_service_eligibility LIKE 'preference_label'");
    if (!mappingColumns.length) await db.query('ALTER TABLE therapist_service_eligibility ADD COLUMN preference_label VARCHAR(100) NULL');
    await db.query("INSERT INTO schema_migrations (version) VALUES ('010-service-facts-preference-scope') ON DUPLICATE KEY UPDATE version=version");
    return;
  }
  const [columns] = await db.query("SHOW COLUMNS FROM services LIKE 'public_key'");
  if (!columns.length) await db.query('ALTER TABLE services ADD COLUMN public_key VARCHAR(100) NULL UNIQUE');
  for (const [id, [name,key]] of seededKeys) await db.execute('UPDATE services SET public_key = ? WHERE id = ? AND name=? AND public_key IS NULL', [key, id,name]);
  await db.query("UPDATE services SET public_key=CONCAT('service-',id) WHERE public_key IS NULL");
  const [therapistColumns] = await db.query("SHOW COLUMNS FROM therapists LIKE 'preference_label'");
  if (!therapistColumns.length) await db.query('ALTER TABLE therapists ADD COLUMN preference_label VARCHAR(100) NULL');
  const [bookingColumns] = await db.query("SHOW COLUMNS FROM bookings LIKE 'submitted_fact_snapshot_json'");
  if (!bookingColumns.length) await db.query('ALTER TABLE bookings ADD COLUMN submitted_fact_snapshot_json JSON NULL');
  await db.query(`CREATE TABLE IF NOT EXISTS public_fact_revision (
    id TINYINT PRIMARY KEY, revision BIGINT NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  await db.query('INSERT INTO public_fact_revision (id,revision) VALUES (1,1) ON DUPLICATE KEY UPDATE id=id');
  await db.query(`CREATE TABLE IF NOT EXISTS service_fact_proposals (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(40) NOT NULL, subject_id INT NULL,
    payload_json JSON NOT NULL, source_note VARCHAR(1000) NULL,
    status ENUM('PENDING_REVIEW','APPROVED','REJECTED','OUTDATED') NOT NULL DEFAULT 'PENDING_REVIEW',
    proposer_id INT NOT NULL, reviewer_id INT NULL, review_reason VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed_at TIMESTAMP NULL,
    published_revision BIGINT NULL,
    INDEX idx_fact_status (status,kind,subject_id)
  ) ENGINE=InnoDB`);
  await db.query(`CREATE TABLE IF NOT EXISTS service_offers (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, service_id INT NOT NULL, version INT NOT NULL,
    price_on_request TINYINT(1) NOT NULL, amount_cents INT NULL, currency CHAR(3) NOT NULL DEFAULT 'ZAR',
    cup_count_text VARCHAR(160) NULL, eligibility_text VARCHAR(400) NULL, included_massage_minutes INT NULL,
    effective_from DATE NULL, effective_to DATE NULL, active TINYINT(1) NOT NULL DEFAULT 1,
    proposal_id BIGINT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_offer_version (service_id,version), INDEX idx_offer_service (service_id,active)
  ) ENGINE=InnoDB`);
  await db.query(`CREATE TABLE IF NOT EXISTS therapist_service_eligibility (
    therapist_id INT NOT NULL, service_id INT NOT NULL, approved_proposal_id BIGINT NOT NULL,
    preference_label VARCHAR(100) NULL,
    PRIMARY KEY (therapist_id,service_id)
  ) ENGINE=InnoDB`);
  const [mappingColumns] = await db.query("SHOW COLUMNS FROM therapist_service_eligibility LIKE 'preference_label'");
  if (!mappingColumns.length) await db.query('ALTER TABLE therapist_service_eligibility ADD COLUMN preference_label VARCHAR(100) NULL');
  await db.query(`CREATE TABLE IF NOT EXISTS published_fact_text (
    slot_key VARCHAR(100) PRIMARY KEY, claim_type VARCHAR(40) NOT NULL, fact_text TEXT NOT NULL,
    proposal_id BIGINT NOT NULL, effective_from DATE NULL, effective_to DATE NULL
  ) ENGINE=InnoDB`);
  await db.query(`CREATE TABLE IF NOT EXISTS published_policy (
    id TINYINT PRIMARY KEY, confirmation VARCHAR(40) NOT NULL DEFAULT 'request_until_confirmed',
    cancellation_window_hours INT NULL, cancellation_fee_cents INT NULL, proposal_id BIGINT NULL
  ) ENGINE=InnoDB`);
  await db.query("INSERT INTO published_policy (id) VALUES (1) ON DUPLICATE KEY UPDATE id=id");
  await db.query(`CREATE TABLE IF NOT EXISTS booking_impact_actions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, source_type VARCHAR(40) NOT NULL, source_id BIGINT NOT NULL,
    booking_id BIGINT NOT NULL, booking_reference VARCHAR(32) NOT NULL,
    action VARCHAR(40) NOT NULL, actor_id INT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_impact_booking (booking_id,id)
  ) ENGINE=InnoDB`);
  await db.query(`UPDATE bookings SET submitted_fact_snapshot_json = JSON_OBJECT(
    'legacyUnknown', true, 'serviceId', service_id, 'serviceName', service_name,
    'therapistId', therapist_id, 'therapistName', therapist_name,
    'originalDurationMinutes', NULL, 'originalBufferMinutes', NULL,
    'offerId', NULL, 'policyRevision', NULL, 'heldEndMinute', end_minute
  ) WHERE submitted_fact_snapshot_json IS NULL`);
  await db.execute('INSERT INTO schema_migrations (version) VALUES (?)', ['009-service-facts-v1']);
  await db.execute('INSERT INTO schema_migrations (version) VALUES (?)', ['010-service-facts-preference-scope']);
}

export async function currentRevision(db, lock = false) {
  const [[row]] = await db.query(`SELECT revision,updated_at FROM public_fact_revision WHERE id=1${lock ? ' FOR UPDATE' : ''}`);
  return { revision: Number(row.revision), updatedAt: row.updated_at };
}

export async function bumpRevision(db) {
  await db.query('UPDATE public_fact_revision SET revision=revision+1 WHERE id=1');
  return (await currentRevision(db)).revision;
}

export function assertRevision(actual, expected) {
  if (!Number.isSafeInteger(Number(expected)) || Number(expected) !== Number(actual)) {
    throw new HttpError(409, 'PUBLIC_FACTS_STALE', 'Treatment details have changed. Refresh and choose again.', { currentRevision: actual });
  }
}

const offerModel = row => row ? {
  id: Number(row.id), version: Number(row.version),
  price: { kind: row.price_on_request ? 'on_request' : 'amount', currency: row.currency, amountCents: row.price_on_request ? null : Number(row.amount_cents) },
  cupCountText: row.cup_count_text, eligibilityText: row.eligibility_text,
  includedMassageMinutes: row.included_massage_minutes == null ? null : Number(row.included_massage_minutes),
  effectiveFrom: row.effective_from, effectiveTo: row.effective_to,
} : null;

export async function publicServiceFacts(db) {
  // A repeatable-read transaction on the same connection keeps all rows on one revision.
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const stamp = await currentRevision(connection);
    const [services] = await connection.query('SELECT id,public_key,name,duration_minutes,buffer_minutes,active FROM services WHERE active=1 ORDER BY sort_order,id');
    const businessDate = southAfricaDate();
    const [offers] = await connection.execute(`SELECT * FROM service_offers WHERE active=1
      AND (effective_from IS NULL OR effective_from<=?)
      AND (effective_to IS NULL OR effective_to>=?) ORDER BY service_id,version DESC`, [businessDate,businessDate]);
    const [eligible] = await connection.query(`SELECT e.service_id,t.id,t.name,e.preference_label FROM therapist_service_eligibility e
      JOIN therapists t ON t.id=e.therapist_id WHERE t.active=1 ORDER BY t.sort_order,t.id`);
    const [claims] = await connection.execute(`SELECT slot_key,fact_text FROM published_fact_text WHERE
      (effective_from IS NULL OR effective_from<=?) AND (effective_to IS NULL OR effective_to>=?)`, [businessDate,businessDate]);
    const [[policy]] = await connection.query('SELECT * FROM published_policy WHERE id=1');
    await connection.commit();
    const offerByService = new Map();
    for (const offer of offers) if (!offerByService.has(offer.service_id)) offerByService.set(offer.service_id, offerModel(offer));
    const therapistByService = new Map();
    for (const row of eligible) {
      if (!therapistByService.has(row.service_id)) therapistByService.set(row.service_id, []);
      therapistByService.get(row.service_id).push({ id: row.id, name: row.name, preferenceLabel: row.preference_label });
    }
    const model = services.map(row => ({ id: row.id, publicKey: row.public_key || `service-${row.id}`,
      name: row.name, durationMinutes: row.duration_minutes, bufferMinutes: row.buffer_minutes, active: true,
      offer: offerByService.get(row.id) || null, therapists: therapistByService.get(row.id) || [] }));
    return { schemaVersion: 1, revision: stamp.revision, updatedAt: stamp.updatedAt, services: model,
      claims: Object.fromEntries(claims.map(row => [row.slot_key, row.fact_text])),
      policy: { confirmation: 'request_until_confirmed', cancellationWindowHours: policy?.cancellation_window_hours ?? null,
        cancellationFeeCents: policy?.cancellation_fee_cents ?? null },
      missing: { offers: model.filter(row => !row.offer).map(row => row.id),
        therapistEligibility: model.filter(row => !row.therapists.length).map(row => row.id),
        policy: policy?.proposal_id == null } };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function selectedOffer(db, serviceId, offerId, offerVersion) {
  const businessDate = southAfricaDate();
  const [rows] = await db.execute(`SELECT * FROM service_offers WHERE id=? AND service_id=? AND version=? AND active=1
    AND (effective_from IS NULL OR effective_from<=?) AND (effective_to IS NULL OR effective_to>=?)`,
    [offerId, serviceId, offerVersion, businessDate, businessDate]);
  return rows[0] ?? null;
}

export async function hasCurrentOfferHonor(db, bookingId, serviceId) {
  const [[decision]] = await db.execute(`SELECT a.action FROM service_fact_proposals p
    LEFT JOIN booking_impact_actions a ON a.source_type='SERVICE_FACT' AND a.source_id=p.id AND a.booking_id=?
    WHERE p.subject_id=? AND p.status='APPROVED' AND p.kind IN ('OFFER','OFFER_WITHDRAW','OFFER_RESTORE')
    ORDER BY p.published_revision DESC,p.id DESC LIMIT 1`, [bookingId, serviceId]);
  return decision?.action === 'honor_existing';
}

// An appointment keeps the details it was agreed under: a recorded keep decision, or an agreed offer that
// was never withdrawn or replaced (active=1) and has only passed its end date.
export async function appointmentOfferSupported(db, booking, serviceId) {
  if (await hasCurrentOfferHonor(db, booking.id, serviceId)) return true;
  const facts = submittedFacts(booking);
  const agreed = [facts?.offerId, facts?.rescheduledOfferId].filter(Boolean).map(Number);
  if (!agreed.length) return false;
  const [rows] = await db.execute(`SELECT id FROM service_offers WHERE service_id=? AND active=1
    AND effective_to < ? AND id IN (?,?) LIMIT 1`, [serviceId, southAfricaDate(), agreed[0], agreed[1] ?? agreed[0]]);
  return rows.length > 0;
}

export function submittedFacts(booking) {
  const facts = booking.submitted_fact_snapshot_json;
  return typeof facts === 'string' ? JSON.parse(facts) : facts ?? null;
}

export async function eligibleTherapists(db, serviceId, requested = 'any') {
  const params = requested === 'any' ? [serviceId] : [serviceId, requested];
  const [rows] = await db.execute(`SELECT t.id,t.name,t.active,t.sort_order,e.preference_label FROM therapist_service_eligibility e JOIN therapists t ON t.id=e.therapist_id
    WHERE e.service_id=? AND t.active=1${requested === 'any' ? '' : ' AND t.id=?'} ORDER BY t.sort_order,t.id`, params);
  return rows;
}

export function southAfricaDate(instant = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year:'numeric',month:'2-digit',day:'2-digit' }).format(instant);
}

function factDate(value, label) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad(`Enter a valid ${label}.`);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10) !== value) throw bad(`Enter a valid ${label}.`);
  return value;
}

function assertCurrentFactDates(payload, kind) {
  const from = factDate(payload.effectiveFrom, 'effective start date');
  const to = factDate(payload.effectiveTo, 'effective end date');
  if (from && to && to < from) throw bad('End date must follow start date.');
  if (from && from > southAfricaDate())
    throw new HttpError(409, 'EFFECTIVE_DATE_NOT_CURRENT', `This ${kind} starts in the future. Submit it on its first day.`);
  return { effectiveFrom: from, effectiveTo: to };
}

function validateProposal(input) {
  if (!kinds.has(input?.kind)) throw bad('Choose a valid fact type.');
  const p = input.payload;
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw bad('Enter the proposed facts.');
  const subjectId = ['CLAIM','CLAIM_WITHDRAW','CLAIM_RESTORE','POLICY'].includes(input.kind)
    ? null : integer(input.subjectId, 'Subject', 1, 1000000);
  switch (input.kind) {
    case 'SERVICE_NAME': return { subjectId, payload: { name: string(p.name, 'Treatment name', 140) } };
    case 'SERVICE_ACTIVE': if (typeof p.active !== 'boolean') throw bad('Choose active or inactive.'); return { subjectId, payload: { active: p.active } };
    case 'OFFER': {
      const priceOnRequest = p.priceOnRequest === true;
      const amountCents = priceOnRequest ? null : integer(p.amountCents, 'Price', 0, 100000000);
      const includedMassageMinutes = p.includedMassageMinutes == null ? null : integer(p.includedMassageMinutes, 'Included massage minutes', 0, 240);
      const effectiveFrom = factDate(p.effectiveFrom, 'effective start date'), effectiveTo = factDate(p.effectiveTo, 'effective end date');
      if (effectiveFrom && effectiveTo && effectiveTo < effectiveFrom) throw bad('End date must follow start date.');
      const today = southAfricaDate();
      if (effectiveFrom && effectiveFrom > today) throw bad('Future-dated offers are not supported yet. Submit this offer on its first day.');
      return { subjectId, payload: { priceOnRequest, amountCents, currency: 'ZAR',
        cupCountText: string(p.cupCountText, 'Cup count', 160, false) || null,
        eligibilityText: string(p.eligibilityText, 'Eligibility', 400, false) || null,
        includedMassageMinutes, effectiveFrom, effectiveTo } };
    }
    case 'OFFER_WITHDRAW': return { subjectId, payload: { offerId: integer(p.offerId, 'Offer', 1, Number.MAX_SAFE_INTEGER) } };
    case 'OFFER_RESTORE': return { subjectId, payload: { sourceProposalId: integer(p.sourceProposalId, 'Approved offer', 1, Number.MAX_SAFE_INTEGER) } };
    case 'THERAPIST_ELIGIBILITY': return { subjectId, payload: { serviceId: integer(p.serviceId, 'Treatment', 1, 1000000),
      eligible: p.eligible === true, preferenceLabel: string(p.preferenceLabel, 'Preference label', 100, false) || null } };
    case 'CLAIM': {
      if (!/^[a-z][a-z0-9_]{1,99}$/.test(p.slotKey)) throw bad('Claim slot is invalid.');
      if (!['MEDICAL','HISTORICAL','RELIGIOUS','EFFICACY','SERVICE_INCLUSION','POLICY'].includes(p.claimType)) throw bad('Claim type is invalid.');
      const effectiveFrom = factDate(p.effectiveFrom, 'effective start date');
      const effectiveTo = factDate(p.effectiveTo, 'effective end date');
      if (effectiveFrom && effectiveTo && effectiveTo < effectiveFrom) throw bad('End date must follow start date.');
      if (effectiveFrom && effectiveFrom > southAfricaDate()) throw bad('Future-dated claims are not supported yet. Submit this claim on its first day.');
      return { subjectId, payload: { slotKey: p.slotKey, claimType: p.claimType, text: string(p.text, 'Claim', 1000),
        effectiveFrom, effectiveTo } };
    }
    case 'CLAIM_WITHDRAW':
      if (!/^[a-z][a-z0-9_]{1,99}$/.test(p.slotKey)) throw bad('Claim slot is invalid.');
      return { subjectId, payload: { slotKey: p.slotKey } };
    case 'CLAIM_RESTORE': return { subjectId, payload: { sourceProposalId: integer(p.sourceProposalId, 'Approved claim', 1, Number.MAX_SAFE_INTEGER) } };
    case 'POLICY': return { subjectId, payload: { cancellationWindowHours: p.cancellationWindowHours == null ? null : integer(p.cancellationWindowHours, 'Cancellation window', 0, 720),
      cancellationFeeCents: p.cancellationFeeCents == null ? null : integer(p.cancellationFeeCents, 'Cancellation fee', 0, 10000000) } };
  }
}

export async function proposeServiceFact(db, input, actor) {
  const { subjectId, payload } = validateProposal(input);
  const sourceNote = string(input.sourceNote, 'Source note', 1000, false) || null;
  if (input.kind === 'CLAIM' && !sourceNote) throw bad('A source or owner attestation is required for a claim.');
  if (input.kind.endsWith('_RESTORE') && !sourceNote) throw bad('A fresh source or owner attestation is required to restore an approved fact.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (subjectId) {
      const table = input.kind === 'THERAPIST_ELIGIBILITY' ? 'therapists' : 'services';
      const [[subject]] = await connection.query(`SELECT id FROM ${table} WHERE id=?`, [subjectId]);
      if (!subject) throw new HttpError(404, 'NOT_FOUND', 'Subject not found.');
    }
    const [created] = await connection.execute(`INSERT INTO service_fact_proposals
      (kind,subject_id,payload_json,source_note,proposer_id) VALUES (?,?,?,?,?)`,
      [input.kind, subjectId, JSON.stringify(payload), sourceNote, actor.id]);
    await recordAdminAudit(connection, { actor, action: 'SERVICE_FACT_PROPOSED', subjectType: 'SERVICE_FACT', subjectId: created.insertId,
      details: { kind: input.kind, subjectId } });
    await connection.commit();
    return { id: created.insertId, status: 'PENDING_REVIEW', kind: input.kind };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function adminServiceFacts(db) {
  const projection = await publicServiceFacts(db);
  const [proposals] = await db.query(`SELECT p.id,p.kind,p.subject_id,p.payload_json,p.source_note,p.status,p.proposer_id,
    p.reviewer_id,p.review_reason,p.created_at,p.reviewed_at,p.published_revision,u.email AS proposer_email
    FROM service_fact_proposals p JOIN admin_users u ON u.id=p.proposer_id ORDER BY p.id DESC LIMIT 200`);
  return { ...projection, proposals: proposals.map(row => ({ id: row.id, kind: row.kind, subjectId: row.subject_id,
    payload: typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json,
    sourceNote: row.source_note, status: row.status, proposerId: row.proposer_id, proposerEmail: row.proposer_email,
    reviewerId: row.reviewer_id, reviewReason: row.review_reason, createdAt: row.created_at,
    reviewedAt: row.reviewed_at, publishedRevision: row.published_revision })) };
}

export async function previewServiceFact(db, id) {
  const [[proposal]] = await db.execute('SELECT id,kind,subject_id,payload_json,status FROM service_fact_proposals WHERE id=?', [id]);
  if (!proposal) throw new HttpError(404,'NOT_FOUND','Proposal not found.');
  if (proposal.status !== 'PENDING_REVIEW') throw new HttpError(409,'ALREADY_REVIEWED','Preview the current published facts for an already-reviewed proposal.');
  const projection = await publicServiceFacts(db);
  const p = typeof proposal.payload_json === 'string' ? JSON.parse(proposal.payload_json) : proposal.payload_json;
  const warnings = [];
  const service = projection.services.find(row => Number(row.id) === Number(proposal.subject_id));
  const previewOffer = payload => ({ id:null,version:null,
    price:{kind:payload.priceOnRequest ? 'on_request':'amount',currency:payload.currency || 'ZAR',
      amountCents:payload.priceOnRequest ? null : payload.amountCents},
    cupCountText:payload.cupCountText || null,eligibilityText:payload.eligibilityText || null,
    includedMassageMinutes:payload.includedMassageMinutes ?? null,
    effectiveFrom:payload.effectiveFrom || null,effectiveTo:payload.effectiveTo || null });
  const approvedSource = async (sourceId,kind) => {
    const [[source]] = await db.execute("SELECT kind,subject_id,payload_json FROM service_fact_proposals WHERE id=? AND status='APPROVED'",[sourceId]);
    if (!source || source.kind !== kind) throw new HttpError(409,'RESTORE_INVALID','The selected approved source is no longer available.');
    return { subjectId:source.subject_id,payload:typeof source.payload_json==='string' ? JSON.parse(source.payload_json):source.payload_json };
  };
  if (proposal.kind === 'SERVICE_NAME') {
    if (service) service.name=p.name; else warnings.push('This service is currently inactive; its proposed name will appear after activation.');
  }
  if (proposal.kind === 'SERVICE_ACTIVE') {
    if (!p.active) projection.services=projection.services.filter(row=>Number(row.id)!==Number(proposal.subject_id));
    else if (!service) {
      const [[row]]=await db.execute('SELECT id,public_key,name,duration_minutes,buffer_minutes FROM services WHERE id=?',[proposal.subject_id]);
      if (row) {
        const businessDate=southAfricaDate();
        const [[offer]]=await db.execute(`SELECT * FROM service_offers WHERE service_id=? AND active=1
          AND (effective_from IS NULL OR effective_from<=?) AND (effective_to IS NULL OR effective_to>=?)
          ORDER BY version DESC LIMIT 1`,[row.id,businessDate,businessDate]);
        const therapists=await eligibleTherapists(db,row.id);
        projection.services.push({id:row.id,publicKey:row.public_key || `service-${row.id}`,name:row.name,
          durationMinutes:row.duration_minutes,bufferMinutes:row.buffer_minutes,active:true,
          offer:offerModel(offer),therapists:therapists.map(t=>({id:t.id,name:t.name,preferenceLabel:t.preference_label}))});
        if (!offer || !therapists.length) warnings.push('Activation cannot be approved until a current offer and active eligible therapist exist.');
      }
    }
  }
  if (proposal.kind === 'OFFER' && service) service.offer=previewOffer(p);
  if (proposal.kind === 'OFFER_WITHDRAW' && service) {
    if (Number(service.offer?.id)!==Number(p.offerId)) warnings.push('The selected offer is no longer current.');
    service.offer=null;
  }
  if (proposal.kind === 'OFFER_RESTORE' && service) {
    const source=await approvedSource(p.sourceProposalId,'OFFER');
    if (Number(source.subjectId)!==Number(proposal.subject_id)) throw new HttpError(409,'RESTORE_INVALID','The selected offer belongs to another service.');
    service.offer=previewOffer(source.payload);
  }
  if (proposal.kind === 'THERAPIST_ELIGIBILITY') {
    const target=projection.services.find(row=>Number(row.id)===Number(p.serviceId));
    if (target) {
      target.therapists=target.therapists.filter(row=>Number(row.id)!==Number(proposal.subject_id));
      if (p.eligible) {
        const [[therapist]]=await db.execute('SELECT id,name,active FROM therapists WHERE id=?',[proposal.subject_id]);
        if (therapist?.active) target.therapists.push({id:therapist.id,name:therapist.name,preferenceLabel:p.preferenceLabel});
        else warnings.push('The therapist is inactive, so this choice cannot become bookable yet.');
      }
    }
  }
  if (proposal.kind === 'CLAIM') projection.claims[p.slotKey]=p.text;
  if (proposal.kind === 'CLAIM_WITHDRAW') delete projection.claims[p.slotKey];
  if (proposal.kind === 'CLAIM_RESTORE') {
    const source=await approvedSource(p.sourceProposalId,'CLAIM');
    projection.claims[source.payload.slotKey]=source.payload.text;
  }
  if (proposal.kind === 'POLICY') projection.policy={confirmation:'request_until_confirmed',
    cancellationWindowHours:p.cancellationWindowHours,cancellationFeeCents:p.cancellationFeeCents};
  projection.missing={offers:projection.services.filter(row=>!row.offer).map(row=>row.id),
    therapistEligibility:projection.services.filter(row=>!row.therapists.length).map(row=>row.id),
    policy:proposal.kind==='POLICY' ? false : projection.missing.policy};
  projection.preview=true;
  projection.notBookable=true;
  return {schemaVersion:1,baseRevision:projection.revision,
    proposal:{id:proposal.id,kind:proposal.kind,status:proposal.status,subjectId:proposal.subject_id},
    projection,affectedSurfaces:['home','treatments','information','booking'],warnings};
}

export async function reviewServiceFact(db, id, input, actor, decision) {
  if (actor.role !== 'SUPER_ADMIN') throw denied();
  const reason = string(input?.reason, 'Review reason', 1000);
  const connection = await db.getConnection();
  let locked = false, inTransaction = false;
  try {
    await acquireScheduleLock(connection); locked = true;
    await connection.beginTransaction(); inTransaction = true;
    if (decision === 'APPROVED') await lockContentSourceReview(connection);
    const [rows] = await connection.execute('SELECT * FROM service_fact_proposals WHERE id=? FOR UPDATE', [id]);
    const proposal = rows[0];
    if (!proposal) throw new HttpError(404, 'NOT_FOUND', 'Proposal not found.');
    if (proposal.status !== 'PENDING_REVIEW') throw new HttpError(409, 'ALREADY_REVIEWED', 'This proposal has already been reviewed.');
    if (Number(proposal.proposer_id) === Number(actor.id)) throw denied();
    if (decision === 'APPROVED') {
      const current=(await currentRevision(connection)).revision;
      if (!Number.isSafeInteger(Number(input?.expectedRevision)) || Number(input.expectedRevision)!==current)
        throw new HttpError(409,'PREVIEW_STALE','Public treatment facts changed after this preview. Refresh and review again.',{currentRevision:current});
    }
    const p = typeof proposal.payload_json === 'string' ? JSON.parse(proposal.payload_json) : proposal.payload_json;
    if (decision === 'APPROVED') {
      let impactServiceId = null;
      if (['SERVICE_NAME','SERVICE_ACTIVE','OFFER','OFFER_WITHDRAW','OFFER_RESTORE'].includes(proposal.kind)) impactServiceId = proposal.subject_id;
      if (proposal.kind === 'THERAPIST_ELIGIBILITY' && !p.eligible) impactServiceId = p.serviceId;
      if (impactServiceId) {
        const [future] = await connection.execute(`SELECT id,reference,therapist_id,booking_date,start_minute FROM bookings
          WHERE service_id=? AND status IN ('REQUESTED','CONFIRMED') AND booking_date>=?
          ORDER BY booking_date,start_minute,id FOR UPDATE`, [impactServiceId,southAfricaDate()]);
        const affected = proposal.kind === 'THERAPIST_ELIGIBILITY'
          ? future.filter(row => Number(row.therapist_id) === Number(proposal.subject_id)) : future;
        if (affected.length) {
          const affectedBookings = affected.map(row => ({ id: row.id, reference: row.reference,
            date: row.booking_date, time: `${String(Math.floor(row.start_minute/60)).padStart(2,'0')}:${String(row.start_minute%60).padStart(2,'0')}` }));
          if ((proposal.kind === 'THERAPIST_ELIGIBILITY' && !p.eligible)
            || (proposal.kind === 'SERVICE_ACTIVE' && !p.active))
            throw new HttpError(409,'CAPABILITY_CONFLICT',
              'Reschedule or cancel these future appointments before withdrawing this treatment or therapist capability.',{affectedBookings});
          const ids = new Set(affected.map(row => Number(row.id)));
          const reviewed = input.reviewedBookingIds;
          if (!Array.isArray(reviewed) || reviewed.length !== ids.size || new Set(reviewed).size !== ids.size
            || reviewed.some(value => !Number.isSafeInteger(value) || !ids.has(value))) {
            throw new HttpError(409,'REVIEW_REQUIRED','Review each affected future appointment before publishing.',{affectedBookings});
          }
          if (!input.resolutionActions || affected.some(row => !['honor_existing','contacted'].includes(input.resolutionActions[row.id]))) {
            throw new HttpError(409,'RESOLUTION_REQUIRED','Record whether each appointment keeps its submitted terms or the client was contacted.',{affectedBookings});
          }
          for (const row of affected) await connection.execute(`INSERT INTO booking_impact_actions
            (source_type,source_id,booking_id,booking_reference,action,actor_id) VALUES (?,?,?,?,?,?)`,
            ['SERVICE_FACT',id,row.id,row.reference,input.resolutionActions[row.id],actor.id]);
        }
      }
      if (proposal.kind === 'SERVICE_ACTIVE' && p.active) {
        const businessDate=southAfricaDate();
        const [[approvedOffer]] = await connection.execute(`SELECT COUNT(*) AS n FROM service_offers WHERE service_id=? AND active=1
          AND (effective_from IS NULL OR effective_from<=?)
          AND (effective_to IS NULL OR effective_to>=?)`, [proposal.subject_id,businessDate,businessDate]);
        const [[approvedEligibility]] = await connection.execute(`SELECT COUNT(*) AS n FROM therapist_service_eligibility e
          JOIN therapists t ON t.id=e.therapist_id WHERE e.service_id=? AND t.active=1`, [proposal.subject_id]);
        if (!Number(approvedOffer.n) || !Number(approvedEligibility.n)) throw new HttpError(409,'PROFILE_INCOMPLETE','Approve a current offer and therapist eligibility before activating this treatment.');
      }
      if (proposal.kind === 'SERVICE_ACTIVE' && !p.active) {
        const [[live]] = await connection.execute("SELECT setting_value FROM site_settings WHERE setting_key='booking_enabled'");
        if (live && JSON.parse(live.setting_value) === true) {
          const [[other]] = await connection.execute('SELECT COUNT(*) AS n FROM services WHERE active=1 AND id<>?', [proposal.subject_id]);
          if (!Number(other.n)) throw new HttpError(409,'LAST_ACTIVE_SERVICE','Disable live booking before deactivating the last treatment.');
        }
      }
      if (proposal.kind === 'SERVICE_NAME') await connection.execute('UPDATE services SET name=? WHERE id=?', [p.name, proposal.subject_id]);
      if (proposal.kind === 'SERVICE_ACTIVE') await connection.execute('UPDATE services SET active=? WHERE id=?', [p.active ? 1 : 0, proposal.subject_id]);
      let offerPayload = proposal.kind === 'OFFER' ? p : null;
      if (proposal.kind === 'OFFER_RESTORE') {
        const [[source]] = await connection.execute(`SELECT kind,subject_id,payload_json FROM service_fact_proposals
          WHERE id=? AND status='APPROVED'`,[p.sourceProposalId]);
        if (!source || source.kind !== 'OFFER' || Number(source.subject_id) !== Number(proposal.subject_id))
          throw new HttpError(409,'RESTORE_INVALID','The selected approved offer cannot be restored.');
        offerPayload = typeof source.payload_json === 'string' ? JSON.parse(source.payload_json) : source.payload_json;
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date());
        if ((offerPayload.effectiveFrom && offerPayload.effectiveFrom > today)
          || (offerPayload.effectiveTo && offerPayload.effectiveTo < today))
          throw new HttpError(409,'RESTORE_INVALID','This offer is outside its approved effective dates. Propose current terms instead.');
      }
      if (offerPayload) {
        assertCurrentFactDates(offerPayload, 'offer');
        const [[version]] = await connection.execute('SELECT COALESCE(MAX(version),0)+1 AS n FROM service_offers WHERE service_id=?', [proposal.subject_id]);
        await connection.execute(`INSERT INTO service_offers (service_id,version,price_on_request,amount_cents,currency,cup_count_text,
          eligibility_text,included_massage_minutes,effective_from,effective_to,proposal_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          [proposal.subject_id, version.n, offerPayload.priceOnRequest ? 1 : 0, offerPayload.amountCents, offerPayload.currency, offerPayload.cupCountText,
            offerPayload.eligibilityText, offerPayload.includedMassageMinutes, offerPayload.effectiveFrom, offerPayload.effectiveTo, id]);
        await connection.execute('UPDATE service_offers SET active=0 WHERE service_id=? AND proposal_id<>?', [proposal.subject_id,id]);
      }
      if (proposal.kind === 'OFFER_WITHDRAW') {
        const [withdrawn] = await connection.execute('UPDATE service_offers SET active=0 WHERE id=? AND service_id=? AND active=1',
          [p.offerId,proposal.subject_id]);
        if (!withdrawn.affectedRows) throw new HttpError(409,'OFFER_STALE','The offer is no longer current.');
      }
      if (proposal.kind === 'THERAPIST_ELIGIBILITY') {
        if (p.eligible) await connection.execute(`INSERT INTO therapist_service_eligibility
          (therapist_id,service_id,approved_proposal_id,preference_label) VALUES (?,?,?,?)
          ON DUPLICATE KEY UPDATE approved_proposal_id=VALUES(approved_proposal_id),preference_label=VALUES(preference_label)`,
          [proposal.subject_id,p.serviceId,id,p.preferenceLabel]);
        else await connection.execute('DELETE FROM therapist_service_eligibility WHERE therapist_id=? AND service_id=?', [proposal.subject_id,p.serviceId]);
      }
      let claimPayload = proposal.kind === 'CLAIM' ? p : null;
      if (proposal.kind === 'CLAIM_RESTORE') {
        const [[source]] = await connection.execute(`SELECT kind,payload_json FROM service_fact_proposals
          WHERE id=? AND status='APPROVED'`,[p.sourceProposalId]);
        if (!source || source.kind !== 'CLAIM') throw new HttpError(409,'RESTORE_INVALID','The selected approved claim cannot be restored.');
        claimPayload = typeof source.payload_json === 'string' ? JSON.parse(source.payload_json) : source.payload_json;
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date());
        if ((claimPayload.effectiveFrom && claimPayload.effectiveFrom > today)
          || (claimPayload.effectiveTo && claimPayload.effectiveTo < today))
          throw new HttpError(409,'RESTORE_INVALID','This claim is outside its approved effective dates. Propose current wording and source instead.');
      }
      if (claimPayload) assertCurrentFactDates(claimPayload, 'claim');
      if (claimPayload) await connection.execute(`INSERT INTO published_fact_text
        (slot_key,claim_type,fact_text,proposal_id,effective_from,effective_to) VALUES (?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE claim_type=VALUES(claim_type),fact_text=VALUES(fact_text),proposal_id=VALUES(proposal_id),
        effective_from=VALUES(effective_from),effective_to=VALUES(effective_to)`,
        [claimPayload.slotKey,claimPayload.claimType,claimPayload.text,id,claimPayload.effectiveFrom,claimPayload.effectiveTo]);
      if (proposal.kind === 'CLAIM_WITHDRAW') {
        const [withdrawn] = await connection.execute('DELETE FROM published_fact_text WHERE slot_key=?',[p.slotKey]);
        if (!withdrawn.affectedRows) throw new HttpError(409,'CLAIM_STALE','The claim is no longer current.');
      }
      if (proposal.kind === 'POLICY') await connection.execute(`UPDATE published_policy SET
        cancellation_window_hours=?,cancellation_fee_cents=?,proposal_id=? WHERE id=1`,
        [p.cancellationWindowHours,p.cancellationFeeCents,id]);
    }
    const revision = decision === 'APPROVED' ? await bumpRevision(connection) : (await currentRevision(connection)).revision;
    await connection.execute(`UPDATE service_fact_proposals SET status=?,reviewer_id=?,review_reason=?,
      reviewed_at=UTC_TIMESTAMP(),published_revision=? WHERE id=?`, [decision,actor.id,reason,decision === 'APPROVED' ? revision : null,id]);
    await recordAdminAudit(connection, { actor, action: `SERVICE_FACT_${decision}`, subjectType: 'SERVICE_FACT', subjectId: id,
      details: { kind: proposal.kind, subjectId: proposal.subject_id, revision, reason } });
    await connection.commit(); inTransaction = false;
    return { id, status: decision, revision };
  } catch (error) { if (inTransaction) await connection.rollback(); throw error; }
  finally { if (locked) await releaseScheduleLock(connection); connection.release(); }
}
