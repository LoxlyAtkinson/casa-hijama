import { timingSafeEqual } from 'node:crypto';
import { bad, checkOrigin, cookie, denied, email, hashToken, HttpError, integer, json, passwordHash, phone, randomToken, rateLimit, requestId, string, verifyPassword } from './api-utils.mjs';
import { settings } from './db.mjs';
import { previewRescheduleStarts, rescheduleBooking, updateServiceSchedule } from './booking-admin.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';
import { clock, createBooking, isClosedDate, localToday, validateDate, windowsFor } from './public-api.mjs';
import { calendarReady, hasBookableWindow, listTherapistCalendars, saveTherapistCalendar, therapistWindowsFor, wholeHeldSpanFits } from './therapist-calendar.mjs';
import { enqueueConfirmationNotices, enqueueStatusChangedNotices, invalidateStateBoundNotices, markNotificationHandled, notificationIssueSql, notificationReadiness, notificationStatus, reissueNotification, sendControlledTestEmail, verifyInboxReceipt } from './notifications.mjs';
import { handleContentCms, recordImmediateContentSettings } from './content-cms.mjs';
import { listAdminAudit, recordAdminAudit, sendBusinessExport } from './operations.mjs';
import { validateOrderTransition } from './order-lifecycle.mjs';
import { correctFulfilmentProof, insertFulfilmentProof, recordLegacyFulfilmentProof } from './order-fulfilment.mjs';
import { advanceOrderNoticeVersion, enqueueOrderCompletionNotice, markOrderNoticeHandled, orderNoticeIssueSql, orderNoticeStatus, reissueOrderNotice } from './order-notices.mjs';
import { assertStockCanReserve, availableStock, fulfilReservedStock, lockOrderStock, reservedStock, reservedStockSql } from './order-stock.mjs';
import { assertMediaReference, deleteUnusedMedia, extraProductImages, listMedia, maxProductPhotos, mediaPathParts, productImages, readMediaUploadBody, saveMedia, saveProductImages } from './media-cms.mjs';
import { reconcilePaymentReview } from './payment-reconciliation.mjs';
import { businessProfileFromSettings, validateBusinessProfile } from './business-profile.mjs';
import { adminServiceFacts, appointmentOfferSupported, bumpRevision, previewServiceFact, proposeServiceFact, reviewServiceFact, southAfricaDate } from './service-facts.mjs';
import { adminOrderQuote, completeQuoteCorrection, issueOrderQuote, orderQuotePolicy, quoteExists,
  recordAccessHandoff, recoverOrderStatusAccess, reissueQuoteDecisionAccess,
  reviewQuoteCorrectionTarget,
  saveOrderQuoteDraft, saveOrderQuotePolicy, withdrawOrderQuote } from './order-quotes.mjs';
import { recordQuoteManualHandoff, verifyQuoteEmailReceipt } from './order-quote-delivery.mjs';
import { assertCategoryMayHide, assertProductCategory, categoryDetails, categorySlug, listProductCategories } from './product-categories.mjs';
import { monthlyGrowth } from './monthly-growth.mjs';
import { lockContentSourceReview } from './content-sources.mjs';
import { capacityState, capacitySnapshot, assertCapacityIntegrity, assertExistingBookingHold, assertRoomAvailable, runtimeCapacity, saveCapacity } from './booking-capacity.mjs';
import { countAdminLoginAttempt } from './admin-login-limit.mjs';
import { spotlightIneligibility } from '../shared/product-spotlight.mjs';
import { therapistReadiness } from './therapist-readiness.mjs';
import { getProductGuidance, intentInput, listGuidanceIntents, productFactsHash, saveProductGuidance } from './product-guidance.mjs';

const cookieName = 'casa_admin_session';
const oneDay = 24 * 60 * 60;
const settingNames = new Set(['whatsapp_phone', 'business_profile', 'contact_email', 'booking_enabled', 'opening_hours', 'closed_dates', 'business_facts_confirmed']);
const adminData = row => ({ id: row.id, email: row.email, displayName: row.display_name, role: row.role, mustChangePassword: Boolean(row.must_change_password) });
const accountData = row => ({ ...adminData(row), active: Boolean(row.active), createdAt: row.created_at });
function newPassword(value) {
  const password = string(value, 'Password', 200);
  if (password.length < 12) throw bad('Choose a password of at least 12 characters.');
  return password;
}
const secureCookie = request => request.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
const sessionCookie = (request, token, age) => `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secureCookie(request) ? '; Secure' : ''}`;
const cents = value => value == null || value === '' ? null : Math.round(Number(value) * 100);

async function auditedWrite(db, auth, action, subjectType, mutate, { readCommitted = false } = {}) {
  const connection = await db.getConnection();
  try {
    if (readCommitted) await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    if (subjectType === 'PRODUCT' || subjectType === 'PRODUCT_CATEGORY') await lockContentSourceReview(connection);
    const { data, subjectId, details = {} } = await mutate(connection);
    await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action, subjectType, subjectId, details });
    await connection.commit();
    return data;
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

async function session(db, request) {
  const raw = cookie(request, cookieName);
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  const [rows] = await db.execute(`SELECT u.id, u.email, u.display_name, u.role, u.must_change_password, s.csrf_token
    FROM admin_sessions s JOIN admin_users u ON u.id = s.admin_id
    WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND u.active = 1`, [hashToken(raw)]);
  return rows[0] ?? null;
}

function requireCsrf(request, auth) {
  checkOrigin(request);
  const token = request.headers['x-csrf-token'];
  if (typeof token !== 'string' || token.length !== auth.csrf_token.length || !timingSafeEqual(Buffer.from(token), Buffer.from(auth.csrf_token))) throw new HttpError(403, 'CSRF_REQUIRED', 'Refresh the admin page and try again.');
}

async function assertProductPhotos(connection, photos) {
  for (const item of photos) if (mediaPathParts(item.url)) await assertMediaReference(connection, item.url);
}

function priceLabel(priceCents, explicit) {
  if (priceCents == null) return string(explicit || 'Ask for price', 'Price label', 80);
  return `R${(priceCents / 100).toFixed(2)}`;
}

// Site photos and library uploads are accepted. An outside web address is accepted only if this product already uses it.
function productPhotoUrl(value, stored) {
  const url = string(value, 'Image path or URL', 255);
  const siteImage = /^\/assets\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp|svg)$/.test(url) && !url.includes('..');
  if (!siteImage && !mediaPathParts(url) && !stored.some(item => item.url === url)) throw bad('Choose an uploaded product photo or a valid existing image.');
  return url;
}

// Returns the photos to save, main photo first. A request that names only `image` replaces the main photo and keeps the rest.
function productPhotos(data, previous, stored, name) {
  if (data.images === undefined) {
    const url = productPhotoUrl(data.image ?? previous.image ?? '', stored);
    const alt = string(data.photoAlt === undefined ? (previous.photo_alt || name) : data.photoAlt, 'Photo description', 160);
    return [{ url, alt, main: true }, ...stored.filter(item => !item.main && item.url !== url)];
  }
  if (!Array.isArray(data.images) || !data.images.length) throw bad('Add at least one product photo.');
  if (data.images.length > maxProductPhotos) throw new HttpError(400, 'PRODUCT_PHOTO_LIMIT', `A product can have up to ${maxProductPhotos} photos. Remove one before adding another.`);
  const photos = data.images.map(item => ({ url: productPhotoUrl(item?.url, stored), alt: string(item?.alt, 'Photo description', 160), main: item?.main === true }));
  if (photos.filter(item => item.main).length !== 1) throw bad('Choose one main photo.');
  if (new Set(photos.map(item => item.url)).size !== photos.length) throw bad('Use each photo once.');
  return photos.sort((a, b) => Number(b.main) - Number(a.main));
}

function productPayload(data, previous = {}, stored = []) {
  const name = string(data.name ?? previous.name, 'Product name', 180);
  const cat = categorySlug(data.cat ?? previous.category);
  const desc = string(data.desc ?? previous.description, 'Description', 4000);
  const priceCents = data.price === undefined ? previous.price_cents ?? null : cents(data.price);
  if (priceCents != null && (!Number.isSafeInteger(priceCents) || priceCents < 0 || priceCents > 100000000)) throw bad('Enter a valid price.');
  const photos = productPhotos(data, previous, stored, name);
  const [{ url: image, alt: photoAlt }] = photos;
  const stockStatus = string(data.stockStatus ?? previous.stock_status ?? 'available', 'Stock status', 24);
  if (!['available', 'low', 'unavailable'].includes(stockStatus)) throw bad('Choose a valid stock status.');
  const stockQuantity = data.stockQuantity === undefined ? previous.stock_quantity ?? null : data.stockQuantity == null || data.stockQuantity === '' ? null : integer(data.stockQuantity, 'Stock quantity', 0, 1000000);
  const active = data.active === undefined ? Boolean(previous.active ?? true) : data.active === true;
  const featured = data.featured === undefined ? Boolean(previous.featured ?? false) : data.featured === true;
  let label = data.priceLabel;
  if (label === undefined) label = data.price === undefined ? previous.price_label : '';
  return { name, cat, desc, priceCents, priceLabel: priceLabel(priceCents, label), image, photoAlt, photos, stockStatus, stockQuantity, active, featured };
}

const productModel = (row, extras) => ({ id: row.id, name: row.name, cat: row.category, desc: row.description, price: row.price_cents == null ? null : row.price_cents / 100, priceLabel: row.price_label, image: row.image, photoAlt: row.photo_alt || row.name, images: productImages(row, extras), stockStatus: row.stock_status, stockQuantity: row.stock_quantity, reservedQuantity: Number(row.reserved_quantity || 0), availableQuantity: availableStock(row, row.reserved_quantity), active: Boolean(row.active), featured: Boolean(row.featured) });

export function validHours(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('Opening hours are invalid.');
  const normalized = {};
  for (let day = 0; day < 7; day++) {
    const rows = value[day] ?? value[String(day)] ?? [];
    if (!Array.isArray(rows) || rows.length > 3) throw bad('Opening hours are invalid.');
    let priorEnd = '';
    normalized[day] = rows.map(pair => {
      if (!Array.isArray(pair) || pair.length !== 2 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(pair[0]) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(pair[1]) || pair[0] >= pair[1]) throw bad('Opening hours are invalid.');
      if (priorEnd && pair[0] < priorEnd) {
        const dayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day];
        throw bad(`${dayName} opening-hour windows must be ordered and must not overlap.`);
      }
      priorEnd = pair[1];
      return [pair[0], pair[1]];
    });
  }
  return normalized;
}

function validClosedDates(value) {
  if (!Array.isArray(value) || value.length > 60) throw bad('Choose no more than 60 closed dates.');
  return [...new Set(value.map(validateDate))].sort();
}

