import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { statements } from '../migrations/001-init.mjs';
import { ensureOperationsSchema } from '../operations.mjs';
import { ensureContentCmsSchema } from '../content-cms.mjs';
import { ensureBookingCapacitySchema } from '../booking-capacity.mjs';
import { assertRevision, bumpRevision, currentRevision, ensureServiceFactsSchema, previewServiceFact, publicServiceFacts, proposeServiceFact, reviewServiceFact, selectedOffer } from '../service-facts.mjs';
import { availability, createBooking } from '../public-api.mjs';
import { mailFor } from '../notifications.mjs';
import { updateServiceSchedule } from '../booking-admin.mjs';
import { ensureTherapistCalendarSchema, saveTherapistCalendar } from '../therapist-calendar.mjs';

const password = process.env.TEST_DB_PASSWORD;
const host = process.env.TEST_DB_HOST || '127.0.0.1';
const port = Number(process.env.TEST_DB_PORT || 33309);
if (!password || !['127.0.0.1','localhost'].includes(host)) throw new Error('Use the isolated local MySQL runtime.');
const database = `casa_facts_${randomUUID().replaceAll('-', '').slice(0,12)}`;
const root = await mysql.createConnection({ host,port,user:'root',password });
await root.query(`CREATE DATABASE \`${database}\``);
const db = mysql.createPool({ host,port,database,user:'root',password,connectionLimit:3,dateStrings:true });
try {
  for (const sql of statements) await db.query(sql);
  await db.execute("INSERT INTO schema_migrations (version) VALUES ('001-init')");
  await db.execute("INSERT INTO services (id,name,duration_minutes,buffer_minutes) VALUES (1,'Synthetic wet care',75,60)");
  await db.execute("INSERT INTO therapists (id,name) VALUES (1,'Synthetic clinician')");
  await db.execute("INSERT INTO admin_users (id,email,password_hash,display_name,role) VALUES (1,'staff@example.test','test','Staff','STAFF'),(2,'owner@example.test','test','Owner','SUPER_ADMIN')");
  const c = await db.getConnection();
  try { await ensureOperationsSchema(c); await ensureServiceFactsSchema(c); await ensureTherapistCalendarSchema(c); await ensureContentCmsSchema(c); await ensureBookingCapacitySchema(c); } finally { c.release(); }
  await db.execute('UPDATE booking_capacity SET capacity_rooms=2,capacity_revision=1 WHERE id=1');
  let facts = await publicServiceFacts(db);
  assert.equal(facts.revision,1);
  assert.equal(facts.services[0].publicKey,'service-1');
  assert.equal(facts.services[0].offer,null);
  assert.deepEqual(facts.services[0].therapists,[]);
  assert.deepEqual(facts.claims,{});
  const staff = {id:1,email:'staff@example.test',role:'STAFF'};
  const owner = {id:2,email:'owner@example.test',role:'SUPER_ADMIN'};
  const approve=async (id,payload)=>reviewServiceFact(db,id,{...payload,expectedRevision:(await currentRevision(db)).revision},owner,'APPROVED');
  const proposal = await proposeServiceFact(db,{kind:'SERVICE_NAME',subjectId:1,payload:{name:'Synthetic approved care'}},staff);
  const staged=await previewServiceFact(db,proposal.id);
  assert.equal(staged.projection.preview,true);
  assert.equal(staged.projection.notBookable,true);
  assert.equal(staged.projection.services[0].name,'Synthetic approved care');
  assert.deepEqual(staged.affectedSurfaces,['home','treatments','information','booking']);
  facts = await publicServiceFacts(db);
  assert.equal(facts.services[0].name,'Synthetic wet care');
  await assert.rejects(reviewServiceFact(db,proposal.id,{reason:'self'},staff,'APPROVED'),e=>e.code==='FORBIDDEN');
  await bumpRevision(db); // Synthetic intervening publication after the private preview.
  await assert.rejects(reviewServiceFact(db,proposal.id,{reason:'stale preview',expectedRevision:staged.baseRevision},owner,'APPROVED'),
    e=>e.code==='PREVIEW_STALE' && e.details.currentRevision===2);
  const approved = await approve(proposal.id,{reason:'Synthetic fixture review'});
  assert.equal(approved.revision,3);
  facts = await publicServiceFacts(db);
  assert.equal(facts.services[0].name,'Synthetic approved care');
  assertRevision(facts.revision,3);
  assert.throws(()=>assertRevision(facts.revision,1),e=>e.code==='PUBLIC_FACTS_STALE');
  const offer = await proposeServiceFact(db,{kind:'OFFER',subjectId:1,payload:{priceOnRequest:false,amountCents:42000,cupCountText:'Synthetic 4 cups',includedMassageMinutes:10}},staff);
  const southToday = new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const tomorrow = new Date(Date.parse(`${southToday}T00:00:00.000Z`)+86400000).toISOString().slice(0,10);
  await assert.rejects(proposeServiceFact(db,{kind:'OFFER',subjectId:1,payload:{priceOnRequest:false,amountCents:43000,effectiveFrom:tomorrow}},staff),
    /Future-dated offers are not supported yet/);
  await assert.rejects(proposeServiceFact(db,{kind:'OFFER',subjectId:1,payload:{priceOnRequest:false,amountCents:43000,effectiveFrom:'2026-02-30'}},staff),
    /valid effective start date/);
  await approve(offer.id,{reason:'Synthetic amount approved'});
  facts = await publicServiceFacts(db);
  assert.equal(facts.services[0].offer.price.amountCents,42000);
  assert.equal(facts.services[0].offer.includedMassageMinutes,10);
  const [legacyFutureOffer] = await db.execute(`INSERT INTO service_fact_proposals
    (kind,subject_id,payload_json,source_note,proposer_id) VALUES ('OFFER',?,?,?,?)`,
    [1,JSON.stringify({priceOnRequest:false,amountCents:43000,currency:'ZAR',cupCountText:null,eligibilityText:null,
      includedMassageMinutes:null,effectiveFrom:tomorrow,effectiveTo:null}),'Synthetic legacy pending offer',staff.id]);
  await assert.rejects(approve(legacyFutureOffer.insertId,{reason:'Legacy future offer must wait'}),
    error=>error.code==='EFFECTIVE_DATE_NOT_CURRENT');
  assert.equal((await publicServiceFacts(db)).services[0].offer.price.amountCents,42000,
    'Approval of a legacy future offer must not hide the current amount');
  const therapist = await proposeServiceFact(db,{kind:'THERAPIST_ELIGIBILITY',subjectId:1,payload:{serviceId:1,eligible:true,preferenceLabel:'Synthetic preference'}},staff);
  await approve(therapist.id,{reason:'Synthetic eligibility approved'});
  facts = await publicServiceFacts(db);
  assert.equal(facts.services[0].therapists[0].preferenceLabel,'Synthetic preference');
  const claim = await proposeServiceFact(db,{kind:'CLAIM',payload:{slotKey:'synthetic_care',claimType:'MEDICAL',text:'Synthetic claim'},sourceNote:'Synthetic owner source'},staff);
  await approve(claim.id,{reason:'Synthetic distinct review'});
  facts = await publicServiceFacts(db);
  assert.equal(facts.claims.synthetic_care,'Synthetic claim');
  await assert.rejects(proposeServiceFact(db,{kind:'CLAIM',payload:{slotKey:'synthetic_care',claimType:'MEDICAL',
    text:'Synthetic future claim',effectiveFrom:tomorrow},sourceNote:'Synthetic future source'},staff),
    /Future-dated claims are not supported yet/);
  await assert.rejects(proposeServiceFact(db,{kind:'CLAIM',payload:{slotKey:'synthetic_care',claimType:'MEDICAL',
    text:'Synthetic invalid date',effectiveFrom:'2026-02-30'},sourceNote:'Synthetic invalid source'},staff),
    /valid effective start date/);
  const [legacyFutureClaim] = await db.execute(`INSERT INTO service_fact_proposals
    (kind,subject_id,payload_json,source_note,proposer_id) VALUES ('CLAIM',NULL,?,?,?)`,
    [JSON.stringify({slotKey:'synthetic_care',claimType:'MEDICAL',text:'Synthetic future claim',
      effectiveFrom:tomorrow,effectiveTo:null}),'Synthetic legacy pending claim',staff.id]);
  await assert.rejects(approve(legacyFutureClaim.insertId,{reason:'Legacy future claim must wait'}),
    error=>error.code==='EFFECTIVE_DATE_NOT_CURRENT');
  assert.equal((await publicServiceFacts(db)).claims.synthetic_care,'Synthetic claim',
    'Approval of a legacy future claim must not hide current reviewed copy');
  const currentOffer = facts.services[0].offer;
  await db.execute('UPDATE service_offers SET effective_to=DATE_SUB(CURRENT_DATE(),INTERVAL 1 DAY) WHERE id=?',[currentOffer.id]);
  assert.equal((await publicServiceFacts(db)).services[0].offer,null,'Expired amount must disappear from public projection');
  assert.equal(await selectedOffer(db,1,currentOffer.id,currentOffer.version),null,'Booking submit helper must reject expired offer');
  await db.execute('UPDATE service_offers SET effective_to=NULL WHERE id=?',[currentOffer.id]);
  facts = await publicServiceFacts(db);
  const publishedOfferId = facts.services[0].offer.id;
  const withdrawOffer = await proposeServiceFact(db,{kind:'OFFER_WITHDRAW',subjectId:1,payload:{offerId:publishedOfferId}},staff);
  await approve(withdrawOffer.id,{reason:'Synthetic withdrawal'});
  assert.equal((await publicServiceFacts(db)).services[0].offer,null);
  const restoreOffer = await proposeServiceFact(db,{kind:'OFFER_RESTORE',subjectId:1,payload:{sourceProposalId:offer.id},sourceNote:'Synthetic current owner attestation'},staff);
  await approve(restoreOffer.id,{reason:'Synthetic restored after review'});
  assert.equal((await publicServiceFacts(db)).services[0].offer.price.amountCents,42000);
  const withdrawClaim = await proposeServiceFact(db,{kind:'CLAIM_WITHDRAW',payload:{slotKey:'synthetic_care'}},staff);
  await approve(withdrawClaim.id,{reason:'Synthetic withdrawal'});
  assert.equal((await publicServiceFacts(db)).claims.synthetic_care,undefined);
  const restoreClaim = await proposeServiceFact(db,{kind:'CLAIM_RESTORE',payload:{sourceProposalId:claim.id},sourceNote:'Synthetic current owner attestation'},staff);
  await approve(restoreClaim.id,{reason:'Synthetic restored after review'});
  facts = await publicServiceFacts(db);
  assert.equal(facts.claims.synthetic_care,'Synthetic claim');
  const [audits] = await db.query("SELECT action FROM admin_audit_events WHERE subject_type='SERVICE_FACT' ORDER BY id");
  assert.equal(audits.length,16);
  const [booked] = await db.execute(`INSERT INTO bookings
    (reference,customer_name,customer_phone,customer_email,service_id,service_name,therapist_id,therapist_name,booking_date,start_minute,end_minute,submitted_fact_snapshot_json)
    VALUES ('CHB-SYNTHETIC','Synthetic Guest','0712345678','synthetic@example.test',1,'Synthetic approved care',1,'Synthetic clinician',DATE_ADD(CURRENT_DATE(),INTERVAL 7 DAY),540,675,?)`,
    [JSON.stringify({legacyUnknown:false,serviceName:'Synthetic approved care',amountCents:42000,publicFactsRevision:facts.revision})]);
  for (let slotIndex = 36; slotIndex < 45; slotIndex++) {
    await db.execute('INSERT INTO booking_slots (therapist_id,booking_date,slot_index,booking_id) VALUES (1,DATE_ADD(CURRENT_DATE(),INTERVAL 7 DAY),?,?)',[slotIndex,booked.insertId]);
  }
  await db.execute("UPDATE bookings SET status='CONFIRMED' WHERE id=?",[booked.insertId]);
  const hours=Object.fromEntries(Array.from({length:7},(_,day)=>[day,[['08:00','18:00']]]));
  await db.execute("INSERT INTO site_settings (setting_key,setting_value) VALUES ('opening_hours',?)",[JSON.stringify(hours)]);
  await saveTherapistCalendar(db,1,{expectedRevision:0,weeklyHours:hours,overrides:[]},staff);
  await assert.rejects(updateServiceSchedule(db,1,{durationMinutes:90},staff),error=>error.code==='REVIEW_REQUIRED');
  await assert.rejects(updateServiceSchedule(db,1,{durationMinutes:90,reviewedBookingIds:[booked.insertId]},staff),error=>error.code==='RESOLUTION_REQUIRED');
  const changed=await updateServiceSchedule(db,1,{durationMinutes:90,reviewedBookingIds:[booked.insertId],
    resolutionActions:{[booked.insertId]:'contacted'}},staff);
  assert.equal(changed.adjustedFutureBookings,1);
  const [[afterDuration]]=await db.execute('SELECT status,end_minute,notification_version,submitted_fact_snapshot_json FROM bookings WHERE id=?',[booked.insertId]);
  assert.equal(afterDuration.status,'REQUESTED');
  assert.equal(afterDuration.end_minute,690);
  assert.equal(afterDuration.notification_version,2);
  assert.equal((typeof afterDuration.submitted_fact_snapshot_json==='string'
    ? JSON.parse(afterDuration.submitted_fact_snapshot_json) : afterDuration.submitted_fact_snapshot_json).amountCents,42000);
  await updateServiceSchedule(db,1,{bufferMinutes:45,reviewedBookingIds:[booked.insertId],
    resolutionActions:{[booked.insertId]:'honor_existing'}},staff);
  const [[afterGap]]=await db.execute('SELECT status,end_minute,notification_version FROM bookings WHERE id=?',[booked.insertId]);
  assert.deepEqual([afterGap.status,afterGap.end_minute,afterGap.notification_version],['REQUESTED',675,2]);
  const beforeDeactivationRevision=(await publicServiceFacts(db)).revision;
  const deactivate = await proposeServiceFact(db,{kind:'SERVICE_ACTIVE',subjectId:1,payload:{active:false}},staff);
  let conflict;
  await assert.rejects(approve(deactivate.id,{reason:'Synthetic review'}),error => {
    conflict = error; return error.code === 'CAPABILITY_CONFLICT';
  });
  assert.deepEqual(conflict.details.affectedBookings.map(row => row.reference),['CHB-SYNTHETIC']);
  await assert.rejects(approve(deactivate.id,{reason:'Synthetic review',reviewedBookingIds:[booked.insertId]}),
    error=>error.code==='CAPABILITY_CONFLICT');
  await db.execute("UPDATE bookings SET status='CANCELLED' WHERE id=?",[booked.insertId]);
  await db.execute('DELETE FROM booking_slots WHERE booking_id=?',[booked.insertId]);
  const deactivated = await approve(deactivate.id,{reason:'Synthetic booking resolved before deactivation'});
  assert.equal(deactivated.revision,beforeDeactivationRevision+1);
  assert.deepEqual((await publicServiceFacts(db)).services,[]);
  const [[historic]] = await db.execute('SELECT status,service_name,submitted_fact_snapshot_json FROM bookings WHERE id=?',[booked.insertId]);
  const snapshot = typeof historic.submitted_fact_snapshot_json === 'string' ? JSON.parse(historic.submitted_fact_snapshot_json) : historic.submitted_fact_snapshot_json;
  assert.equal(historic.status,'CANCELLED');
  assert.equal(snapshot.amountCents,42000);
  assert.equal(historic.service_name,'Synthetic approved care');
  const notice = mailFor({event_type:'CONFIRM',recipient_role:'CUSTOMER',recipient_email:'guest@example.test',
    snapshot_json:JSON.stringify({reference:'CHB-SYNTHETIC',name:'Synthetic Guest',service:'Current renamed treatment',
      date:'2099-01-01', time:'09:00',submittedFacts:snapshot})});
  assert.match(notice.text,/Current scheduled treatment: Current renamed treatment/);
  assert.match(notice.text,/Original submitted treatment: Synthetic approved care/);
  assert.match(notice.text,/quoted ZAR 420\.00/);
  const [held] = await db.execute('SELECT slot_index FROM booking_slots WHERE booking_id=?',[booked.insertId]);
  assert.equal(held.length,0);
  const [impact] = await db.execute('SELECT source_type,booking_reference,action FROM booking_impact_actions WHERE booking_id=? ORDER BY id',[booked.insertId]);
  assert.deepEqual(impact.map(row=>[row.source_type,row.booking_reference,row.action]),[
    ['SERVICE_SCHEDULE','CHB-SYNTHETIC','contacted'],['SERVICE_SCHEDULE','CHB-SYNTHETIC','honor_existing']]);
  const futureDate = new Date(Date.now()+7*86400000).toISOString().slice(0,10);
  await assert.rejects(availability(db,new URLSearchParams({date:futureDate,serviceId:'1',therapistId:'any',publicFactsRevision:String(facts.revision)})),
    error=>error.code==='PUBLIC_FACTS_STALE');
  await assert.rejects(createBooking(db,{name:'Synthetic Guest',phone:'0712345678',email:'synthetic@example.test',serviceId:1,
    therapistId:'any',date:futureDate,time:'09:00',people:1,consent:true,publicFactsRevision:facts.revision}),
    error=>error.code==='PUBLIC_FACTS_STALE');
  const [[outboxCount]] = await db.query('SELECT COUNT(*) AS n FROM notification_outbox');
  assert.equal(Number(outboxCount.n),2,'Duration change must queue current staff and customer status notices');
  const [migrations] = await db.query("SELECT version FROM schema_migrations WHERE version='009-service-facts-v1'");
  assert.equal(migrations.length,1);
  const ownProposal = await proposeServiceFact(db, {kind:'CLAIM',
    payload:{slotKey:'synthetic_owner_review',claimType:'MEDICAL',text:'Synthetic owner note'},
    sourceNote:'Synthetic owner-approved update'}, owner);
  const beforeOwnReview = (await currentRevision(db)).revision;
  await assert.rejects(reviewServiceFact(db, ownProposal.id, {reason:'Staff cannot publish',expectedRevision:beforeOwnReview}, staff, 'APPROVED'),
    error => error.code === 'FORBIDDEN');
  const ownReview = await reviewServiceFact(db, ownProposal.id,
    {reason:'Synthetic owner review with current preview',expectedRevision:beforeOwnReview}, owner, 'APPROVED');
  assert.equal(ownReview.revision, beforeOwnReview + 1);
  assert.equal((await publicServiceFacts(db)).claims.synthetic_owner_review, 'Synthetic owner note');
  const [[version]]=await db.query('SELECT VERSION() AS value');
  const [[auditCount]]=await db.query("SELECT COUNT(*) AS n FROM admin_audit_events WHERE subject_type='SERVICE_FACT'");
  console.log(JSON.stringify({test:'service-facts',mysqlVersion:version.value,syntheticOnly:true,
    revisionAfterDeactivation:deactivated.revision,legacyAndCurrentSnapshotsVerified:true,
    offerWithdrawalRestoreVerified:true,claimWithdrawalRestoreVerified:true,privatePreviewNonBookable:true,
    legacyFutureOfferApproval:'EFFECTIVE_DATE_NOT_CURRENT',legacyFutureClaimApproval:'EFFECTIVE_DATE_NOT_CURRENT',
    currentOfferAndClaimPreserved:true,
    futureBookingReference:'CHB-SYNTHETIC',bookingStatus:historic.status,submittedAmountCents:snapshot.amountCents,
    impactActions:impact.map(row=>({sourceType:row.source_type,action:row.action})),
    factAuditRows:Number(auditCount.n),outboxRows:Number(outboxCount.n),
    staleAvailability:'PUBLIC_FACTS_STALE',staleRequest:'PUBLIC_FACTS_STALE'}));
  console.log('Service facts: isolated MySQL proposal, Super Admin self-review, Staff denial, revision, offer, eligibility, claim, future booking review, immutable terms, stale availability/request and audit passed.');
} finally {
  await db.end();
  await root.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await root.end();
}
