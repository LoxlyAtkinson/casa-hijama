import { createHash, timingSafeEqual } from 'node:crypto';
import { bad, email, HttpError, integer, phone, requestId, string, whatsapp } from './api-utils.mjs';
import { settings } from './db.mjs';
import { availableStock, reservedStock, reservedStockSql } from './order-stock.mjs';
import { checkoutAccessToken } from './payment-checkout.mjs';
import { assertOrderReplayCapability, createOrderStatusCapability, privateStatusPath } from './order-quotes.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';
import { enqueueEnquiryNotice, enqueueRequestNotice, notificationReadiness } from './notifications.mjs';
import { assertRevision, currentRevision, eligibleTherapists, publicServiceFacts, selectedOffer, southAfricaDate } from './service-facts.mjs';
import { calendarReady, hasBookableWindow, therapistWindowsFor, wholeHeldSpanFits } from './therapist-calendar.mjs';
import { listProductCategories } from './product-categories.mjs';
import { needsProductFactCheck } from '../shared/product-media-truth.mjs';
import { runtimeCapacity, assertRoomAvailable, capacityConflicts } from './booking-capacity.mjs';
import { extraProductImages, productImages } from './media-cms.mjs';
import { publicGuidance } from './product-guidance.mjs';

const zone = 'Africa/Johannesburg';
const displayMoney = cents => `R${(cents / 100).toFixed(2)}`;
const minLeadMs = 12 * 60 * 60 * 1000;

export function localToday() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function addDays(date, days) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function validateDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad('Choose a valid date.');
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw bad('Choose a valid date.');
  const today = localToday();
  if (value < today || value > addDays(today, 60)) throw bad('Choose a date within the next 60 days.');
  return value;
}