async function protectFutureBookings(connection, next) {
  const [bookings] = await connection.execute(`SELECT id, reference, booking_date, start_minute, end_minute
    FROM bookings WHERE status IN ('REQUESTED','CONFIRMED') AND booking_date >= ?
    ORDER BY booking_date, start_minute FOR UPDATE`, [localToday()]);
  const now = Date.now();
  const affected = bookings.filter(row => {
    if (Date.parse(`${row.booking_date}T${clock(row.start_minute)}:00+02:00`) <= now) return false;
    if (isClosedDate(next, row.booking_date)) return true;
    return !windowsFor(next.opening_hours, row.booking_date)
      .some(([start, end]) => row.start_minute >= start && row.end_minute <= end);
  });
  if (affected.length) {
    const refs = affected.slice(0, 5).map(row => row.reference).join(', ');
    const more = affected.length > 5 ? ` and ${affected.length - 5} more in the affected bookings list` : '';
    throw new HttpError(409, 'SCHEDULE_CONFLICT', `${affected.length} future appointment${affected.length === 1 ? '' : 's'} would be outside the new schedule (${refs}${more}). Contact and reschedule ${affected.length === 1 ? 'the client' : 'those clients'} first.`, {
      affectedBookings: affected.map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: clock(row.start_minute) })),
    });
  }
}

const adminListOffset = (request, key = 'offset') => integer(new URL(request.url, 'http://localhost').searchParams.get(key) ?? 0, 'List page', 0, 1000000000);

async function orders(db, offset = 0, orderId = null, requestedOnly = false) {
  const [fetched] = orderId == null
    ? await db.execute(`SELECT * FROM orders ${requestedOnly ? "WHERE status = 'REQUESTED' " : ''}ORDER BY created_at DESC, id DESC LIMIT 201 OFFSET ?`, [offset])
    : await db.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [orderId]);
  const rows = fetched.slice(0, 200);
  const nextOffset = orderId == null && fetched.length > 200 ? offset + 200 : null;
  if (!rows.length) return { orders: [], nextOffset };
  const [attemptRows] = await db.query(`SELECT order_id,state,amount_cents,currency,provider_mode,checkout_id,expires_at,last_error_code
    FROM payment_attempts WHERE order_id IN (${rows.map(() => '?').join(',')})`, rows.map(row => row.id));
  const providerPayments = new Map(attemptRows.map(row => [String(row.order_id), {
    state: row.state, amount: Number(row.amount_cents) / 100, currency: row.currency, mode: row.provider_mode,
    checkoutId: row.checkout_id, expiresAt: row.expires_at, issue: row.last_error_code,
  }]));
  const [items] = await db.query(`SELECT order_id, product_name, quantity, unit_price_cents, price_label FROM order_items WHERE order_id IN (${rows.map(() => '?').join(',')}) ORDER BY id`, rows.map(row => row.id));
  const [fulfilmentRows] = await db.query(`SELECT f.order_id,f.method,f.recipient_name,f.evidence_reference,f.source,UNIX_TIMESTAMP(f.recorded_at) AS recorded_epoch,u.display_name AS recorded_by
    FROM order_fulfillment_records f JOIN admin_users u ON u.id=f.recorded_by_admin_id
    WHERE f.order_id IN (${rows.map(() => '?').join(',')})`, rows.map(row => row.id));
  const fulfilments = new Map(fulfilmentRows.map(row => [String(row.order_id), {
    method: row.method, recipientName: row.recipient_name, reference: row.evidence_reference,
    source: row.source, recordedAt: new Date(Number(row.recorded_epoch) * 1000).toISOString(), recordedBy: row.recorded_by,
  }]));
  const [correctionRows] = await db.query(`SELECT c.order_id,c.recipient_name,c.evidence_reference,c.reason,UNIX_TIMESTAMP(c.recorded_at) AS recorded_epoch,u.display_name AS recorded_by
    FROM order_fulfillment_corrections c JOIN admin_users u ON u.id=c.recorded_by_admin_id
    WHERE c.order_id IN (${rows.map(() => '?').join(',')}) ORDER BY c.id DESC`, rows.map(row => row.id));
  for (const row of correctionRows) {
    const proof = fulfilments.get(String(row.order_id));
    if (proof && !proof.correction) proof.correction = { recipientName: row.recipient_name,
      reference: row.evidence_reference, reason: row.reason, recordedAt: new Date(Number(row.recorded_epoch) * 1000).toISOString(), recordedBy: row.recorded_by };
  }
  const [noticeRows] = await db.query(`SELECT order_id,id,status,last_error_code,attempts FROM order_notice_outbox
    WHERE order_id IN (${rows.map(() => '?').join(',')}) ORDER BY id DESC`, rows.map(row => row.id));
  const notices = new Map();
  for (const row of noticeRows) if (!notices.has(String(row.order_id))) notices.set(String(row.order_id), row);
  const [quoteRows] = await db.query(`SELECT order_id,version,
    CASE WHEN state='OFFERED' AND expires_at<=UTC_TIMESTAMP() THEN 'EXPIRED' ELSE state END AS state
    FROM order_quote_versions
    WHERE order_id IN (${rows.map(() => '?').join(',')}) ORDER BY order_id,version DESC`, rows.map(row => row.id));
  const quoteSummary = new Map();
  for (const quote of quoteRows) if (!quoteSummary.has(String(quote.order_id))) quoteSummary.set(String(quote.order_id), quote);
  const [events] = await db.query(`SELECT subject_id,details_json,created_at FROM admin_audit_events
    WHERE subject_type='ORDER' AND action='ORDER_UPDATED' AND subject_id IN (${rows.map(() => '?').join(',')}) ORDER BY id DESC`, rows.map(row => String(row.id)));
  const payments = new Map();
  for (const event of events) {
    if (payments.has(String(event.subject_id))) continue;
    let detail;
    try { detail = JSON.parse(event.details_json); } catch { continue; }
    if (detail?.payment?.verification === 'STAFF_RECORDED') payments.set(String(event.subject_id), { ...detail.payment, recordedAt: event.created_at });
  }
  return { orders: rows.map(row => ({
    id: row.id, reference: row.reference, status: row.status, customerName: row.customer_name, customerPhone: row.customer_phone,
    customerEmail: row.customer_email, fulfillmentMethod: row.fulfillment_method, deliveryAddress: row.delivery_address, notes: row.notes,
    knownSubtotal: row.known_subtotal_cents / 100, hasUnknownPrices: Boolean(row.has_unknown_prices), paymentLink: row.payment_link,
    hasQuote: quoteSummary.has(String(row.id)), quoteStatus: quoteSummary.get(String(row.id))?.state || null,
    quoteVersion: quoteSummary.get(String(row.id))?.version ?? null,
    manualPayment: payments.get(String(row.id)) || null,
    fulfilment: fulfilments.get(String(row.id)) || null,
    orderNotice: notices.has(String(row.id)) ? { id: notices.get(String(row.id)).id,
      status: notices.get(String(row.id)).status, issue: notices.get(String(row.id)).last_error_code,
      attempts: notices.get(String(row.id)).attempts } : null,
    providerPayment: providerPayments.get(String(row.id)) || null,
    createdAt: row.created_at, items: items.filter(item => item.order_id === row.id).map(item => ({ productName: item.product_name, quantity: item.quantity, unitPrice: item.unit_price_cents == null ? null : item.unit_price_cents / 100, priceLabel: item.price_label })),
  })), nextOffset };
}

async function bookings(db) {
  const [rows] = await db.query('SELECT * FROM bookings ORDER BY booking_date DESC, start_minute DESC LIMIT 200');
  return rows.map(bookingModel);
}

export async function upcomingBookings(db) {
  const today = localToday();
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const minute = Number(parts.find(part => part.type === 'hour')?.value || 0) * 60 + Number(parts.find(part => part.type === 'minute')?.value || 0);
  const [rows] = await db.execute(`SELECT * FROM bookings WHERE status IN ('REQUESTED','CONFIRMED')
    AND (booking_date > ? OR (booking_date = ? AND start_minute >= ?))
    ORDER BY booking_date, start_minute, id LIMIT 10`, [today, today, minute]);
  return rows.map(bookingModel);
}

export async function calendarBookingsPage(db, request) {
  const query = new URL(request.url, 'http://localhost').searchParams;
  const from = query.get('from');
  const to = query.get('to');
  const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!validDay(from) || !validDay(to) || from > to) throw bad('Choose a valid calendar date range.');
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
  if (span > 62) throw bad('Choose a calendar range of 63 days or fewer.');
  const offset = integer(query.get('offset') ?? 0, 'Calendar page', 0, 1000000);
  const [rows] = await db.execute(`SELECT * FROM bookings WHERE booking_date BETWEEN ? AND ?
    ORDER BY booking_date, start_minute, id LIMIT 201 OFFSET ?`, [from, to, offset]);
  return { bookings: rows.slice(0, 200).map(bookingModel), nextOffset: rows.length > 200 ? offset + 200 : null };
}

function bookingModel(row) {
  const submittedFacts = row.submitted_fact_snapshot_json == null ? null :
    typeof row.submitted_fact_snapshot_json === 'string' ? JSON.parse(row.submitted_fact_snapshot_json) : row.submitted_fact_snapshot_json;
  return {
    id: row.id, reference: row.reference, status: row.status, name: row.customer_name, phone: row.customer_phone, email: row.customer_email,
    serviceId: row.service_id, serviceName: row.service_name, therapistId: row.therapist_id, therapistName: row.therapist_name,
    date: row.booking_date, time: `${String(Math.floor(row.start_minute / 60)).padStart(2, '0')}:${String(row.start_minute % 60).padStart(2, '0')}`,
    people: row.people, notes: row.notes, createdAt: row.created_at,
    submittedFacts, currentHeldEndMinute: row.end_minute,
  };
}

async function authenticate(db, request, response, input) {
  checkOrigin(request);
  rateLimit(request, 'admin-login', 8, 15 * 60 * 1000);
  const loginEmail = email(input.email, true);
  await countAdminLoginAttempt(db, loginEmail, request);
  const password = string(input.password, 'Password', 200);
  const expectedRole = input.expectedRole == null ? null : string(input.expectedRole, 'Account type', 20);
  if (expectedRole && !['STAFF', 'SUPER_ADMIN'].includes(expectedRole)) throw bad('Choose a valid account type.');
  const raw = randomToken();
  const csrfToken = randomToken();
  const connection = await db.getConnection();
  let user;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id, email, display_name, password_hash, role, must_change_password, active FROM admin_users WHERE email = ? FOR UPDATE', [loginEmail]);
    user = rows[0];
    if (!user || !user.active || (expectedRole && user.role !== expectedRole) || !verifyPassword(password, user.password_hash)) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email, password or account type is incorrect.');
    }
    // Reset/disable holds this same row before deleting sessions. A login
    // either uses the newest credentials or its issued session is revoked.
    await connection.execute('INSERT INTO admin_sessions (token_hash, admin_id, csrf_token, expires_at) VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY))', [hashToken(raw), user.id, csrfToken]);
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
  json(response, 200, { data: { admin: adminData(user), csrfToken } }, { 'Set-Cookie': sessionCookie(request, raw, oneDay) });
}

