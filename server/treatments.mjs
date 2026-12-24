// One-step treatment editing for admins. Every public change still goes through the service-facts
// record, so its history, booking checks and restore options keep working.
import { HttpError, bad, integer, string } from './api-utils.mjs';
import { updateServiceSchedule } from './booking-admin.mjs';
import { recordAdminAudit } from './operations.mjs';
import { currentRevision, proposeServiceFact, reviewServiceFact } from './service-facts.mjs';

export async function listTreatments(db) {
  const [services] = await db.query('SELECT id,name,duration_minutes,buffer_minutes,active FROM services ORDER BY active DESC,sort_order,id');
  const [offers] = await db.query('SELECT * FROM service_offers WHERE active=1 ORDER BY version DESC');
  const [eligible] = await db.query('SELECT therapist_id,service_id FROM therapist_service_eligibility');
  const [therapists] = await db.query('SELECT id,name FROM therapists WHERE active=1 ORDER BY sort_order,id');
  return { therapists, treatments: services.map(row => {
    const offer = offers.find(item => item.service_id === row.id);
    return { id: row.id, name: row.name, durationMinutes: row.duration_minutes, bufferMinutes: row.buffer_minutes, offered: Boolean(row.active),
      hasOffer: Boolean(offer), priceCents: offer && !offer.price_on_request ? Number(offer.amount_cents) : null,
      therapistIds: eligible.filter(item => item.service_id === row.id).map(item => item.therapist_id) };
  }) };
}

async function publish(db, input, actor) {
  const proposal = await proposeServiceFact(db, input, actor);
  const review = { reason: 'Saved by an admin on the Treatments page.' };
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await reviewServiceFact(db, proposal.id, { ...review, expectedRevision: (await currentRevision(db)).revision }, actor, 'APPROVED');
    } catch (error) {
      const booked = error.details?.affectedBookings;
      if (attempt < 3 && error.code === 'PREVIEW_STALE') continue;
      if (attempt < 3 && error.code === 'REVIEW_REQUIRED' && booked) {
        // Existing appointments keep the terms they were booked under.
        review.reviewedBookingIds = booked.map(row => Number(row.id));
        review.resolutionActions = Object.fromEntries(booked.map(row => [row.id, 'honor_existing']));
        continue;
      }
      await reviewServiceFact(db, proposal.id, { reason: 'The change could not be published.' }, actor, 'REJECTED').catch(() => {});
      if (error.code === 'CAPABILITY_CONFLICT') throw new HttpError(409, error.code,
        `${booked.length === 1 ? 'An upcoming appointment uses' : `${booked.length} upcoming appointments use`} this (${booked.slice(0, 3).map(row => row.reference).join(', ')}${booked.length > 3 ? '…' : ''}). Move or cancel ${booked.length === 1 ? 'it' : 'them'} in Appointments first.`, error.details);
      throw error;
    }
  }
}

function readInput(input, therapists) {
  const quarter = (value, label, min, max) => {
    const minutes = integer(value, label, min, max);
    if (minutes % 15) throw bad(`${label} must be in steps of 15 minutes.`);
    return minutes;
  };
  const priceCents = input.priceCents == null ? null : integer(input.priceCents, 'Price', 100, 10000000);
  const known = new Set(therapists.map(row => row.id));
  const therapistIds = [...new Set(Array.isArray(input.therapistIds) ? input.therapistIds : [])];
  if (therapistIds.some(id => !known.has(id))) throw bad('Choose a therapist from the list.');
  if (!therapistIds.length) throw bad('Choose at least one therapist who gives this treatment.');
  return { name: string(input.name, 'Treatment name', 140), durationMinutes: quarter(input.durationMinutes, 'Session length', 15, 240),
    bufferMinutes: quarter(input.bufferMinutes, 'Gap after session', 0, 180), priceCents, therapistIds };
}

/** Adds a treatment (id null) or saves changes to one, and leaves it offered on the website. */
export async function saveTreatment(db, id, input, actor) {
  const { treatments, therapists } = await listTreatments(db);
  const next = readInput(input, therapists);
  if (treatments.some(row => row.id !== id && row.name.toLowerCase() === next.name.toLowerCase())) {
    throw new HttpError(409, 'TREATMENT_EXISTS', `“${next.name}” already exists. Edit that one, or choose another name.`);
  }
  let current = treatments.find(row => row.id === id);
  if (id && !current) throw new HttpError(404, 'NOT_FOUND', 'Treatment not found.');
  if (!id) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [created] = await connection.execute('INSERT INTO services (name,duration_minutes,buffer_minutes,active,sort_order) SELECT ?,?,?,0,COALESCE(MAX(sort_order),0)+1 FROM services AS existing',
        [next.name, next.durationMinutes, next.bufferMinutes]);
      await connection.execute('UPDATE services SET public_key=? WHERE id=?', [`service-${created.insertId}`, created.insertId]);
      await recordAdminAudit(connection, { actor, action: 'SERVICE_CREATED', subjectType: 'SERVICE', subjectId: created.insertId, details: { changedFields: ['name', 'durationMinutes', 'bufferMinutes'] } });
      await connection.commit();
      current = { ...next, id: created.insertId, offered: false, hasOffer: false, therapistIds: [] };
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }
  const subjectId = current.id;
  if (next.durationMinutes !== current.durationMinutes || next.bufferMinutes !== current.bufferMinutes) {
    try { await updateServiceSchedule(db, subjectId, { durationMinutes: next.durationMinutes, bufferMinutes: next.bufferMinutes }, actor); }
    catch (error) {
      if (error.code !== 'REVIEW_REQUIRED') throw error;
      throw new HttpError(409, 'TREATMENT_BOOKED', 'People have already booked this length. Change it in Booking setup, where you decide what happens to each appointment.', error.details);
    }
  }
  if (next.name !== current.name) await publish(db, { kind: 'SERVICE_NAME', subjectId, payload: { name: next.name } }, actor);
  if (!current.hasOffer || next.priceCents !== current.priceCents) {
    const [[offer]] = await db.execute('SELECT * FROM service_offers WHERE service_id=? AND active=1 ORDER BY version DESC LIMIT 1', [subjectId]);
    await publish(db, { kind: 'OFFER', subjectId, payload: { priceOnRequest: next.priceCents === null, amountCents: next.priceCents,
      cupCountText: offer?.cup_count_text ?? '', eligibilityText: offer?.eligibility_text ?? '', includedMassageMinutes: offer?.included_massage_minutes ?? null } }, actor);
  }
  const setTherapist = (therapistId, eligible) => publish(db, { kind: 'THERAPIST_ELIGIBILITY', subjectId: therapistId, payload: { serviceId: subjectId, eligible } }, actor);
  for (const therapistId of next.therapistIds) if (!current.therapistIds.includes(therapistId)) await setTherapist(therapistId, true);
  for (const therapistId of current.therapistIds) if (!next.therapistIds.includes(therapistId)) await setTherapist(therapistId, false);
  if (!current.offered) await publish(db, { kind: 'SERVICE_ACTIVE', subjectId, payload: { active: true } }, actor);
  return { id: subjectId, ...await listTreatments(db) };
}

/** Takes a treatment off the website. It stays in the CMS so it can be put back. */
export async function removeTreatment(db, id, actor) {
  const current = (await listTreatments(db)).treatments.find(row => row.id === id);
  if (!current) throw new HttpError(404, 'NOT_FOUND', 'Treatment not found.');
  if (current.offered) await publish(db, { kind: 'SERVICE_ACTIVE', subjectId: id, payload: { active: false } }, actor);
  return { id, ...await listTreatments(db) };
}