export function minutes(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw bad('Choose a valid time.');
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export function clock(value) { return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`; }

export function serviceLength(service) { return Math.ceil((Number(service.duration_minutes) + Number(service.buffer_minutes)) / 15) * 15; }

export function windowsFor(config, date) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const rows = config?.[day] ?? config?.[String(day)] ?? [];
  return Array.isArray(rows) ? rows.filter(row => Array.isArray(row) && row.length === 2).map(row => [minutes(row[0]), minutes(row[1])]) : [];
}

export function isClosedDate(config, date) {
  return Array.isArray(config.closed_dates) && config.closed_dates.includes(date);
}

export function candidateTimes(config, date, service) {
  const length = serviceLength(service);
  const windows = windowsFor(config, date);
  const result = [];
  for (const [start, end] of windows) for (let minute = Math.ceil(start / 30) * 30; minute + length <= end; minute += 30) {
    const instant = Date.parse(`${date}T${clock(minute)}:00+02:00`);
    if (instant >= Date.now() + minLeadMs) result.push(minute);
  }
  return [...new Set(result)].sort((a, b) => a - b);
}

async function activeService(db, id) {
  const [rows] = await db.execute('SELECT * FROM services WHERE id = ? AND active = 1', [id]);
  if (!rows.length) throw bad('Choose an available treatment.');
  return rows[0];
}

async function activeTherapists(db, serviceId, requested) {
  const rows = await eligibleTherapists(db, serviceId, requested);
  if (!rows.length && requested !== 'any') throw bad('Choose an available therapist.');
  return rows;
}

async function reserved(db, date) {
  const [rows] = await db.execute('SELECT therapist_id, slot_index FROM booking_slots WHERE booking_date = ?', [date]);
  const byTherapist = new Map();
  for (const row of rows) {
    if (!byTherapist.has(row.therapist_id)) byTherapist.set(row.therapist_id, new Set());
    byTherapist.get(row.therapist_id).add(row.slot_index);
  }
  return byTherapist;
}

export function slotIndexes(start, length) {
  const result = [];
  for (let minute = start; minute < start + length; minute += 15) result.push(minute / 15);
  return result;
}

function freeFor(occupied, therapistId, indexes) {
  const held = occupied.get(therapistId) ?? new Set();
  return indexes.every(index => !held.has(index));
}

export async function catalog(db) {
  const [rows] = await db.query(`SELECT p.*, ${reservedStockSql} AS reserved_quantity
    FROM products p WHERE p.active = 1 ORDER BY p.id`);
  const extras = await extraProductImages(db);
  const guidance = await publicGuidance(db, rows);
  return { categories: await listProductCategories(db), shoppingIntents: guidance.intents, products: rows.map(row => ({
    id: row.id, name: row.name, cat: row.category, desc: row.description,
    price: row.price_cents == null ? null : row.price_cents / 100,
    priceLabel: row.price_label, image: row.image, photoAlt: row.photo_alt || row.name, images: productImages(row, extras), stockStatus: row.stock_status,
    stockQuantity: availableStock(row, row.reserved_quantity), active: Boolean(row.active), featured: Boolean(row.featured),
    shoppingGuidance: guidance.byProduct.get(Number(row.id)) || [],
  })) };
}

async function orderResponse(db, id, phoneNumber, statusSecret = null) {
  const [[order]] = await db.execute('SELECT * FROM orders WHERE id = ?', [id]);
  const [items] = await db.execute('SELECT product_name, quantity, unit_price_cents, price_label FROM order_items WHERE order_id = ? ORDER BY id', [id]);
  const lines = items.map(item => `${item.quantity} × ${item.product_name} — ${item.unit_price_cents == null ? 'price to confirm' : displayMoney(item.unit_price_cents)} each`);
  const message = `Assalamu alaikum Casa Hijama, I have sent an order request (${order.reference}).\n\n${lines.join('\n')}\n\nKnown-price subtotal: ${displayMoney(order.known_subtotal_cents)}${order.has_unknown_prices ? ' (excluding items awaiting a price)' : ''}\n${order.fulfillment_method === 'delivery' ? `Delivery address: ${order.delivery_address}` : 'Collection at Casa Hijama'}\nName: ${order.customer_name}\nPhone: ${order.customer_phone}${order.notes ? `\nNotes: ${order.notes}` : ''}\n\nPlease confirm availability, final price and payment arrangements. I understand this is a request until confirmed.`;
  const accessToken = checkoutAccessToken(order);
  const privatePath = await privateStatusPath(db, id, order.reference, statusSecret);
  return { reference: order.reference, status: order.status, knownSubtotal: order.known_subtotal_cents / 100, hasUnknownPrices: Boolean(order.has_unknown_prices), whatsappUrl: whatsapp(phoneNumber, message),
    ...(privatePath ? { privateStatusPath: privatePath } : {}),
    ...(accessToken ? { testCheckoutAccessToken: accessToken } : {}) };
}

function orderItems(input) {
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 30) throw bad('Add at least one product to your bag.');
  const itemMap = new Map();
  for (const item of input.items) {
    if (!item || typeof item !== 'object') throw bad('Choose a valid product.');
    const id = integer(item.id, 'Product', 1, 1000000);
    const quantity = integer(item.quantity, 'Quantity', 1, 99);
    itemMap.set(id, (itemMap.get(id) || 0) + quantity);
  }
  if ([...itemMap.values()].some(value => value > 99)) throw bad('Quantity is too high.');
  return itemMap;
}

// v1 binds the validated buyer intent, rather than changeable catalogue facts. The
// request ID is mixed into the digest so identical orders with different IDs do not
// share a fingerprint. Business exports remain sensitive and access controlled.
const orderIntentVersion = 1;
const canonicalText = value => value == null ? null : String(value).normalize('NFC').replace(/\s+/gu, ' ').trim() || null;
const canonicalPhone = value => String(value).replace(/\D/g, '');
function orderIntentFingerprint(request, { name, contact, contactEmail, method, address, notes, itemMap }) {
  const intent = {
    version: orderIntentVersion,
    request,
    customer: { name: canonicalText(name), phone: canonicalPhone(contact), email: contactEmail?.normalize('NFC') ?? null },
    fulfillment: { method, address: method === 'delivery' ? canonicalText(address) : null },
    notes: canonicalText(notes),
    consent: true,
    items: [...itemMap].sort(([a], [b]) => a - b),
  };
  return createHash('sha256').update('casa-order-intent-v1\0').update(JSON.stringify(intent)).digest('hex');
}

const reusedOrderRequest = () => new HttpError(409, 'REQUEST_ID_REUSED',
  'This request could not be recovered. Contact Casa Hijama if you need help.');

function matchingOrderId(rows, fingerprint) {
  if (!rows.length) return null;
  const row = rows[0];
  if (Number(row.request_intent_version) !== orderIntentVersion || !/^[a-f0-9]{64}$/.test(row.request_intent_fingerprint || '')) {
    throw reusedOrderRequest();
  }
  if (!timingSafeEqual(Buffer.from(row.request_intent_fingerprint, 'hex'), Buffer.from(fingerprint, 'hex'))) {
    throw reusedOrderRequest();
  }
  return row.id;
}

async function existingBoundOrder(db, request, fingerprint) {
  const [rows] = await db.execute(`SELECT id,request_intent_version,request_intent_fingerprint
    FROM orders WHERE request_id = ?`, [request]);
  return matchingOrderId(rows, fingerprint);
}

export async function quoteOrder(db, input) {
  const itemMap = orderItems(input);
  const ids = [...itemMap.keys()];
  const [products] = await db.query(`SELECT p.id, p.name, p.description, p.image, p.price_cents, p.price_label, p.stock_status, p.stock_quantity,
    ${reservedStockSql} AS reserved FROM products p WHERE p.active = 1 AND p.id IN (${ids.map(() => '?').join(',')})`, ids);
  if (products.length !== ids.length) throw new HttpError(409, 'PRODUCT_UNAVAILABLE', 'A product in your bag is no longer available. Refresh the shop and try again.');
  let knownCents = 0;
  let hasUnknownPrices = false;
  const byId = new Map(products.map(product => [product.id, product]));
  const items = ids.map(id => {
    const product = byId.get(id);
    const quantity = itemMap.get(id);
    if (needsProductFactCheck(product)) {
      throw new HttpError(409, 'PRODUCT_DETAILS_UNVERIFIED', 'This product’s pack size needs confirmation. Ask Casa Hijama about the current product before ordering.');
    }
    if (product.stock_status === 'unavailable' || (availableStock(product, product.reserved) ?? Infinity) < quantity) {
      throw new HttpError(409, 'PRODUCT_UNAVAILABLE', `${product.name} is currently unavailable in that quantity.`);
    }
    const lineCents = product.price_cents == null ? null : product.price_cents * quantity;
    if (lineCents == null) hasUnknownPrices = true;
    else knownCents += lineCents;
    return {
      id, name: product.name, quantity,
      unitPrice: product.price_cents == null ? null : product.price_cents / 100,
      priceLabel: product.price_label,
      lineTotal: lineCents == null ? null : lineCents / 100,
      stockStatus: product.stock_status,
    };
  });
  return {
    knownSubtotal: knownCents / 100,
    hasUnknownPrices,
    items,
    caveat: hasUnknownPrices
      ? 'Subtotal excludes items awaiting a price. Availability, delivery and final total are confirmed by Casa Hijama.'
      : 'Availability, delivery and final total are confirmed by Casa Hijama.',
  };
}

export async function createOrder(db, input) {
  const customer = input.customer ?? {};
  const name = string(customer.name, 'Name', 160);
  const contact = phone(customer.phone);
  const contactEmail = email(customer.email);
  const fulfillment = input.fulfillment ?? {};
  if (!['collection', 'delivery'].includes(fulfillment.method)) throw bad('Choose collection or delivery.');
  const address = fulfillment.method === 'delivery' ? string(fulfillment.address, 'Delivery address', 500) : null;
  const notes = string(input.notes, 'Notes', 500, false) || null;
  if (input.consent !== true) throw bad('Please confirm this is an order request.');
  const uniqueRequest = requestId(input.requestId);
  if (!uniqueRequest) throw bad('Request ID is required.');
  const itemMap = orderItems(input);
  const fingerprint = orderIntentFingerprint(uniqueRequest, {
    name, contact, contactEmail, method: fulfillment.method, address, notes, itemMap,
  });
  const config = await settings(db);
  const phoneNumber = config.whatsapp_phone || '27838738292';
  const existingId = await existingBoundOrder(db, uniqueRequest, fingerprint);
  if (existingId) {
    await assertOrderReplayCapability(db, existingId, input.statusSecret);
    return orderResponse(db, existingId, phoneNumber, input.statusSecret);
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const ids = [...itemMap.keys()];
    const placeholders = ids.map(() => '?').join(',');
    const [products] = await connection.query(`SELECT id, name, description, image, price_cents, price_label, stock_status, stock_quantity FROM products WHERE active = 1 AND id IN (${placeholders}) FOR UPDATE`, ids);
    const reserved = await reservedStock(connection, ids);
    if (products.length !== ids.length) throw bad('A product in your bag is no longer available.');
    let known = 0;
    let unknown = false;
    for (const product of products) {
      if (needsProductFactCheck(product)) throw new HttpError(409, 'PRODUCT_DETAILS_UNVERIFIED', 'This product’s pack size needs confirmation. Ask Casa Hijama about the current product before ordering.');
      if (product.stock_status === 'unavailable' || (availableStock(product, reserved.get(product.id)) ?? Infinity) < itemMap.get(product.id)) throw bad(`${product.name} is currently unavailable.`);
      if (product.price_cents == null) unknown = true;
      else known += product.price_cents * itemMap.get(product.id);
    }
    const [created] = await connection.execute(`INSERT INTO orders
      (request_id, request_intent_version, request_intent_fingerprint, customer_name, customer_phone, customer_email, fulfillment_method, delivery_address, notes, known_subtotal_cents, has_unknown_prices, quote_manual_link_clearance)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`, [uniqueRequest, orderIntentVersion, fingerprint, name, contact, contactEmail, fulfillment.method, address, notes, known, unknown ? 1 : 0]);
    const reference = `CHO-${String(created.insertId).padStart(6, '0')}`;
    await connection.execute('UPDATE orders SET reference = ? WHERE id = ?', [reference, created.insertId]);
    await createOrderStatusCapability(connection, created.insertId, input.statusSecret);
    for (const product of products) await connection.execute(`INSERT INTO order_items
      (order_id, product_id, product_name, quantity, unit_price_cents, price_label) VALUES (?, ?, ?, ?, ?, ?)`,
      [created.insertId, product.id, product.name, itemMap.get(product.id), product.price_cents, product.price_label]);
    await connection.commit();
    return orderResponse(db, created.insertId, phoneNumber, input.statusSecret);
  } catch (error) {
    await connection.rollback();
    // A concurrent request may have committed while this one waited on product
    // locks. Recheck even after a stock error, not only a duplicate-key error.
    const duplicateId = await existingBoundOrder(db, uniqueRequest, fingerprint);
    if (duplicateId) {
      await assertOrderReplayCapability(db, duplicateId, input.statusSecret);
      return orderResponse(db, duplicateId, phoneNumber, input.statusSecret);
    }
    throw error;
  } finally { connection.release(); }
}

export async function bookingOptions(db) {
  const config = await settings(db);
  const room = await runtimeCapacity(db, config.booking_enabled);
  const emailState = await notificationReadiness(db);
  const facts = await publicServiceFacts(db);
  const calendarConfigured = await calendarReady(db);
  const hasWorkingHours = await hasBookableWindow(db, config.opening_hours, config.closed_dates, facts.services);
  const today = localToday();
  return {
    enabled: room.ready && calendarConfigured && hasWorkingHours && emailState.ready && facts.services.some(service => service.offer && service.therapists.length)
      && Object.values(config.opening_hours || {}).some(rows => Array.isArray(rows) && rows.length),
    emailNotificationsReady: emailState.ready,
    timezone: zone,
    closedDates: Array.isArray(config.closed_dates) ? config.closed_dates : [],
    weeklyOffDays: Object.values(config.opening_hours || {}).some(rows => Array.isArray(rows) && rows.length)
      ? Array.from({ length: 7 }, (_, day) => day).filter(day => !Array.isArray(config.opening_hours?.[day]) || config.opening_hours[day].length === 0)
      : [],
    publicFactsRevision: facts.revision,
    services: facts.services.filter(service => service.offer && service.therapists.length),
    therapists: [...new Map(facts.services.filter(service => service.offer).flatMap(service => service.therapists).map(row => [row.id, row])).values()],
    minDate: today,
    maxDate: addDays(today, 60),
  };
}

export async function availability(db, query) {
  const date = validateDate(query.get('date'));
  const serviceId = integer(query.get('serviceId'), 'Treatment', 1, 1000000);
  const therapistId = query.get('therapistId') === 'any' || !query.get('therapistId') ? 'any' : integer(query.get('therapistId'), 'Therapist', 1, 1000000);
  const factsRevision = (await currentRevision(db)).revision;
  assertRevision(factsRevision, query.get('publicFactsRevision'));
  const config = await settings(db);
  const room = await runtimeCapacity(db, config.booking_enabled);
  const finish = async value => { assertRevision((await currentRevision(db)).revision, factsRevision); return value; };
  if (!room.ready) return finish({ date, publicFactsRevision: factsRevision, slots: [], message: 'Online times are unavailable. Please request a preferred time on WhatsApp.' });
  if (isClosedDate(config, date)) return finish({ date, publicFactsRevision: factsRevision, slots: [], closed: true, message: 'Casa Hijama is closed on this date. Choose another day.' });
  if (!windowsFor(config.opening_hours, date).length) return finish({ date, publicFactsRevision: factsRevision, slots: [], closed: true, message: 'Casa Hijama is closed on this weekday. Choose another day.' });
  if (!(await calendarReady(db)) || !(await notificationReadiness(db)).ready)
    return finish({ date, publicFactsRevision: factsRevision, slots: [], message: 'Online times are not available yet. Please request a time on WhatsApp.' });
  const service = await activeService(db, serviceId);
  const businessDate = southAfricaDate();
  const [[approvedOffer]] = await db.execute(`SELECT id FROM service_offers WHERE service_id=? AND active=1
    AND (effective_from IS NULL OR effective_from<=?)
    AND (effective_to IS NULL OR effective_to>=?) ORDER BY version DESC LIMIT 1`, [serviceId,businessDate,businessDate]);
  if (!approvedOffer) return finish({ date, publicFactsRevision: factsRevision, slots: [],
    message: 'Current treatment details are being confirmed. Please contact Casa Hijama.' });
  const therapists = await activeTherapists(db, serviceId, therapistId);
  const working = await therapistWindowsFor(db, date, therapists.map(row => row.id));
  const candidates = candidateTimes(config.opening_hours, date, service);
  const occupied = await reserved(db, date);
  if (!therapists.some(therapist => (working.get(therapist.id) || []).length))
    return finish({ date, publicFactsRevision: factsRevision, slots: [], reason: 'NO_THERAPIST_AVAILABLE',
      message: 'No therapist works this date. Choose another day or contact Casa Hijama.' });
  return finish({ date, publicFactsRevision: factsRevision, slots: candidates.map(start => ({ time: clock(start), available: therapists.some(therapist =>
    wholeHeldSpanFits(working.get(therapist.id), start, start + serviceLength(service))
      && freeFor(occupied, therapist.id, slotIndexes(start, serviceLength(service))))
      && !capacityConflicts(room.snapshot, date, slotIndexes(start, serviceLength(service)), room.capacityRooms).length })) });
}

async function bookingResponse(db, id, phoneNumber) {
  const [[row]] = await db.execute('SELECT * FROM bookings WHERE id = ?', [id]);
  const [notices] = await db.execute("SELECT recipient_role FROM notification_outbox WHERE booking_id=? AND event_type='REQUEST'", [id]);
  const time = clock(row.start_minute);
  const message = `Assalamu alaikum Casa Hijama, I have requested an appointment (${row.reference}).\n\nName: ${row.customer_name}\nPhone: ${row.customer_phone}\nTreatment: ${row.service_name}\nPreferred date: ${row.booking_date}\nPreferred time: ${time}\nTherapist: ${row.therapist_name}${row.notes ? `\nNotes: ${row.notes}` : ''}\n\nI understand this request must be confirmed by the Casa Hijama team.`;
  return { reference: row.reference, status: row.status, submittedFacts: row.submitted_fact_snapshot_json == null ? null :
    typeof row.submitted_fact_snapshot_json === 'string' ? JSON.parse(row.submitted_fact_snapshot_json) : row.submitted_fact_snapshot_json,
    requestNotice: { staffQueued: notices.some(job => job.recipient_role === 'STAFF'),
      customerQueued: notices.some(job => job.recipient_role === 'CUSTOMER'), delivered: false },
    whatsappUrl: whatsapp(phoneNumber, message) };
}

export async function createBooking(db, input, { includeReplayStatus = false } = {}) {
  if (input.consent !== true) throw bad('Please confirm this is an appointment request.');
  const name = string(input.name, 'Name', 160);
  const contact = phone(input.phone);
  const contactEmail = email(input.email, true);
  const serviceId = integer(input.serviceId, 'Treatment', 1, 1000000);
  const requestedTherapist = input.therapistId === 'any' || input.therapistId == null ? 'any' : integer(input.therapistId, 'Therapist', 1, 1000000);
  const offerId = input.offerId == null ? null : integer(input.offerId, 'Offer', 1, Number.MAX_SAFE_INTEGER);
  const offerVersion = input.offerVersion == null ? null : integer(input.offerVersion, 'Offer version', 1, 1000000);
  if ((offerId == null) !== (offerVersion == null)) throw bad('Choose a current offer or ask Casa for a price.');
  const requestedRevision = input.publicFactsRevision;
  const date = validateDate(input.date);
  const start = minutes(input.time);
  if (integer(input.people, 'Number of people', 1, 8) !== 1) throw bad('Please request group appointments on WhatsApp.');
  const notes = string(input.notes, 'Notes', 500, false) || null;
  const bodyCheckin = input.bodyCheckin == null ? null : {
    reference: string(input.bodyCheckin.reference, 'Body check-in reference', 32),
    requestId: requestId(input.bodyCheckin.requestId),
  };
  if (bodyCheckin && (!/^CHC-\d{6,20}$/.test(bodyCheckin.reference) || !bodyCheckin.requestId))
    throw bad('Use a saved body check-in to continue this booking.');
  const uniqueRequest = requestId(input.requestId);
  const fingerprint = createHash('sha256').update(JSON.stringify([name, contact, contactEmail, serviceId,
    requestedTherapist, date, start, offerId, offerVersion, notes, ...(bodyCheckin ? [bodyCheckin] : [])])).digest('hex');
  const checkRepeat = async row => {
    if (row.request_fingerprint !== fingerprint)
      throw new HttpError(409, 'REQUEST_ID_REUSED', 'This request ID was already used. Start a new booking request.');
    const result = await bookingResponse(db, row.id, phoneNumber);
    return includeReplayStatus ? { ...result, replayed: true } : result;
  };
  const config = await settings(db);
  const phoneNumber = config.whatsapp_phone || '27838738292';
  if (uniqueRequest) {
    const [existing] = await db.execute('SELECT id,request_fingerprint FROM bookings WHERE request_id = ?', [uniqueRequest]);
    if (existing.length) return checkRepeat(existing[0]);
  }
  const connection = await db.getConnection();
  let locked = false;
  let inTransaction = false;
  try {
    await acquireScheduleLock(connection);
    locked = true;
    await connection.beginTransaction();
    inTransaction = true;
    if (uniqueRequest) {
      const [repeat] = await connection.execute('SELECT id,request_fingerprint FROM bookings WHERE request_id = ?', [uniqueRequest]);
      if (repeat.length) {
        await connection.rollback();
        inTransaction = false;
        return checkRepeat(repeat[0]);
      }
      const [closed] = await connection.execute('SELECT request_id FROM booking_request_fences WHERE request_id=? LIMIT 1', [uniqueRequest]);
      if (closed.length) throw new HttpError(409, 'BOOKING_REQUEST_CLOSED', 'This booking request was closed after its result was checked. Start a new request.');
    }
    const factsRevision = (await currentRevision(connection)).revision;
    assertRevision(factsRevision, requestedRevision);
    const currentConfig = await settings(connection);
    const room = await runtimeCapacity(connection, currentConfig.booking_enabled);
    if (!room.ready) throw new HttpError(409, 'BOOKING_NOT_CONFIGURED', 'Online times are not available yet. Please contact Casa Hijama on WhatsApp.');
    if (!(await calendarReady(connection))) throw new HttpError(409, 'THERAPIST_CALENDAR_NOT_READY',
      'Therapist working hours are being confirmed. Choose another time or contact Casa Hijama.');
    const emailState = await notificationReadiness(connection);
    if (!emailState.ready) throw new HttpError(503, 'EMAIL_NOT_READY', 'Online appointment requests are temporarily unavailable. Please contact Casa Hijama on WhatsApp.');
    if (isClosedDate(currentConfig, date)) throw bad('Casa Hijama is closed on this date. Choose another day.');
    if (!windowsFor(currentConfig.opening_hours, date).length) throw bad('Casa Hijama is closed on this weekday. Choose another day.');
    const service = await activeService(connection, serviceId);
    const therapists = await activeTherapists(connection, serviceId, requestedTherapist);
    if (!therapists.length) throw new HttpError(409, 'THERAPIST_UNAVAILABLE', 'No therapist is currently available for this treatment. Please contact Casa Hijama.');
    const businessDate = southAfricaDate();
    const [[currentOffer]] = await connection.execute(`SELECT id,version FROM service_offers WHERE service_id=? AND active=1
      AND (effective_from IS NULL OR effective_from<=?)
      AND (effective_to IS NULL OR effective_to>=?) ORDER BY version DESC LIMIT 1`, [serviceId,businessDate,businessDate]);
    if (!currentOffer && offerId == null) throw new HttpError(409, 'OFFER_UNAVAILABLE',
      'Current treatment details are being confirmed. Please contact Casa Hijama.');
    if (currentOffer && offerId == null) throw new HttpError(409, 'OFFER_SELECTION_REQUIRED',
      'Choose the current treatment offer before requesting a time. Refresh the details and try again.');
    if (currentOffer && (Number(offerId) !== Number(currentOffer.id) || Number(offerVersion) !== Number(currentOffer.version)))
      throw new HttpError(409, 'OFFER_STALE', 'The offer has changed. Refresh and choose again.');
    if (!currentOffer && offerId != null) throw new HttpError(409, 'OFFER_STALE', 'The offer has changed. Refresh and choose again.');
    const offer = offerId == null ? null : await selectedOffer(connection, serviceId, offerId, offerVersion);
    if (offerId != null && !offer) throw new HttpError(409, 'OFFER_STALE', 'The offer has changed. Refresh and choose again.');
    if (!candidateTimes(currentConfig.opening_hours, date, service).includes(start)) throw bad('That time is outside available hours.');
    const indexes = slotIndexes(start, serviceLength(service));
    try { assertRoomAvailable(room.snapshot, date, indexes, room.capacityRooms); }
    catch (error) { if (error.code === 'ROOM_CAPACITY_FULL') throw new HttpError(409, 'ROOM_CAPACITY_FULL', 'The studio is full for this time. Choose another time.'); throw error; }
    const occupied = await reserved(connection, date);
    const working = await therapistWindowsFor(connection, date, therapists.map(row => row.id));
    const therapist = therapists.find(row => wholeHeldSpanFits(working.get(row.id), start, start + serviceLength(service))
      && freeFor(occupied, row.id, indexes));
    if (!therapist) throw new HttpError(409, 'SLOT_TAKEN', 'That time has just been requested. Please choose another.');
    const [[policy]] = await connection.query('SELECT * FROM published_policy WHERE id=1');
    let bodyCheckinId = null;
    if (bodyCheckin) {
      const [[checkin]] = await connection.execute(`SELECT id,first_name,surname,email,phone FROM body_checkins
        WHERE reference=? AND request_id=? FOR UPDATE`, [bodyCheckin.reference, bodyCheckin.requestId]);
      if (!checkin) throw new HttpError(409, 'CHECKIN_NOT_FOUND', 'This saved check-in could not be verified. Return to your check-in or contact Casa Hijama with its reference.');
      if (`${checkin.first_name} ${checkin.surname}`.trim() !== name || checkin.email !== contactEmail || checkin.phone !== contact)
        throw new HttpError(409, 'CHECKIN_CONTACT_MISMATCH', 'Use the same contact details as your saved check-in, or contact Casa Hijama with its reference.');
      const [[linked]] = await connection.execute('SELECT reference FROM bookings WHERE body_checkin_id=? FOR UPDATE', [checkin.id]);
      if (linked) throw new HttpError(409, 'CHECKIN_ALREADY_BOOKED', `This check-in already has appointment request ${linked.reference}. Keep that reference or contact Casa Hijama.`);
      bodyCheckinId = checkin.id;
    }
    const snapshot = { legacyUnknown: false, publicFactsRevision: factsRevision,
      serviceId: service.id, servicePublicKey: service.public_key, serviceName: service.name,
      originalDurationMinutes: service.duration_minutes, originalBufferMinutes: service.buffer_minutes,
      sessionStartMinute: start, sessionEndMinute: start + Number(service.duration_minutes), heldEndMinute: start + serviceLength(service),
      offerId: offer?.id ?? null, offerVersion: offer?.version ?? null,
      priceOnRequest: offer ? Boolean(offer.price_on_request) : true, amountCents: offer?.amount_cents ?? null,
      currency: offer?.currency ?? 'ZAR', cupCountText: offer?.cup_count_text ?? null,
      eligibilityText: offer?.eligibility_text ?? null, includedMassageMinutes: offer?.included_massage_minutes ?? null,
      therapistId: therapist.id, therapistName: therapist.name, therapistPreferenceLabel: therapist.preference_label,
      policyProposalId: policy?.proposal_id ?? null, cancellationWindowHours: policy?.cancellation_window_hours ?? null,
      cancellationFeeCents: policy?.cancellation_fee_cents ?? null, confirmation: 'request_until_confirmed' };
    const [created] = await connection.execute(`INSERT INTO bookings
      (request_id, request_fingerprint, body_checkin_id, customer_name, customer_phone, customer_email, service_id, service_name, therapist_id, therapist_name, booking_date, start_minute, end_minute, people, notes, submitted_fact_snapshot_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`, [uniqueRequest, fingerprint, bodyCheckinId, name, contact, contactEmail, service.id, service.name, therapist.id, therapist.name, date, start, start + serviceLength(service), notes, JSON.stringify(snapshot)]);
    const reference = `CHB-${String(created.insertId).padStart(6, '0')}`;
    await connection.execute('UPDATE bookings SET reference = ? WHERE id = ?', [reference, created.insertId]);
    for (const slotIndex of indexes) await connection.execute('INSERT INTO booking_slots (therapist_id, booking_date, slot_index, booking_id) VALUES (?, ?, ?, ?)', [therapist.id, date, slotIndex, created.insertId]);
    await enqueueRequestNotice(connection, { id: created.insertId, reference, customer_name: name, customer_email: contactEmail,
      service_name: service.name, booking_date: date, start_minute: start, notification_version: 1,
      submitted_fact_snapshot_json: JSON.stringify(snapshot) });
    await connection.commit();
    inTransaction = false;
    const result = await bookingResponse(db, created.insertId, phoneNumber);
    return includeReplayStatus ? { ...result, replayed: false } : result;
  } catch (error) {
    if (inTransaction) await connection.rollback();
    if (uniqueRequest && error.code === 'ER_DUP_ENTRY') {
      const [existing] = await db.execute('SELECT id,request_fingerprint FROM bookings WHERE request_id = ?', [uniqueRequest]);
      if (existing.length) return checkRepeat(existing[0]);
    }
    if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'SLOT_TAKEN', 'That time has just been requested. Please choose another.');
    throw error;
  } finally {
    if (locked) await releaseScheduleLock(connection);
    connection.release();
  }
}

const enquiryCategories = new Set(['consultation', 'availability', 'products', 'bookings', 'other']);
const enquiryLabels = {
  consultation: 'Treatment consultation', availability: 'Availability', products: 'Products',
  bookings: 'Existing booking', other: 'Other question',
};

const enquiryIntentVersion = 1;
function enquiryIntentFingerprint(request, { name, contactEmail, contactPhone, category, message }) {
  const intent = {
    version: enquiryIntentVersion,
    request,
    name: canonicalText(name),
    email: contactEmail.normalize('NFC'),
    phone: contactPhone ? canonicalPhone(contactPhone) : null,
    category,
    message: canonicalText(message),
    consent: true,
  };
  return createHash('sha256').update('casa-enquiry-intent-v1\0').update(JSON.stringify(intent)).digest('hex');
}

function matchingEnquiryId(rows, fingerprint) {
  if (!rows.length) return null;
  const row = rows[0];
  if (Number(row.request_intent_version) !== enquiryIntentVersion || !/^[a-f0-9]{64}$/.test(row.request_intent_fingerprint || '') ||
      !timingSafeEqual(Buffer.from(row.request_intent_fingerprint, 'hex'), Buffer.from(fingerprint, 'hex'))) {
    throw new HttpError(409, 'REQUEST_ID_REUSED', 'This enquiry could not be recovered. Contact Casa Hijama if you need help.');
  }
  return row.id;
}

async function enquiryResponse(db, id, phoneNumber) {
  const [[row]] = await db.execute('SELECT * FROM enquiries WHERE id = ?', [id]);
  const message = `Assalamu alaikum Casa Hijama, I have sent an enquiry (${row.reference}).\n\nName: ${row.customer_name}\nEmail: ${row.customer_email}${row.customer_phone ? `\nPhone: ${row.customer_phone}` : ''}\nAbout: ${enquiryLabels[row.category]}${row.message ? `\nMessage: ${row.message}` : ''}\n\nPlease get back to me when you can.`;
  return { id: row.id, reference: row.reference, status: row.status,
    savedMessage: row.message, savedCategory: row.category,
    savedContact: { name: row.customer_name, email: row.customer_email, phone: row.customer_phone },
    whatsappUrl: whatsapp(phoneNumber, message) };
}

export async function createEnquiry(db, input) {
  if (input.consent !== true) throw bad('Please agree to share your contact details with Casa Hijama.');
  const name = string(input.name, 'Name', 160);
  const contactEmail = email(input.email, true);
  const contactPhone = input.phone ? phone(input.phone) : null;
  const category = string(input.category, 'Enquiry type', 32);
  if (!enquiryCategories.has(category)) throw bad('Choose a valid enquiry type.');
  const message = string(input.message, 'Message', 500, false) || null;
  const uniqueRequest = requestId(input.requestId);
  const fingerprint = uniqueRequest ? enquiryIntentFingerprint(uniqueRequest,
    { name, contactEmail, contactPhone, category, message }) : null;
  const config = await settings(db);
  const phoneNumber = config.whatsapp_phone || '27838738292';
  if (uniqueRequest) {
    const [existing] = await db.execute('SELECT id,request_intent_version,request_intent_fingerprint FROM enquiries WHERE request_id = ?', [uniqueRequest]);
    const existingId = matchingEnquiryId(existing, fingerprint);
    if (existingId) return enquiryResponse(db, existingId, phoneNumber);
  }
  const connection = await db.getConnection();
  let createdId;
  try {
    await connection.beginTransaction();
    const [created] = await connection.execute(`INSERT INTO enquiries
      (request_id, request_intent_version, request_intent_fingerprint, customer_name, customer_email, customer_phone, category, message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [uniqueRequest, uniqueRequest ? enquiryIntentVersion : null, fingerprint, name, contactEmail, contactPhone, category, message]);
    const reference = `CHE-${String(created.insertId).padStart(6, '0')}`;
    await connection.execute('UPDATE enquiries SET reference = ? WHERE id = ?', [reference, created.insertId]);
    if (category === 'bookings') await enqueueEnquiryNotice(connection, { id: created.insertId, reference, customer_name: name, category });
    await connection.commit();
    createdId = created.insertId;
  } catch (error) {
    await connection.rollback();
    if (uniqueRequest && error.code === 'ER_DUP_ENTRY') {
      const [existing] = await db.execute('SELECT id,request_intent_version,request_intent_fingerprint FROM enquiries WHERE request_id = ?', [uniqueRequest]);
      const existingId = matchingEnquiryId(existing, fingerprint);
      if (existingId) return enquiryResponse(db, existingId, phoneNumber);
    }
    throw error;
  } finally {
    connection.release();
  }
  return enquiryResponse(db, createdId, phoneNumber);
}