async function bootstrapAvailable(db) {
  if (!process.env.CMS_SETUP_TOKEN || process.env.CMS_SETUP_TOKEN.length < 32) return false;
  const [[row]] = await db.query('SELECT COUNT(*) AS n FROM admin_users');
  return row.n === 0;
}

async function bootstrap(db, request, response, input) {
  checkOrigin(request);
  rateLimit(request, 'admin-bootstrap', 5, 60 * 60 * 1000);
  if (!await bootstrapAvailable(db)) throw new HttpError(404, 'SETUP_CLOSED', 'Admin setup is not available.');
  const supplied = string(input.setupToken, 'Setup token', 200);
  const expected = process.env.CMS_SETUP_TOKEN;
  if (supplied.length !== expected.length || !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) throw new HttpError(401, 'INVALID_SETUP_TOKEN', 'Setup token is incorrect.');
  const loginEmail = email(input.email, true);
  const password = newPassword(input.password);
  const displayName = string(input.displayName || 'Casa Hijama Admin', 'Display name', 140);
  const connection = await db.getConnection();
  try {
    const [[lock]] = await connection.query('SELECT GET_LOCK(?, 10) AS acquired', ['casa_admin_bootstrap']);
    if (lock.acquired !== 1) throw new HttpError(503, 'SETUP_BUSY', 'Setup is busy. Try again.');
    const [[count]] = await connection.query('SELECT COUNT(*) AS n FROM admin_users');
    if (count.n !== 0) throw new HttpError(409, 'SETUP_CLOSED', 'An admin account already exists.');
    await connection.execute("INSERT INTO admin_users (email, password_hash, display_name, role, must_change_password) VALUES (?, ?, ?, 'SUPER_ADMIN', 1)", [loginEmail, passwordHash(password), displayName]);
    return json(response, 201, { data: { created: true } });
  } finally {
    try { await connection.query('SELECT RELEASE_LOCK(?)', ['casa_admin_bootstrap']); } catch { /* Connection may have failed. */ }
    connection.release();
  }
}

export async function handleAdmin(db, request, response, path, input) {
  const method = request.method;
  if (path === '/api/admin/bootstrap-status' && method === 'GET') return json(response, 200, { data: { available: await bootstrapAvailable(db) } });
  if (path === '/api/admin/bootstrap' && method === 'POST') return bootstrap(db, request, response, input);
  if (path === '/api/admin/login' && method === 'POST') return authenticate(db, request, response, input);
  const auth = await session(db, request);
  if (!auth) throw new HttpError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
  if (method !== 'GET') requireCsrf(request, auth);

  if (path === '/api/admin/me' && method === 'GET') return json(response, 200, { data: { admin: adminData(auth), csrfToken: auth.csrf_token } });
  if (path === '/api/admin/logout' && method === 'POST') {
    const raw = cookie(request, cookieName);
    await db.execute('DELETE FROM admin_sessions WHERE token_hash = ?', [hashToken(raw)]);
    return json(response, 200, { data: { signedOut: true } }, { 'Set-Cookie': sessionCookie(request, '', 0) });
  }
  if (path === '/api/admin/change-password' && method === 'POST') {
    rateLimit(request, 'admin-password-change', 8, 15 * 60 * 1000);
    const current = string(input.currentPassword, 'Current password', 200);
    const next = newPassword(input.newPassword);
    if (current === next) throw bad('Choose a different new password.');
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      // Account reset/disable takes this same user row lock before revoking sessions.
      // Recheck both credentials and session after waiting, so an older request
      // cannot overwrite the Super Admin's newer access decision.
      const [[record]] = await connection.execute('SELECT password_hash, active FROM admin_users WHERE id = ? FOR UPDATE', [auth.id]);
      const rawSession = cookie(request, cookieName);
      if (!rawSession) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Current password or session is no longer valid. Please sign in again.');
      const [[liveSession]] = await connection.execute(
        'SELECT admin_id FROM admin_sessions WHERE admin_id = ? AND token_hash = ? AND expires_at > UTC_TIMESTAMP() FOR UPDATE',
        [auth.id, hashToken(rawSession)],
      );
      if (!record?.active || !liveSession || !verifyPassword(current, record.password_hash)) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Current password or session is no longer valid. Please sign in again.');
      }
      await connection.execute('UPDATE admin_users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [passwordHash(next), auth.id]);
      await connection.execute('DELETE FROM admin_sessions WHERE admin_id = ?', [auth.id]);
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
    return json(response, 200, { data: { changed: true, signedOut: true } }, { 'Set-Cookie': sessionCookie(request, '', 0) });
  }
  if (auth.must_change_password) throw new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your temporary password before opening the workspace.');
  if (path === '/api/admin/booking-capacity' && method === 'GET') {
    const config = await settings(db);
    const room = await runtimeCapacity(db, config.booking_enabled);
    return json(response, 200, { data: { capacityRooms: room.capacityRooms, capacityRevision: room.capacityRevision,
      savedBookingEnabled: Boolean(config.booking_enabled), activationLatch: room.activationLatch, liveReady: room.ready,
      reconciliationRequired: room.snapshot.defects.length > 0, affectedBookings: room.snapshot.defects,
      readinessReason: room.reason } });
  }
  if (path === '/api/admin/booking-capacity' && method === 'PATCH') return json(response, 200,
    { data: await saveCapacity(db, input, { id: auth.id, email: auth.email }) });
  if (path === '/api/admin/monthly-growth' && method === 'GET') {
    const url = new URL(request.url, 'http://localhost');
    return json(response, 200, { data: await monthlyGrowth(db, url.searchParams.get('month')) });
  }
  if (path === '/api/admin/order-quote-policy' && method === 'GET') return json(response, 200, { data: await orderQuotePolicy(db) });
  if (path === '/api/admin/order-quote-policy' && method === 'PUT') return json(response, 200, {
    data: await saveOrderQuotePolicy(db, input?.values ?? input, auth) });
  const orderQuoteMatch = /^\/api\/admin\/orders\/(\d+)\/quote(?:-(draft|issue|withdraw))?$/.exec(path);
  if (orderQuoteMatch) {
    const orderId = integer(orderQuoteMatch[1], 'Order', 1, Number.MAX_SAFE_INTEGER);
    const action = orderQuoteMatch[2] || 'detail';
    if (action === 'detail' && method === 'GET') return json(response, 200, { data: await adminOrderQuote(db, orderId) });
    if (action === 'draft' && method === 'PUT') return json(response, 200, { data: await saveOrderQuoteDraft(db, orderId, input, auth) });
    if (action === 'issue' && method === 'POST') return json(response, 200, { data: await issueOrderQuote(db, orderId, input, auth) });
    if (action === 'withdraw' && method === 'POST') return json(response, 200, { data: await withdrawOrderQuote(db, orderId, input, auth) });
  }
  const accessRecovery = /^\/api\/admin\/orders\/(\d+)\/(status-access-recover|quote-decision-reissue)$/.exec(path);
  if (accessRecovery && method === 'POST') {
    const orderId = integer(accessRecovery[1], 'Order', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 200, { data: accessRecovery[2] === 'status-access-recover'
      ? await recoverOrderStatusAccess(db, orderId, input, auth)
      : await reissueQuoteDecisionAccess(db, orderId, input, auth) });
  }
  const quoteDeliveryAction = /^\/api\/admin\/orders\/(\d+)\/(quote-manual-handoff|quote-email-receipt)$/.exec(path);
  if (quoteDeliveryAction && method === 'POST') {
    const orderId = integer(quoteDeliveryAction[1], 'Order', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 200, { data: quoteDeliveryAction[2] === 'quote-manual-handoff'
      ? await recordQuoteManualHandoff(db, orderId, input, auth)
      : await verifyQuoteEmailReceipt(db, orderId, input, auth) });
  }
  const quoteFollowup = /^\/api\/admin\/orders\/(\d+)\/(access-handoff|quote-correction-complete|quote-correction-target-review)$/.exec(path);
  if (quoteFollowup && method === 'POST') {
    const orderId = integer(quoteFollowup[1], 'Order', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 200, { data: quoteFollowup[2] === 'access-handoff'
      ? await recordAccessHandoff(db, orderId, input, auth)
      : quoteFollowup[2] === 'quote-correction-target-review'
        ? await reviewQuoteCorrectionTarget(db, orderId, input, auth)
        : await completeQuoteCorrection(db, orderId, input, auth) });
  }
  if (path === '/api/admin/service-facts' && method === 'GET') return json(response, 200, { data: await adminServiceFacts(db) });
  const factPreview = /^\/api\/admin\/service-facts\/proposals\/(\d+)\/preview$/.exec(path);
  if (factPreview && method === 'GET') {
    if (auth.role !== 'SUPER_ADMIN') throw denied();
    return json(response, 200, { data: await previewServiceFact(db,
      integer(factPreview[1], 'Proposal', 1, Number.MAX_SAFE_INTEGER)) });
  }
  if (path === '/api/admin/service-facts/proposals' && method === 'POST') return json(response, 201, {
    data: await proposeServiceFact(db, input, { id: auth.id, email: auth.email, role: auth.role }) });
  const factReview = /^\/api\/admin\/service-facts\/proposals\/(\d+)\/(approve|reject)$/.exec(path);
  if (factReview && method === 'POST') return json(response, 200, { data: await reviewServiceFact(db,
    integer(factReview[1], 'Proposal', 1, Number.MAX_SAFE_INTEGER), input,
    { id: auth.id, email: auth.email, role: auth.role }, factReview[2] === 'approve' ? 'APPROVED' : 'REJECTED') });
  const paymentReviewMatch = /^\/api\/admin\/orders\/(\d+)\/reconcile-payment$/.exec(path);
  if (paymentReviewMatch && method === 'POST') {
    rateLimit(request, 'payment-review-reconcile', 12, 60 * 60 * 1000);
    return json(response, 200, { data: await reconcilePaymentReview(db,
      integer(paymentReviewMatch[1], 'Order', 1, Number.MAX_SAFE_INTEGER), input, auth) });
  }
  if (path === '/api/admin/business-profile/history' && method === 'GET') {
    const [rows] = await db.query(`SELECT id,actor_email,details_json,created_at FROM admin_audit_events
      WHERE action='BUSINESS_PROFILE_UPDATED' ORDER BY id DESC LIMIT 10`);
    return json(response, 200, { data: { history: rows.map(row => {
      const details = JSON.parse(row.details_json);
      return { id: row.id, actorEmail: row.actor_email, createdAt: row.created_at,
        before: details.businessProfileBefore, after: details.businessProfileAfter };
    }) } });
  }
  if (path === '/api/admin/media' && method === 'GET') return json(response, 200, { data: await listMedia(db) });
  if (path === '/api/admin/media' && method === 'POST') {
    rateLimit(request, 'admin-media-upload', 20, 60 * 60 * 1000);
    const image = await readMediaUploadBody(request);
    return json(response, 201, { data: await saveMedia(db, image, { id: auth.id, email: auth.email }) });
  }
  const mediaDelete = /^\/api\/admin\/media\/([1-9]\d*)$/.exec(path);
  if (mediaDelete && method === 'DELETE') {
    const id = integer(mediaDelete[1], 'Image', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 200, { data: await deleteUnusedMedia(db, id, { id: auth.id, email: auth.email }) });
  }
  if (await handleContentCms(db, request, response, path, input, auth)) return;
  if (path === '/api/admin/audit' && method === 'GET') {
    if (auth.role !== 'SUPER_ADMIN') throw denied();
    const beforeId = new URL(request.url, 'http://localhost').searchParams.get('beforeId');
    return json(response, 200, { data: await listAdminAudit(db, { beforeId }) });
  }
  if (path === '/api/admin/export' && method === 'POST') {
    if (auth.role !== 'SUPER_ADMIN') throw denied();
    if (input?.confirmSensitive !== true) throw bad('Confirm that the export contains private client information.');
    await recordAdminAudit(db, { actor: { id: auth.id, email: auth.email }, action: 'EXPORT_REQUESTED', subjectType: 'BUSINESS_DATA' });
    return sendBusinessExport(db, response);
  }
  if (path === '/api/admin/users' || /^\/api\/admin\/users\/\d+$/.test(path)) {
    if (auth.role !== 'SUPER_ADMIN') throw denied();
    if (path === '/api/admin/users' && method === 'GET') {
      const [users] = await db.query('SELECT id, email, display_name, role, active, created_at FROM admin_users ORDER BY id');
      return json(response, 200, { data: { users: users.map(accountData) } });
    }
    if (path === '/api/admin/users' && method === 'POST') {
      if (input.role !== 'STAFF' || input.active !== true) throw bad('New client accounts must be active staff accounts.');
      const loginEmail = email(input.email, true);
      const displayName = string(input.displayName, 'Display name', 140);
      const password = newPassword(input.password);
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        const [created] = await connection.execute("INSERT INTO admin_users (email, password_hash, display_name, role, active, must_change_password) VALUES (?, ?, ?, 'STAFF', 1, 1)", [loginEmail, passwordHash(password), displayName]);
        await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'STAFF_CREATED', subjectType: 'ADMIN_USER', subjectId: created.insertId });
        await connection.commit();
        return json(response, 201, { data: { id: created.insertId, created: true } });
      } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'ACCOUNT_EXISTS', 'An account with this email already exists.');
        throw error;
      } finally { connection.release(); }
    }
    const match = /^\/api\/admin\/users\/(\d+)$/.exec(path);
    if (match && method === 'PATCH') {
      const id = integer(match[1], 'Account', 1, Number.MAX_SAFE_INTEGER);
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute('SELECT * FROM admin_users WHERE id = ? FOR UPDATE', [id]);
        if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Account not found.');
        const row = rows[0];
        if (input.role !== undefined && input.role !== row.role) throw bad('Account roles cannot be changed here.');
        const loginEmail = input.email === undefined ? row.email : email(input.email, true);
        const displayName = input.displayName === undefined ? row.display_name : string(input.displayName, 'Display name', 140);
        const active = input.active === undefined ? Boolean(row.active) : input.active;
        if (typeof active !== 'boolean') throw bad('Account status must be active or inactive.');
        const reactivating = !Boolean(row.active) && active;
        if (!active && id === auth.id) throw new HttpError(409, 'SELF_DEACTIVATION', 'You cannot deactivate your own account.');
        if (!active && row.role === 'SUPER_ADMIN') {
          const [[count]] = await connection.query("SELECT COUNT(*) AS n FROM admin_users WHERE role = 'SUPER_ADMIN' AND active = 1");
          if (Number(count.n) <= 1) throw new HttpError(409, 'LAST_SUPER_ADMIN', 'The last active Super Admin cannot be deactivated.');
        }
        const replacingPassword = input.password !== undefined && input.password !== '';
        if (reactivating && !replacingPassword) throw bad('Set a new temporary password before restoring this account.');
        const hash = replacingPassword ? passwordHash(newPassword(input.password)) : row.password_hash;
        await connection.execute('UPDATE admin_users SET email = ?, display_name = ?, active = ?, password_hash = ?, must_change_password = ? WHERE id = ?', [loginEmail, displayName, active ? 1 : 0, hash, replacingPassword ? 1 : row.must_change_password, id]);
        if (replacingPassword || !active || reactivating) await connection.execute('DELETE FROM admin_sessions WHERE admin_id = ?', [id]);
        await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: reactivating ? 'STAFF_REACTIVATED' : replacingPassword ? 'STAFF_PASSWORD_RESET' : 'STAFF_UPDATED', subjectType: 'ADMIN_USER', subjectId: id, details: { changedFields: Object.keys(input).filter(key => key !== 'password'), active, temporaryPasswordIssued: reactivating } });
        await connection.commit();
        return json(response, 200, { data: { id, saved: true, sessionsRevoked: replacingPassword || !active || reactivating, mustChangePassword: reactivating } });
      } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'ACCOUNT_EXISTS', 'An account with this email already exists.');
        throw error;
      } finally { connection.release(); }
    }
  }
  if (path === '/api/admin/body-checkins' && method === 'GET') {
    const newOnly = new URL(request.url, 'http://localhost').searchParams.get('status') === 'NEW';
    const offset = adminListOffset(request);
    const [fetched] = await db.execute(`SELECT c.id, c.reference, c.status, c.region, c.selected_regions_json, c.duration, c.symptoms, c.goal, c.safety,
      c.first_name, c.surname, c.email, c.phone, c.consent_health_at, c.created_at, c.updated_at,
      b.id AS linked_booking_id, b.reference AS linked_booking_reference, b.status AS linked_booking_status
      FROM body_checkins c LEFT JOIN bookings b ON b.body_checkin_id = c.id
      ${newOnly ? "WHERE c.status = 'NEW' " : ''}ORDER BY c.created_at DESC, c.id DESC LIMIT 201 OFFSET ?`, [offset]);
    const rows = fetched.slice(0, 200);
    return json(response, 200, { data: { checkins: rows.map(row => ({
      id: row.id, reference: row.reference, status: row.status, region: row.region,
      selectedRegions: row.selected_regions_json == null ? [row.region] : typeof row.selected_regions_json === 'string' ? JSON.parse(row.selected_regions_json) : row.selected_regions_json,
      answers: { duration: row.duration, symptoms: row.symptoms, goal: row.goal, safety: row.safety },
      firstName: row.first_name, surname: row.surname, email: row.email, phone: row.phone,
      consentHealthAt: row.consent_health_at, createdAt: row.created_at, updatedAt: row.updated_at,
      linkedBooking: row.linked_booking_id == null ? null : { id: row.linked_booking_id,
        reference: row.linked_booking_reference, status: row.linked_booking_status },
    })), nextOffset: fetched.length > 200 ? offset + 200 : null } });
  }
  const checkinMatch = /^\/api\/admin\/body-checkins\/(\d+)$/.exec(path);
  if (checkinMatch && method === 'PATCH') {
    const id = integer(checkinMatch[1], 'Check-in', 1, Number.MAX_SAFE_INTEGER);
    const status = string(input.status, 'Status', 32);
    if (!['NEW', 'CONTACTED', 'RESOLVED'].includes(status)) throw bad('Choose a valid check-in status.');
    const data = await auditedWrite(db, auth, 'CHECKIN_STATUS_CHANGED', 'BODY_CHECKIN', async connection => {
      const [[row]] = await connection.execute('SELECT status FROM body_checkins WHERE id = ? FOR UPDATE', [id]);
      if (!row) throw new HttpError(404, 'NOT_FOUND', 'Check-in not found.');
      await connection.execute('UPDATE body_checkins SET status = ? WHERE id = ?', [status, id]);
      return { subjectId: id, details: { fromStatus: row.status, toStatus: status }, data: { id, status } };
    });
    return json(response, 200, { data });
  }
  if (path === '/api/admin/enquiries' && method === 'GET') {
    const query = new URL(request.url, 'http://localhost').searchParams;
    const newOnly = query.get('status') === 'NEW';
    const enquiryId = query.has('enquiryId') ? integer(query.get('enquiryId'), 'Enquiry', 1, Number.MAX_SAFE_INTEGER) : null;
    const offset = enquiryId ? 0 : adminListOffset(request);
    const [fetched] = enquiryId
      ? await db.execute('SELECT id, reference, customer_name, customer_email, customer_phone, category, message, status, created_at, updated_at FROM enquiries WHERE id=?', [enquiryId])
      : await db.execute(`SELECT id, reference, customer_name, customer_email, customer_phone, category, message, status, created_at, updated_at FROM enquiries ${newOnly ? "WHERE status = 'NEW' " : ''}ORDER BY created_at DESC, id DESC LIMIT 201 OFFSET ?`, [offset]);
    if (enquiryId && !fetched.length) throw new HttpError(404, 'NOT_FOUND', 'Linked enquiry not found.');
    return json(response, 200, { data: { enquiries: fetched.slice(0, 200).map(row => ({ id: row.id, reference: row.reference, name: row.customer_name, email: row.customer_email, phone: row.customer_phone, category: row.category, message: row.message, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at })), nextOffset: !enquiryId && fetched.length > 200 ? offset + 200 : null } });
  }
  const enquiryMatch = /^\/api\/admin\/enquiries\/(\d+)$/.exec(path);
  if (enquiryMatch && method === 'PATCH') {
    const id = integer(enquiryMatch[1], 'Enquiry', 1, Number.MAX_SAFE_INTEGER);
    const status = string(input.status, 'Status', 20);
    if (!['NEW', 'CONTACTED', 'RESOLVED'].includes(status)) throw bad('Choose a valid enquiry status.');
    const data = await auditedWrite(db, auth, 'ENQUIRY_STATUS_CHANGED', 'ENQUIRY', async connection => {
      const [[row]] = await connection.execute('SELECT status FROM enquiries WHERE id = ? FOR UPDATE', [id]);
      if (!row) throw new HttpError(404, 'NOT_FOUND', 'Enquiry not found.');
      await connection.execute('UPDATE enquiries SET status = ? WHERE id = ?', [status, id]);
      return { subjectId: id, details: { fromStatus: row.status, toStatus: status }, data: { id, status } };
    });
    return json(response, 200, { data });
  }
  if (path === '/api/admin/dashboard' && method === 'GET') {
    const [[o]] = await db.query("SELECT COUNT(*) AS n FROM orders WHERE status = 'REQUESTED'");
    const [[b]] = await db.query("SELECT COUNT(*) AS n FROM bookings WHERE status = 'REQUESTED'");
    const [[p]] = await db.query(`SELECT COUNT(*) AS n FROM products p WHERE p.active = 1 AND p.stock_quantity IS NOT NULL
      AND GREATEST(0, p.stock_quantity - ${reservedStockSql}) <= 3`);
    const [[e]] = await db.query("SELECT COUNT(*) AS n FROM enquiries WHERE status = 'NEW'");
    const [[c]] = await db.query("SELECT COUNT(*) AS n FROM body_checkins WHERE status = 'NEW'");
    const [[bookingNotices]] = await db.query(`SELECT COUNT(*) AS n FROM notification_outbox WHERE ${notificationIssueSql}`);
    const [[orderNotices]] = await db.query(`SELECT COUNT(*) AS n FROM order_notice_outbox j WHERE ${orderNoticeIssueSql}`);
    return json(response, 200, { data: { pendingOrders: o.n, pendingBookings: b.n, lowStock: p.n,
      newEnquiries: e.n, newCheckins: c.n, notificationIssues: Number(bookingNotices.n) + Number(orderNotices.n) } });
  }
  if (path === '/api/admin/products' && method === 'GET') {
    const [rows] = await db.query(`SELECT p.*, ${reservedStockSql} AS reserved_quantity FROM products p ORDER BY p.id`);
    const extras = await extraProductImages(db);
    return json(response, 200, { data: { products: rows.map(row => productModel(row, extras)), categories: await listProductCategories(db, true) } });
  }
  if (path === '/api/admin/shopping-intents' && method === 'GET') return json(response, 200, { data: { intents: await listGuidanceIntents(db) } });
  if (path === '/api/admin/shopping-intents' && method === 'POST') {
    const value = intentInput(input);
    try {
      const data = await auditedWrite(db, auth, 'SHOPPING_INTENT_CREATED', 'PRODUCT_CATEGORY', async connection => {
        const [created] = await connection.execute('INSERT INTO shopping_intents (slug,label,intro,sort_order,active) VALUES (?,?,?,?,?)',
          [value.slug, value.label, value.intro, value.sortOrder, value.active ? 1 : 0]);
        return { subjectId: created.insertId, data: { id: created.insertId, revision: 1 } };
      });
      return json(response, 201, { data });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'INTENT_EXISTS', 'That shopping need identifier already exists.');
      throw error;
    }
  }
  const intentMatch = /^\/api\/admin\/shopping-intents\/(\d+)$/.exec(path);
  if (intentMatch && method === 'PATCH') {
    const id = integer(intentMatch[1], 'Shopping need', 1, 1000000);
    const expected = integer(input.expectedRevision, 'Saved shopping need revision', 1, 1000000000);
    const value = intentInput(input);
    let data;
    try { data = await auditedWrite(db, auth, 'SHOPPING_INTENT_UPDATED', 'PRODUCT_CATEGORY', async connection => {
      const [[row]] = await connection.execute('SELECT * FROM shopping_intents WHERE id=? FOR UPDATE', [id]);
      if (!row) throw new HttpError(404, 'NOT_FOUND', 'Shopping need not found.');
      if (Number(row.revision) !== expected) throw new HttpError(409, 'INTENT_STALE', 'This shopping need changed. Check the saved version before updating it.', { revision: Number(row.revision) });
      if (row.slug !== value.slug) throw bad('The shopping need identifier cannot be changed.');
      const wordingChanged = row.label !== value.label || row.intro !== value.intro;
      await connection.execute(`UPDATE shopping_intents SET label=?,intro=?,sort_order=?,active=?,revision=revision+1,wording_revision=wording_revision+${wordingChanged ? 1 : 0} WHERE id=?`,
        [value.label, value.intro, value.sortOrder, value.active ? 1 : 0, id]);
      return { subjectId: id, details: { revision: expected + 1 }, data: { id, revision: expected + 1 } };
    }); } catch (error) {
      if (error.code === 'INTENT_STALE') await recordAdminAudit(db, { actor: { id: auth.id, email: auth.email }, action: 'SHOPPING_INTENT_CONFLICT', subjectType: 'PRODUCT_CATEGORY', subjectId: id, details: { revision: error.details?.revision } });
      throw error;
    }
    return json(response, 200, { data });
  }
  const guidanceMatch = /^\/api\/admin\/products\/(\d+)\/guidance$/.exec(path);
  if (guidanceMatch && method === 'GET') return json(response, 200, { data: await getProductGuidance(db, integer(guidanceMatch[1], 'Product', 1, 1000000)) });
  if (guidanceMatch && method === 'PUT') {
    const id = integer(guidanceMatch[1], 'Product', 1, 1000000);
    let data;
    try { data = await auditedWrite(db, auth, 'PRODUCT_GUIDANCE_SAVED', 'PRODUCT', async connection => ({
        subjectId: id, data: await saveProductGuidance(connection, id, input, auth.id),
        details: { revision: Number(input.expectedRevision) + 1 },
      }));
    } catch (error) {
      if (error.code === 'GUIDANCE_STALE') await recordAdminAudit(db, { actor: { id: auth.id, email: auth.email }, action: 'PRODUCT_GUIDANCE_CONFLICT', subjectType: 'PRODUCT', subjectId: id, details: { revision: error.details?.revision } });
      throw error;
    }
    return json(response, 200, { data });
  }
  if (path === '/api/admin/product-categories' && method === 'POST') {
    const slug = categorySlug(input.slug);
    const details = categoryDetails(input);
    let data;
    try {
      data = await auditedWrite(db, auth, 'PRODUCT_CATEGORY_CREATED', 'PRODUCT_CATEGORY', async connection => {
        await connection.execute('INSERT INTO product_categories (slug,label,description,sort_order,active) VALUES (?,?,?,?,?)',
          [slug, details.label, details.description, details.sortOrder, details.active ? 1 : 0]);
        return { subjectId: slug, data: { slug, created: true } };
      });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'CATEGORY_EXISTS', 'That category identifier already exists.');
      throw error;
    }
    return json(response, 201, { data });
  }
  const categoryMatch = /^\/api\/admin\/product-categories\/([a-z][a-z0-9-]{1,39})$/.exec(path);
  if (categoryMatch && method === 'PATCH') {
    const slug = categorySlug(categoryMatch[1]);
    const details = categoryDetails(input);
    const data = await auditedWrite(db, auth, 'PRODUCT_CATEGORY_UPDATED', 'PRODUCT_CATEGORY', async connection => {
      const [rows] = await connection.execute('SELECT * FROM product_categories WHERE slug=? FOR UPDATE', [slug]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Product category not found.');
      if (!details.active) await assertCategoryMayHide(connection, slug);
      await connection.execute('UPDATE product_categories SET label=?,description=?,sort_order=?,active=? WHERE slug=?',
        [details.label, details.description, details.sortOrder, details.active ? 1 : 0, slug]);
      return { subjectId: slug, data: { slug, saved: true } };
    });
    return json(response, 200, { data });
  }
  if (path === '/api/admin/products' && method === 'POST') {
    const p = productPayload(input);
    const data = await auditedWrite(db, auth, 'PRODUCT_CREATED', 'PRODUCT', async connection => {
      await assertProductPhotos(connection, p.photos);
      await assertProductCategory(connection, p.cat);
      if (p.featured) {
        const issue = spotlightIneligibility(p);
        if (issue) throw new HttpError(409, 'SPOTLIGHT_NOT_READY', issue);
        await connection.execute('UPDATE products SET featured=0 WHERE featured=1');
      }
      const [result] = await connection.execute(`INSERT INTO products (name, category, description, price_cents, price_label, image, photo_alt, stock_status, stock_quantity, active, featured)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [p.name, p.cat, p.desc, p.priceCents, p.priceLabel, p.image, p.photoAlt, p.stockStatus, p.stockQuantity, p.active ? 1 : 0, p.featured ? 1 : 0]);
      await saveProductImages(connection, result.insertId, p.photos);
      return { subjectId: result.insertId, details: { spotlightSelected: p.featured }, data: { id: result.insertId, spotlightSelected: p.featured } };
    });
    return json(response, 201, { data });
  }
  const productMatch = /^\/api\/admin\/products\/(\d+)$/.exec(path);
  if (productMatch && method === 'PATCH') {
    const id = integer(productMatch[1], 'Product', 1, 1000000);
    const data = await auditedWrite(db, auth, 'PRODUCT_UPDATED', 'PRODUCT', async connection => {
      const [rows] = await connection.execute('SELECT * FROM products WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
      const previousPhotos = productImages(rows[0], await extraProductImages(connection));
      const beforeHash = productFactsHash(rows[0], previousPhotos);
      const p = productPayload(input, rows[0], previousPhotos);
      await assertProductCategory(connection, p.cat, rows[0].category);
      await assertProductPhotos(connection, p.photos);
      const held = (await reservedStock(connection, [id])).get(id) || 0;
      if (held && (p.stockQuantity == null || p.stockQuantity < held)) throw new HttpError(409, 'STOCK_RESERVED', `${held} units are held for confirmed orders. Set on-hand stock to at least that amount or resolve those orders first.`);
      let spotlightCleared = false;
      if (p.featured) {
        const available = p.stockQuantity == null ? null : p.stockQuantity - held;
        const issue = spotlightIneligibility(p, available);
        if (issue && !rows[0].featured) throw new HttpError(409, 'SPOTLIGHT_NOT_READY', issue);
        if (issue) { p.featured = false; spotlightCleared = true; }
        else await connection.execute('UPDATE products SET featured=0 WHERE featured=1 AND id<>?', [id]);
      }
      await connection.execute(`UPDATE products SET name=?, category=?, description=?, price_cents=?, price_label=?, image=?, photo_alt=?, stock_status=?, stock_quantity=?, active=?, featured=? WHERE id=?`,
        [p.name, p.cat, p.desc, p.priceCents, p.priceLabel, p.image, p.photoAlt, p.stockStatus, p.stockQuantity, p.active ? 1 : 0, p.featured ? 1 : 0, id]);
      await saveProductImages(connection, id, p.photos);
      const [[updated]] = await connection.execute('SELECT * FROM products WHERE id=?', [id]);
      if (beforeHash !== productFactsHash(updated, productImages(updated, await extraProductImages(connection)))) {
        await connection.execute('INSERT IGNORE INTO product_guidance_revisions (product_id,revision,facts_revision) VALUES (?,0,0)', [id]);
        await connection.execute('UPDATE product_guidance_revisions SET facts_revision=facts_revision+1 WHERE product_id=?', [id]);
      }
      return { subjectId: id, details: { changedFields: Object.keys(input), spotlightSelected: p.featured, spotlightCleared }, data: { id, saved: true, spotlightSelected: p.featured, spotlightCleared } };
    });
    return json(response, 200, { data });
  }
  if (path === '/api/admin/orders' && method === 'GET') {
    const requestedOnly = new URL(request.url, 'http://localhost').searchParams.get('status') === 'REQUESTED';
    const query = new URL(request.url, 'http://localhost').searchParams;
    const orderId = query.has('orderId') ? integer(query.get('orderId'), 'Order', 1, Number.MAX_SAFE_INTEGER) : null;
    const result = await orders(db, adminListOffset(request), orderId, requestedOnly);
    if (orderId && !result.orders.length) throw new HttpError(404, 'NOT_FOUND', 'Linked order not found.');
    return json(response, 200, { data: result });
  }
  const orderMatch = /^\/api\/admin\/orders\/(\d+)$/.exec(path);
  const fulfilmentMatch = /^\/api\/admin\/orders\/(\d+)\/fulfilment-proof$/.exec(path);
  if (fulfilmentMatch && method === 'POST') {
    const id = integer(fulfilmentMatch[1], 'Order', 1, Number.MAX_SAFE_INTEGER);
    const data = await auditedWrite(db, auth, 'ORDER_FULFILMENT_PROOF_UPDATED', 'ORDER', async connection => {
      const [[order]] = await connection.execute('SELECT status,fulfillment_method FROM orders WHERE id=? FOR UPDATE', [id]);
      if (!order) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
      if (order.status !== 'FULFILLED') throw new HttpError(409, 'ORDER_STATE', 'Only a fulfilled order can have its completion proof reviewed.');
      const [[prior]] = await connection.execute('SELECT source FROM order_fulfillment_records WHERE order_id=? FOR UPDATE', [id]);
      const mode = prior ? 'CORRECTION' : 'LEGACY_REVIEW';
      const proof = prior
        ? await correctFulfilmentProof(connection, id, auth.id, input, order.fulfillment_method)
        : await recordLegacyFulfilmentProof(connection, id, auth.id, input, order.fulfillment_method);
      await advanceOrderNoticeVersion(connection, id, mode === 'CORRECTION' ? 'PROOF_CORRECTED' : 'LEGACY_REVIEW');
      return { subjectId: id, details: { fromStatus: 'FULFILLED', toStatus: 'FULFILLED',
        fulfilment: { method: proof.method, recipientName: proof.recipientName, reference: proof.reference,
          reason: proof.reason || 'Historical completion reviewed after migration', mode, recordedByAdminId: auth.id } },
      data: { id, status: 'FULFILLED', proofMode: mode } };
    });
    return json(response, 200, { data });
  }
  if (orderMatch && method === 'PATCH') {
    const id = integer(orderMatch[1], 'Order', 1, Number.MAX_SAFE_INTEGER);
    const data = await auditedWrite(db, auth, 'ORDER_UPDATED', 'ORDER', async connection => {
      const [rows] = await connection.execute('SELECT status, payment_link, known_subtotal_cents, has_unknown_prices, fulfillment_method, quote_manual_link_clearance FROM orders WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
      if (rows[0].status === 'CANCELLED') {
        const [[closedAttempt]] = await connection.execute('SELECT state FROM payment_attempts WHERE order_id=? FOR UPDATE', [id]);
        if (closedAttempt?.state === 'RECONCILED_CANCELLED') {
          throw new HttpError(409, 'PROVIDER_REVIEW_CLOSED', 'This provider-reviewed checkout is closed. A new signed payment notice will reopen it for review.');
        }
      }
      const status = input.status === undefined ? rows[0].status : string(input.status, 'Status', 32);
      if (rows[0].status === 'FULFILLED' && status === 'FULFILLED') {
        throw new HttpError(409, 'ALREADY_FULFILLED', 'This order is already fulfilled. Review its saved completion evidence before any change.');
      }
      const hasQuote = await quoteExists(connection, id);
      if (hasQuote) {
        if (input.paymentLink !== undefined || ['AWAITING_PAYMENT','PAID','FULFILLED'].includes(status)) {
          throw new HttpError(409, 'QUOTED_PAYMENT_GATED', 'This order has a quote. Existing payment links and paid status cannot use the original subtotal.');
        }
        if (rows[0].status === 'REQUESTED' && status === 'CONFIRMED') {
          const [[currentQuote]] = await connection.execute('SELECT state FROM order_quote_versions WHERE order_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE', [id]);
          if (currentQuote?.state !== 'ACCEPTED') throw new HttpError(409, 'QUOTE_NOT_ACCEPTED', 'Wait for acceptance of the current quote before confirming stock.');
        }
      }
      if (['PAID', 'CANCELLED'].includes(status) && status !== rows[0].status) {
        const [[attempt]] = await connection.execute('SELECT state FROM payment_attempts WHERE order_id=? FOR UPDATE', [id]);
        if (attempt && ['CREATING', 'READY', 'EXPIRY_REVIEW'].includes(attempt.state)) {
          throw new HttpError(409, 'CHECKOUT_IN_PROGRESS', 'A hosted test checkout may still succeed. Review its payment status before recording payment or cancelling this order.');
        }
      }
      const paymentEvidence = validateOrderTransition(rows[0].status, status, input.paymentEvidence,
        { knownSubtotalCents: rows[0].known_subtotal_cents, hasUnknownPrices: Boolean(rows[0].has_unknown_prices), fulfillmentMethod: rows[0].fulfillment_method });
      let stockChange = null;
      let fulfilmentProof = null;
      if (rows[0].status === 'REQUESTED' && status === 'CONFIRMED') {
        const stock = await lockOrderStock(connection, id);
        assertStockCanReserve(stock);
        stockChange = 'HELD';
      } else if (status === 'FULFILLED' && rows[0].status === 'PAID') {
        fulfilmentProof = await insertFulfilmentProof(connection, id, auth.id, input.fulfilmentEvidence, rows[0].fulfillment_method);
        const stock = await lockOrderStock(connection, id);
        await fulfilReservedStock(connection, stock);
        stockChange = 'DEDUCTED';
      } else if (status === 'CANCELLED' && ['CONFIRMED', 'AWAITING_PAYMENT'].includes(rows[0].status)) {
        stockChange = 'RELEASED';
      }
      let paymentLink = input.paymentLink === undefined ? rows[0].payment_link : string(input.paymentLink, 'Payment link', 1000, false) || null;
      if (paymentLink) {
        let parsed;
        try { parsed = new URL(paymentLink); } catch { throw bad('Enter a valid payment link.'); }
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw bad('Payment link must use HTTPS.');
        paymentLink = parsed.toString();
      }
      await connection.execute('UPDATE orders SET status = ?, payment_link = ?, quote_manual_link_clearance = ? WHERE id = ?',
        [status, paymentLink, input.paymentLink === undefined ? rows[0].quote_manual_link_clearance : 0, id]);
      if (status !== rows[0].status) await advanceOrderNoticeVersion(connection, id, 'ORDER_STATUS_CHANGED');
      const communication = fulfilmentProof ? await enqueueOrderCompletionNotice(connection, id) : null;
      return { subjectId: id, details: {
        changedFields: Object.keys(input), fromStatus: rows[0].status, toStatus: status, ...(stockChange ? { stockChange } : {}),
        ...(paymentEvidence ? { reason: `Staff recorded ${paymentEvidence.method} payment of ZAR ${paymentEvidence.amount}; reference ${paymentEvidence.reference}. Gateway verification not performed.`,
          payment: { ...paymentEvidence, verification: 'STAFF_RECORDED' } } : {}),
        ...(fulfilmentProof ? { fulfilment: { ...fulfilmentProof, recordedByAdminId: auth.id, communication } } : {}),
      }, data: { id, status, paymentLink, communication } };
      // Read committed: after waiting for the product lock, count stock another order has just reserved.
    }, { readCommitted: true });
    return json(response, 200, { data });
  }
  if (path === '/api/admin/bookings/resolve-request' && method === 'POST') {
    rateLimit(request, 'admin-booking-request-resolve', 30, 60 * 1000);
    const key = requestId(input.requestId);
    if (!key) throw bad('Request ID is required.');
    const connection = await db.getConnection();
    let locked = false, inTransaction = false;
    try {
      await acquireScheduleLock(connection); locked = true;
      await connection.beginTransaction(); inTransaction = true;
      const [booked] = await connection.execute('SELECT * FROM bookings WHERE request_id=? LIMIT 1', [key]);
      if (booked.length) {
        await connection.commit(); inTransaction = false;
        response.setHeader('Cache-Control', 'no-store');
        return json(response, 200, { data: { state: 'booked', booking: bookingModel(booked[0]) } });
      }
      const [existingFence] = await connection.execute('SELECT request_id FROM booking_request_fences WHERE request_id=? LIMIT 1', [key]);
      if (!existingFence.length) {
        await connection.execute('INSERT INTO booking_request_fences (request_id,closed_by_admin_id) VALUES (?,?)', [key, auth.id]);
        await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'STAFF_BOOKING_REQUEST_CLOSED', subjectType: 'BOOKING_REQUEST', subjectId: key,
          details: { reason: 'Staff resolved an uncertain booking result before starting a new request.' } });
      }
      await connection.commit(); inTransaction = false;
      response.setHeader('Cache-Control', 'no-store');
      return json(response, 200, { data: { state: 'closed', booking: null } });
    } catch (error) { if (inTransaction) await connection.rollback(); throw error; }
    finally { if (locked) await releaseScheduleLock(connection); connection.release(); }
  }
  if (path === '/api/admin/bookings' && method === 'GET') {
    const query = new URL(request.url, 'http://localhost').searchParams;
    if (query.has('upcoming')) return json(response, 200, { data: { bookings: await upcomingBookings(db) } });
    if (query.has('requested')) {
      const offset = adminListOffset(request);
      const [rows] = await db.execute(`SELECT * FROM bookings WHERE status = 'REQUESTED'
        ORDER BY booking_date, start_minute, id LIMIT 201 OFFSET ?`, [offset]);
      return json(response, 200, { data: { bookings: rows.slice(0, 200).map(bookingModel), nextOffset: rows.length > 200 ? offset + 200 : null } });
    }
    return json(response, 200, { data: query.has('from') || query.has('to')
      ? await calendarBookingsPage(db, request) : { bookings: await bookings(db) } });
  }
  if (path === '/api/admin/bookings' && method === 'POST') {
    if (input.staffAcknowledgement !== true) throw bad('Confirm that you have explained this pending appointment request to the client.');
    const { replayed, ...result } = await createBooking(db, input, { includeReplayStatus: true });
    const [rows] = await db.execute('SELECT id FROM bookings WHERE request_id = ?', [input.requestId]);
    const id = Number(rows[0]?.id);
    if (!id) throw new HttpError(503, 'BOOKING_LOOKUP_FAILED', 'The request may have saved. Check the calendar before trying again.');
    if (!replayed) await recordAdminAudit(db, { actor: { id: auth.id, email: auth.email }, action: 'STAFF_BOOKING_REQUESTED', subjectType: 'BOOKING', subjectId: id,
      details: { reason: 'Staff acknowledged this pending request with the client.' } });
    return json(response, 201, { data: { ...result, id } });
  }
  if (path === '/api/admin/notifications' && method === 'GET') {
    const issuesOnly = new URL(request.url, 'http://localhost').searchParams.get('issues') === '1';
    return json(response, 200, { data: {
      ...(await notificationStatus(db, adminListOffset(request), issuesOnly)),
      orderNotices: await orderNoticeStatus(db, adminListOffset(request, 'orderNoticeOffset'), issuesOnly),
      issuesOnly,
    } });
  }
  const orderNoticeMatch = /^\/api\/admin\/order-notices\/(\d+)\/reissue$/.exec(path);
  if (orderNoticeMatch && method === 'POST') {
    const id = integer(orderNoticeMatch[1], 'Order email job', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 201, { data: await reissueOrderNotice(db, id, input, auth) });
  }
  const handledMatch = /^\/api\/admin\/(notifications|order-notices)\/(\d+)\/handled$/.exec(path);
  if (handledMatch && method === 'POST') {
    const id = integer(handledMatch[2], 'Email job', 1, Number.MAX_SAFE_INTEGER);
    const mark = handledMatch[1] === 'notifications' ? markNotificationHandled : markOrderNoticeHandled;
    return json(response, 200, { data: await mark(db, id, { id: auth.id, email: auth.email }) });
  }
  if (path === '/api/admin/notifications/test-send' && method === 'POST') {
    if (auth.role !== 'SUPER_ADMIN') throw denied();
    return json(response, 201, { data: await sendControlledTestEmail(db, input, auth.id) });
  }
  const receiptMatch = /^\/api\/admin\/notifications\/test-sends\/(\d+)\/verify$/.exec(path);
  if (receiptMatch && method === 'POST') {
    if (auth.role !== 'SUPER_ADMIN') throw denied();
    rateLimit(request, 'admin-inbox-receipt', 12, 15 * 60 * 1000);
    const id = integer(receiptMatch[1], 'Test email', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 200, { data: await verifyInboxReceipt(db, id, input, { id: auth.id, email: auth.email }) });
  }
  const reissueMatch = /^\/api\/admin\/notifications\/(\d+)\/reissue$/.exec(path);
  if (reissueMatch && method === 'POST') {
    const id = integer(reissueMatch[1], 'Email job', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 201, { data: await reissueNotification(db, id, input, auth.id) });
  }
  const bookingDetailMatch = /^\/api\/admin\/bookings\/(\d+)$/.exec(path);
  if (bookingDetailMatch && method === 'GET') {
    const id = integer(bookingDetailMatch[1], 'Booking', 1, Number.MAX_SAFE_INTEGER);
    const [rows] = await db.execute('SELECT * FROM bookings WHERE id = ?', [id]);
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
    return json(response, 200, { data: { booking: bookingModel(rows[0]) } });
  }
  const scheduleMatch = /^\/api\/admin\/bookings\/(\d+)\/schedule$/.exec(path);
  if (scheduleMatch && method === 'GET') {
    const id = integer(scheduleMatch[1], 'Booking', 1, Number.MAX_SAFE_INTEGER);
    const query = new URL(request.url, 'http://localhost').searchParams;
    return json(response, 200, { data: await previewRescheduleStarts(db, id, Object.fromEntries(query)) });
  }
  if (scheduleMatch && method === 'PATCH') {
    const id = integer(scheduleMatch[1], 'Booking', 1, Number.MAX_SAFE_INTEGER);
    return json(response, 200, { data: await rescheduleBooking(db, id, input, { id: auth.id, email: auth.email }) });
  }
  const bookingMatch = /^\/api\/admin\/bookings\/(\d+)$/.exec(path);
  if (bookingMatch && method === 'PATCH') {
    const id = integer(bookingMatch[1], 'Booking', 1, Number.MAX_SAFE_INTEGER);
    const status = string(input.status, 'Status', 32);
    if (!['CONFIRMED', 'REJECTED', 'CANCELLED'].includes(status)) throw bad('Choose a valid appointment status.');
    const connection = await db.getConnection();
    let locked = false;
    let customerHasEmail = false;
    let noticeQueued = false;
    try {
      await acquireScheduleLock(connection);
      locked = true;
      await connection.beginTransaction();
      const [rows] = await connection.execute('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
      customerHasEmail = Boolean(rows[0].customer_email);
      const previous = rows[0].status;
      if (!['REQUESTED', 'CONFIRMED'].includes(previous) || (previous === 'CONFIRMED' && status === 'REJECTED')) throw new HttpError(409, 'INVALID_STATE', 'This appointment can no longer be changed to that status.');
      if (status === 'CONFIRMED' && previous === 'REQUESTED') {
        const booking = rows[0];
        await assertExistingBookingHold(connection, booking);
        const room = await runtimeCapacity(connection, (await settings(connection)).booking_enabled);
        assertCapacityIntegrity(room.snapshot);
        if (!room.capacityRooms) throw new HttpError(409, 'CAPACITY_NOT_SET', 'Set treatment-space capacity before confirming.');
        const ownIndexes = [];
        for (let minute = Number(booking.start_minute); minute < Number(booking.end_minute); minute += 15) ownIndexes.push(minute / 15);
        assertRoomAvailable(room.snapshot, String(booking.booking_date).slice(0,10), ownIndexes, room.capacityRooms,
          new Set([Number(booking.id)]));
        const current = await settings(connection);
        const working = await therapistWindowsFor(connection, booking.booking_date, [Number(booking.therapist_id)]);
        const studio = windowsFor(current.opening_hours, booking.booking_date);
        const held = Number(booking.end_minute);
        const start = Number(booking.start_minute);
        const [capability] = await connection.execute(`SELECT s.active AS service_active,t.active AS therapist_active,
          e.therapist_id AS eligible FROM services s JOIN therapists t ON t.id=?
          LEFT JOIN therapist_service_eligibility e ON e.service_id=s.id AND e.therapist_id=t.id
          WHERE s.id=?`, [booking.therapist_id,booking.service_id]);
        const businessDate = southAfricaDate();
        const [[offer]] = await connection.execute(`SELECT id FROM service_offers WHERE service_id=? AND active=1
          AND (effective_from IS NULL OR effective_from<=?)
          AND (effective_to IS NULL OR effective_to>=?) ORDER BY version DESC LIMIT 1`, [booking.service_id,businessDate,businessDate]);
        const valid = await calendarReady(connection) && !isClosedDate(current, booking.booking_date)
          && wholeHeldSpanFits(studio, start, held)
          && wholeHeldSpanFits(working.get(Number(booking.therapist_id)), start, held)
          && capability.length && Boolean(capability[0].service_active) && Boolean(capability[0].therapist_active)
          && capability[0].eligible != null;
        if (!valid) throw new HttpError(409, 'BOOKING_SCHEDULE_CONFLICT',
          'This appointment is no longer supported by the current studio hours, therapist or treatment setup. Review and reschedule it before confirming.',
          { affectedBookings: [{ id, reference: booking.reference, date: booking.booking_date, time: clock(start) }] });
        if (!offer && !await appointmentOfferSupported(connection, booking, Number(booking.service_id)))
          throw new HttpError(409, 'TREATMENT_OFFER_UNAVAILABLE',
            'This treatment has no current reviewed offer. The appointment was not confirmed. Review its treatment details first.');
      }
      if (status !== previous) {
        noticeQueued = true;
        const notificationVersion = Number(rows[0].notification_version) + 1;
        await connection.execute('UPDATE bookings SET status = ?, notification_version = ? WHERE id = ?', [status, notificationVersion, id]);
        await invalidateStateBoundNotices(connection, id);
        if (status === 'REJECTED' || status === 'CANCELLED') await connection.execute('DELETE FROM booking_slots WHERE booking_id = ?', [id]);
        if (status === 'CONFIRMED') await enqueueConfirmationNotices(connection, { ...rows[0], status, notification_version: notificationVersion });
        if (status === 'REJECTED' || status === 'CANCELLED') await enqueueStatusChangedNotices(connection,
          { ...rows[0], status, notification_version: notificationVersion }, previous);
        await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'BOOKING_STATUS_CHANGED', subjectType: 'BOOKING', subjectId: id, details: { fromStatus: previous, toStatus: status } });
      }
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally {
      if (locked) await releaseScheduleLock(connection);
      connection.release();
    }
    return json(response, 200, { data: { id, status,
      communication: { queued: noticeQueued, customer: noticeQueued && customerHasEmail, staff: noticeQueued, delivered: false } } });
  }
  if (path === '/api/admin/services' && method === 'GET') {
    const [rows] = await db.query('SELECT * FROM services ORDER BY sort_order, id');
    return json(response, 200, { data: { services: rows.map(row => ({ id: row.id, name: row.name, durationMinutes: row.duration_minutes, bufferMinutes: row.buffer_minutes, active: Boolean(row.active) })) } });
  }
  if (path === '/api/admin/services' && method === 'POST') {
    const name = string(input.name, 'Treatment name', 140);
    const duration = integer(input.durationMinutes, 'Duration', 15, 240);
    const buffer = integer(input.bufferMinutes ?? 60, 'Gap', 0, 180);
    if (duration % 15 || buffer % 15) throw bad('Duration and gap must use 15-minute increments.');
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [created] = await connection.execute(`INSERT INTO services (name,duration_minutes,buffer_minutes,active)
        VALUES (?,?,?,0)`, [name,duration,buffer]);
      const publicKey = `service-${created.insertId}`;
      await connection.execute('UPDATE services SET public_key=? WHERE id=?', [publicKey,created.insertId]);
      await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'SERVICE_CREATED',
        subjectType: 'SERVICE', subjectId: created.insertId, details: { changedFields: ['name','durationMinutes','bufferMinutes'] } });
      await connection.commit();
      return json(response, 201, { data: { id: created.insertId, publicKey, name, durationMinutes: duration,
        bufferMinutes: buffer, active: false, nextAction: 'Propose an offer, therapist eligibility and activation for review.' } });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }
  const serviceMatch = /^\/api\/admin\/services\/(\d+)$/.exec(path);
  if (serviceMatch && method === 'PATCH') {
    const id = integer(serviceMatch[1], 'Treatment', 1, 1000000);
    return json(response, 200, { data: await updateServiceSchedule(db, id, input, { id: auth.id, email: auth.email }) });
  }
  if (path === '/api/admin/therapists' && method === 'GET') {
    // Use the same database collation and trim rule as create/duplicate detection.
    // A filtered read is the canonical recovery path if a committed POST loses its response.
    const query = new URL(request.url, 'http://localhost').searchParams;
    const lookup = query.get('name');
    const name = lookup == null ? null : string(lookup, 'Therapist name', 140);
    const [rows] = name == null
      ? await db.query('SELECT * FROM therapists ORDER BY sort_order, id')
      : await db.execute('SELECT * FROM therapists WHERE LOWER(TRIM(name)) = LOWER(?) ORDER BY sort_order, id', [name]);
    const calendarFor = await listTherapistCalendars(db);
    const readiness = query.get('readiness') === '1' ? await therapistReadiness(db, rows, calendarFor) : null;
    return json(response, 200, { data: { calendarReconciled: await calendarReady(db),
      therapists: rows.map(row => ({ id: row.id, name: row.name, active: Boolean(row.active), calendar: calendarFor(row.id),
        ...(readiness ? { readiness: readiness.get(Number(row.id)) } : {}) })) } });
  }
  if (path === '/api/admin/therapists' && method === 'POST') {
    const name = string(input.name, 'Therapist name', 140);
    const connection = await db.getConnection();
    let locked = false;
    let inTransaction = false;
    try {
      await acquireScheduleLock(connection);
      locked = true;
      await connection.beginTransaction();
      inTransaction = true;
      const [[existing]] = await connection.execute('SELECT id FROM therapists WHERE LOWER(TRIM(name)) = LOWER(?) LIMIT 1', [name]);
      if (existing) throw new HttpError(409, 'THERAPIST_EXISTS', 'A therapist with this name is already saved. Review that team member instead.');
      const [[order]] = await connection.execute('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM therapists');
      const [created] = await connection.execute('INSERT INTO therapists (name,active,sort_order) VALUES (?,0,?)', [name, Number(order.next_order)]);
      await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'THERAPIST_CREATED',
        subjectType: 'THERAPIST', subjectId: created.insertId, details: { name, active: false } });
      await connection.commit();
      inTransaction = false;
      return json(response, 201, { data: { id: created.insertId, name, active: false,
        nextAction: 'Set working hours and reviewed treatment eligibility before expecting public times.' } });
    } catch (error) {
      if (inTransaction) await connection.rollback();
      throw error;
    } finally {
      if (locked) await releaseScheduleLock(connection);
      connection.release();
    }
  }
  const calendarMatch = /^\/api\/admin\/therapists\/(\d+)\/calendar$/.exec(path);
  if (calendarMatch && method === 'PATCH') {
    const id = integer(calendarMatch[1], 'Therapist', 1, 1000000);
    return json(response, 200, { data: await saveTherapistCalendar(db, id, input, { id: auth.id, email: auth.email }) });
  }
  const therapistMatch = /^\/api\/admin\/therapists\/(\d+)$/.exec(path);
  if (therapistMatch && method === 'PATCH') {
    const id = integer(therapistMatch[1], 'Therapist', 1, 1000000);
    const connection = await db.getConnection();
    let locked = false;
    let inTransaction = false;
    try {
      await acquireScheduleLock(connection);
      locked = true;
      await connection.beginTransaction();
      inTransaction = true;
      await lockContentSourceReview(connection);
      const [rows] = await connection.execute('SELECT * FROM therapists WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Therapist not found.');
      const name = string(input.name ?? rows[0].name, 'Therapist name', 140);
      const active = input.active === undefined ? Boolean(rows[0].active) : input.active === true;
      if (rows[0].active && !active) {
        const [future] = await connection.execute(`SELECT id,reference,booking_date,start_minute FROM bookings
          WHERE therapist_id=? AND status IN ('REQUESTED','CONFIRMED') AND booking_date>=?
          ORDER BY booking_date,start_minute,id FOR UPDATE`, [id,southAfricaDate()]);
        if (future.length) {
          const affectedBookings = future.map(row => ({ id: row.id, reference: row.reference, date: row.booking_date, time: clock(row.start_minute) }));
          throw new HttpError(409, 'CAPABILITY_CONFLICT',
            'Reschedule or cancel these future appointments before deactivating this therapist.', { affectedBookings });
        }
      }
      if (rows[0].active && !active && (await settings(connection)).booking_enabled) {
        const [[other]] = await connection.execute('SELECT COUNT(*) AS n FROM therapists WHERE active = 1 AND id <> ?', [id]);
        if (!Number(other.n)) throw new HttpError(409, 'LAST_ACTIVE_THERAPIST', 'Keep at least one active therapist while live booking is enabled. Turn live booking off first.');
      }
      await connection.execute('UPDATE therapists SET name=?, active=? WHERE id=?', [name, active ? 1 : 0, id]);
      const revision = name !== rows[0].name || active !== Boolean(rows[0].active) ? await bumpRevision(connection) : null;
      await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'THERAPIST_UPDATED', subjectType: 'THERAPIST', subjectId: id,
        details: { changedFields: Object.keys(input).filter(key => !['reviewedBookingIds','resolutionActions'].includes(key)), active, revision } });
      await connection.commit();
      inTransaction = false;
      return json(response, 200, { data: { id, saved: true, publicFactsRevision: revision } });
    } catch (error) {
      if (inTransaction) await connection.rollback();
      throw error;
    } finally {
      if (locked) await releaseScheduleLock(connection);
      connection.release();
    }
  }
  if (path === '/api/admin/settings' && method === 'GET') return json(response, 200, { data: { settings: await settings(db) } });
  if (path === '/api/admin/settings' && method === 'PATCH') {
    const entries = Object.entries(input);
    if (!entries.length || entries.some(([key]) => !settingNames.has(key))) throw bad('Choose a valid setting.');
    if (entries.some(([key]) => key === 'booking_enabled') && entries.length !== 1) throw bad('Save the live booking switch separately from other settings.');
    const connection = await db.getConnection();
    let locked = false;
    let inTransaction = false;
    try {
      await acquireScheduleLock(connection);
      locked = true;
      await connection.beginTransaction();
      inTransaction = true;
      if (entries.some(([key]) => key === 'business_profile' || key === 'opening_hours' || key === 'closed_dates')) await lockContentSourceReview(connection);
      const current = await settings(connection);
      const next = { ...current };
      for (const [key, value] of entries) {
        if (key === 'business_profile') next[key] = validateBusinessProfile(value);
        else if (key === 'whatsapp_phone') next[key] = phone(value).replace(/\D/g, '');
        else if (key === 'contact_email') next[key] = email(value, true);
        else if (key === 'booking_enabled') { if (typeof value !== 'boolean') throw bad('Booking enabled must be true or false.'); next[key] = value; }
        else if (key === 'business_facts_confirmed') {
          if (auth.role !== 'SUPER_ADMIN') throw denied();
          if (typeof value !== 'boolean') throw bad('Business facts confirmed must be true or false.');
          next[key] = value;
        }
        else if (key === 'opening_hours') next[key] = validHours(value);
        else if (key === 'closed_dates') next[key] = validClosedDates(value);
        else next[key] = string(value, key, 500);
      }
      // A prior owner sign-off applies to the saved facts, not to future staff edits.
      // Compare normalized values so saving unchanged facts does not revoke it.
      let factsChanged = false;
      try {
        if (Object.hasOwn(input, 'business_profile')) factsChanged = factsChanged
          || JSON.stringify(validateBusinessProfile(current.business_profile)) !== JSON.stringify(next.business_profile);
        if (Object.hasOwn(input, 'opening_hours')) factsChanged = factsChanged
          || JSON.stringify(validHours(current.opening_hours)) !== JSON.stringify(next.opening_hours);
      } catch { factsChanged = true; } // Invalid or missing old facts cannot retain confirmation.
      if (factsChanged && input.business_facts_confirmed === true) {
        throw new HttpError(409, 'FACTS_REVIEW_REQUIRED', 'Save the changed business facts, then review and confirm them in a separate action.');
      }
      if (factsChanged) next.business_facts_confirmed = false;
      if (entries.some(([key]) => key === 'booking_enabled')) {
        const room = await capacityState(connection, true);
        if (next.booking_enabled && !current.booking_enabled) {
          if (!room.capacityRooms) throw new HttpError(409, 'CAPACITY_NOT_SET', 'Enter the verified simultaneous treatment-space count before opening live requests.');
          assertCapacityIntegrity(await capacitySnapshot(connection));
        }
        if (next.booking_enabled && current.booking_enabled && !room.activationLatch)
          throw new HttpError(409, 'FRESH_ACTIVATION_REQUIRED', 'Save the previous live setting off, then explicitly turn it on after reviewing capacity.');
        if (!next.booking_enabled) await connection.execute('UPDATE booking_capacity SET activation_latch=NULL WHERE id=1');
      }
      if (next.booking_enabled) {
        if (!Object.values(next.opening_hours || {}).some(rows => Array.isArray(rows) && rows.length)) throw bad('Set opening hours before enabling online booking.');
        const [[services]] = await connection.query('SELECT COUNT(*) AS n FROM services WHERE active = 1');
        const [[therapists]] = await connection.query('SELECT COUNT(*) AS n FROM therapists WHERE active = 1');
        if (!Number(services.n)) throw bad('Activate at least one treatment before enabling online booking.');
        if (!Number(therapists.n)) throw bad('Activate at least one therapist before enabling online booking.');
        if (!(await calendarReady(connection))) throw new HttpError(409, 'THERAPIST_CALENDAR_NOT_READY',
          'Set and reconcile therapist working hours before enabling online booking.');
        const businessDate = southAfricaDate();
        const [eligible] = await connection.execute(`SELECT DISTINCT t.id AS therapist_id,s.id AS service_id,s.duration_minutes,s.buffer_minutes FROM therapists t
          JOIN therapist_service_eligibility e ON e.therapist_id=t.id
          JOIN services s ON s.id=e.service_id AND s.active=1
          JOIN service_offers o ON o.service_id=s.id AND o.active=1
            AND (o.effective_from IS NULL OR o.effective_from<=?)
            AND (o.effective_to IS NULL OR o.effective_to>=?)
          WHERE t.active=1`, [businessDate,businessDate]);
        const offered = new Map();
        for (const row of eligible) {
          if (!offered.has(row.service_id)) offered.set(row.service_id,
            { offer: true, duration_minutes: row.duration_minutes, buffer_minutes: row.buffer_minutes, therapists: [] });
          offered.get(row.service_id).therapists.push({ id: row.therapist_id });
        }
        if (!(await hasBookableWindow(connection, next.opening_hours, next.closed_dates, [...offered.values()])))
          throw bad('Set overlapping studio and eligible therapist hours with room for a full treatment before enabling online booking.');
        if (!current.booking_enabled) {
          const emailState = await notificationReadiness(connection);
          if (!emailState.ready) throw new HttpError(409, 'EMAIL_NOT_READY', `${emailState.reason} Live requests remain off.`);
        }
      }
      if (entries.some(([key]) => key === 'opening_hours' || key === 'closed_dates')) await protectFutureBookings(connection, next);
      const savedKeys = [...new Set([...entries.map(([key]) => key), ...(factsChanged ? ['business_facts_confirmed'] : [])])];
      for (const key of savedKeys) await connection.execute(`INSERT INTO site_settings (setting_key, setting_value)
        VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`, [key, JSON.stringify(next[key])]);
      if (entries.length === 1 && entries[0][0] === 'booking_enabled' && !current.booking_enabled && next.booking_enabled)
        await connection.execute('UPDATE booking_capacity SET activation_latch=1 WHERE id=1');
      await recordImmediateContentSettings(connection, next, entries.map(([key]) => key), auth.id);
      if (entries.some(([key]) => key === 'business_profile')) await recordAdminAudit(connection, {
        actor: { id: auth.id, email: auth.email }, action: 'BUSINESS_PROFILE_UPDATED', subjectType: 'SITE_SETTINGS',
        details: { businessProfileBefore: businessProfileFromSettings(current), businessProfileAfter: next.business_profile },
      });
      await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'SETTINGS_UPDATED', subjectType: 'SITE_SETTINGS', details: { changedFields: savedKeys } });
      if (entries.some(([key]) => key === 'opening_hours' || key === 'closed_dates' || key === 'booking_enabled')) await bumpRevision(connection);
      await connection.commit();
      inTransaction = false;
      return json(response, 200, { data: { settings: next } });
    } catch (error) {
      if (inTransaction) await connection.rollback();
      throw error;
    } finally {
      if (locked) await releaseScheduleLock(connection);
      connection.release();
    }
  }
  throw new HttpError(404, 'NOT_FOUND', 'API route not found.');
}
