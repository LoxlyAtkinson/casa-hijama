import { timingSafeEqual } from 'node:crypto';
import { bad, checkOrigin, cookie, denied, email, hashToken, HttpError, integer, json, passwordHash, phone, randomToken, rateLimit, string, verifyPassword } from './api-utils.mjs';
import { settings } from './db.mjs';
import { rescheduleBooking, updateServiceSchedule } from './booking-admin.mjs';
import { acquireScheduleLock, releaseScheduleLock } from './schedule-lock.mjs';
import { clock, isClosedDate, localToday, validateDate, windowsFor } from './public-api.mjs';
import { enqueueConfirmationNotices, invalidateStateBoundNotices, notificationReadiness, notificationStatus, reissueNotification, sendControlledTestEmail, verifyInboxReceipt } from './notifications.mjs';
import { handleContentCms, recordImmediateContentSettings } from './content-cms.mjs';
import { listAdminAudit, recordAdminAudit, sendBusinessExport } from './operations.mjs';
import { validateOrderTransition } from './order-lifecycle.mjs';
import { assertStockCanReserve, availableStock, fulfilReservedStock, lockOrderStock, reservedStock, reservedStockSql } from './order-stock.mjs';
import { deleteUnusedMedia, listMedia, readMediaUploadBody, saveMedia } from './media-cms.mjs';

const cookieName = 'casa_admin_session';
const oneDay = 24 * 60 * 60;
const productCategories = new Set(['supplements', 'oils', 'skincare', 'tablets', 'soaps', 'zamzam', 'equipment']);
const settingNames = new Set(['whatsapp_phone', 'contact_email', 'booking_enabled', 'opening_hours', 'closed_dates', 'home_hero_title', 'home_hero_body', 'shop_intro', 'team_title', 'team_body', 'team_caption_1', 'team_caption_2', 'team_caption_3', 'team_caption_4', 'team_caption_5']);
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

async function auditedWrite(db, auth, action, subjectType, mutate) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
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

function priceLabel(priceCents, explicit) {
  if (priceCents == null) return string(explicit || 'Ask for price', 'Price label', 80);
  return `R${(priceCents / 100).toLocaleString('en-ZA', { maximumFractionDigits: 2 })}`;
}

function productPayload(data, previous = {}) {
  const name = string(data.name ?? previous.name, 'Product name', 180);
  const cat = string(data.cat ?? previous.category, 'Category', 40);
  if (!productCategories.has(cat)) throw bad('Choose a valid product category.');
  const desc = string(data.desc ?? previous.description, 'Description', 4000);
  const priceCents = data.price === undefined ? previous.price_cents ?? null : cents(data.price);
  if (priceCents != null && (!Number.isSafeInteger(priceCents) || priceCents < 0 || priceCents > 100000000)) throw bad('Enter a valid price.');
  const image = string(data.image ?? previous.image ?? '', 'Image path or URL', 255);
  const localImage = /^\/assets\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp|svg)$/.test(image) && !image.includes('..');
  let remoteImage = false;
  if (!localImage) {
    try {
      const parsed = new URL(image);
      remoteImage = parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.hash && /\.(?:png|jpe?g|webp|svg)$/i.test(parsed.pathname);
    } catch { /* Invalid URL is rejected below. */ }
  }
  if (!localImage && !remoteImage) throw bad('Image must be a local /assets/ path or HTTPS image URL.');
  const stockStatus = string(data.stockStatus ?? previous.stock_status ?? 'available', 'Stock status', 24);
  if (!['available', 'low', 'unavailable'].includes(stockStatus)) throw bad('Choose a valid stock status.');
  const stockQuantity = data.stockQuantity === undefined ? previous.stock_quantity ?? null : data.stockQuantity == null || data.stockQuantity === '' ? null : integer(data.stockQuantity, 'Stock quantity', 0, 1000000);
  const active = data.active === undefined ? Boolean(previous.active ?? true) : data.active === true;
  const featured = data.featured === undefined ? Boolean(previous.featured ?? false) : data.featured === true;
  return { name, cat, desc, priceCents, priceLabel: priceLabel(priceCents, data.priceLabel ?? previous.price_label), image, stockStatus, stockQuantity, active, featured };
}

const productModel = row => ({ id: row.id, name: row.name, cat: row.category, desc: row.description, price: row.price_cents == null ? null : row.price_cents / 100, priceLabel: row.price_label, image: row.image, stockStatus: row.stock_status, stockQuantity: row.stock_quantity, reservedQuantity: Number(row.reserved_quantity || 0), availableQuantity: availableStock(row, row.reserved_quantity), active: Boolean(row.active), featured: Boolean(row.featured) });

function validHours(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('Opening hours are invalid.');
  const normalized = {};
  for (let day = 0; day < 7; day++) {
    const rows = value[day] ?? value[String(day)] ?? [];
    if (!Array.isArray(rows) || rows.length > 3) throw bad('Opening hours are invalid.');
    normalized[day] = rows.map(pair => {
      if (!Array.isArray(pair) || pair.length !== 2 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(pair[0]) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(pair[1]) || pair[0] >= pair[1]) throw bad('Opening hours are invalid.');
      return pair;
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

async function orders(db) {
  const [rows] = await db.query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 200');
  if (!rows.length) return [];
  const [attemptRows] = await db.query(`SELECT order_id,state,amount_cents,currency,provider_mode,checkout_id,expires_at,last_error_code
    FROM payment_attempts WHERE order_id IN (${rows.map(() => '?').join(',')})`, rows.map(row => row.id));
  const providerPayments = new Map(attemptRows.map(row => [String(row.order_id), {
    state: row.state, amount: Number(row.amount_cents) / 100, currency: row.currency, mode: row.provider_mode,
    checkoutId: row.checkout_id, expiresAt: row.expires_at, issue: row.last_error_code,
  }]));
  const [items] = await db.query(`SELECT order_id, product_name, quantity, unit_price_cents, price_label FROM order_items WHERE order_id IN (${rows.map(() => '?').join(',')}) ORDER BY id`, rows.map(row => row.id));
  const [events] = await db.query(`SELECT subject_id,details_json,created_at FROM admin_audit_events
    WHERE subject_type='ORDER' AND action='ORDER_UPDATED' AND subject_id IN (${rows.map(() => '?').join(',')}) ORDER BY id DESC`, rows.map(row => String(row.id)));
  const payments = new Map();
  for (const event of events) {
    if (payments.has(String(event.subject_id))) continue;
    let detail;
    try { detail = JSON.parse(event.details_json); } catch { continue; }
    if (detail?.payment?.verification === 'STAFF_RECORDED') payments.set(String(event.subject_id), { ...detail.payment, recordedAt: event.created_at });
  }
  return rows.map(row => ({
    id: row.id, reference: row.reference, status: row.status, customerName: row.customer_name, customerPhone: row.customer_phone,
    customerEmail: row.customer_email, fulfillmentMethod: row.fulfillment_method, deliveryAddress: row.delivery_address, notes: row.notes,
    knownSubtotal: row.known_subtotal_cents / 100, hasUnknownPrices: Boolean(row.has_unknown_prices), paymentLink: row.payment_link,
    manualPayment: payments.get(String(row.id)) || null,
    providerPayment: providerPayments.get(String(row.id)) || null,
    createdAt: row.created_at, items: items.filter(item => item.order_id === row.id).map(item => ({ productName: item.product_name, quantity: item.quantity, unitPrice: item.unit_price_cents == null ? null : item.unit_price_cents / 100, priceLabel: item.price_label })),
  }));
}

async function bookings(db) {
  const [rows] = await db.query('SELECT * FROM bookings ORDER BY booking_date DESC, start_minute DESC LIMIT 200');
  return rows.map(bookingModel);
}

function bookingModel(row) {
  return {
    id: row.id, reference: row.reference, status: row.status, name: row.customer_name, phone: row.customer_phone, email: row.customer_email,
    serviceId: row.service_id, serviceName: row.service_name, therapistId: row.therapist_id, therapistName: row.therapist_name,
    date: row.booking_date, time: `${String(Math.floor(row.start_minute / 60)).padStart(2, '0')}:${String(row.start_minute % 60).padStart(2, '0')}`,
    people: row.people, notes: row.notes, createdAt: row.created_at,
  };
}

async function authenticate(db, request, response, input) {
  checkOrigin(request);
  rateLimit(request, 'admin-login', 8, 15 * 60 * 1000);
  const loginEmail = email(input.email, true);
  const password = string(input.password, 'Password', 200);
  const expectedRole = input.expectedRole == null ? null : string(input.expectedRole, 'Account type', 20);
  if (expectedRole && !['STAFF', 'SUPER_ADMIN'].includes(expectedRole)) throw bad('Choose a valid account type.');
  const [rows] = await db.execute('SELECT id, email, display_name, password_hash, role, must_change_password, active FROM admin_users WHERE email = ?', [loginEmail]);
  const user = rows[0];
  if (!user || !user.active || (expectedRole && user.role !== expectedRole) || !verifyPassword(password, user.password_hash)) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email, password or account type is incorrect.');
  const raw = randomToken();
  const csrfToken = randomToken();
  await db.execute('INSERT INTO admin_sessions (token_hash, admin_id, csrf_token, expires_at) VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY))', [hashToken(raw), user.id, csrfToken]);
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
    const [[record]] = await db.execute('SELECT password_hash FROM admin_users WHERE id = ?', [auth.id]);
    if (!record || !verifyPassword(current, record.password_hash)) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
    if (current === next) throw bad('Choose a different new password.');
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute('UPDATE admin_users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [passwordHash(next), auth.id]);
      await connection.execute('DELETE FROM admin_sessions WHERE admin_id = ?', [auth.id]);
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
    return json(response, 200, { data: { changed: true, signedOut: true } }, { 'Set-Cookie': sessionCookie(request, '', 0) });
  }
  if (auth.must_change_password) throw new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your temporary password before opening the workspace.');
  if (path === '/api/admin/media' && method === 'GET') return json(response, 200, { data: { images: await listMedia(db) } });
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
        if (!active && id === auth.id) throw new HttpError(409, 'SELF_DEACTIVATION', 'You cannot deactivate your own account.');
        if (!active && row.role === 'SUPER_ADMIN') {
          const [[count]] = await connection.query("SELECT COUNT(*) AS n FROM admin_users WHERE role = 'SUPER_ADMIN' AND active = 1");
          if (Number(count.n) <= 1) throw new HttpError(409, 'LAST_SUPER_ADMIN', 'The last active Super Admin cannot be deactivated.');
        }
        const replacingPassword = input.password !== undefined && input.password !== '';
        const hash = replacingPassword ? passwordHash(newPassword(input.password)) : row.password_hash;
        await connection.execute('UPDATE admin_users SET email = ?, display_name = ?, active = ?, password_hash = ?, must_change_password = ? WHERE id = ?', [loginEmail, displayName, active ? 1 : 0, hash, replacingPassword ? 1 : row.must_change_password, id]);
        if (replacingPassword || !active) await connection.execute('DELETE FROM admin_sessions WHERE admin_id = ?', [id]);
        await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: replacingPassword ? 'STAFF_PASSWORD_RESET' : 'STAFF_UPDATED', subjectType: 'ADMIN_USER', subjectId: id, details: { changedFields: Object.keys(input).filter(key => key !== 'password'), active } });
        await connection.commit();
        return json(response, 200, { data: { id, saved: true, sessionsRevoked: replacingPassword || !active } });
      } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'ACCOUNT_EXISTS', 'An account with this email already exists.');
        throw error;
      } finally { connection.release(); }
    }
  }
  if (path === '/api/admin/body-checkins' && method === 'GET') {
    const [rows] = await db.query(`SELECT id, reference, status, region, duration, symptoms, goal, safety,
      first_name, surname, email, phone, consent_health_at, created_at, updated_at
      FROM body_checkins ORDER BY created_at DESC, id DESC LIMIT 200`);
    return json(response, 200, { data: { checkins: rows.map(row => ({
      id: row.id, reference: row.reference, status: row.status, region: row.region,
      answers: { duration: row.duration, symptoms: row.symptoms, goal: row.goal, safety: row.safety },
      firstName: row.first_name, surname: row.surname, email: row.email, phone: row.phone,
      consentHealthAt: row.consent_health_at, createdAt: row.created_at, updatedAt: row.updated_at,
    })) } });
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
    const [rows] = await db.query('SELECT id, reference, customer_name, customer_email, customer_phone, category, message, status, created_at, updated_at FROM enquiries ORDER BY created_at DESC LIMIT 200');
    return json(response, 200, { data: { enquiries: rows.map(row => ({ id: row.id, reference: row.reference, name: row.customer_name, email: row.customer_email, phone: row.customer_phone, category: row.category, message: row.message, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at })) } });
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
    const [[p]] = await db.query('SELECT COUNT(*) AS n FROM products WHERE active = 1 AND stock_quantity IS NOT NULL AND stock_quantity <= 3');
    return json(response, 200, { data: { pendingOrders: o.n, pendingBookings: b.n, lowStock: p.n } });
  }
  if (path === '/api/admin/products' && method === 'GET') {
    const [rows] = await db.query(`SELECT p.*, ${reservedStockSql} AS reserved_quantity FROM products p ORDER BY p.id`);
    return json(response, 200, { data: { products: rows.map(productModel) } });
  }
  if (path === '/api/admin/products' && method === 'POST') {
    const p = productPayload(input);
    const data = await auditedWrite(db, auth, 'PRODUCT_CREATED', 'PRODUCT', async connection => {
      const [result] = await connection.execute(`INSERT INTO products (name, category, description, price_cents, price_label, image, stock_status, stock_quantity, active, featured)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [p.name, p.cat, p.desc, p.priceCents, p.priceLabel, p.image, p.stockStatus, p.stockQuantity, p.active ? 1 : 0, p.featured ? 1 : 0]);
      return { subjectId: result.insertId, data: { id: result.insertId } };
    });
    return json(response, 201, { data });
  }
  const productMatch = /^\/api\/admin\/products\/(\d+)$/.exec(path);
  if (productMatch && method === 'PATCH') {
    const id = integer(productMatch[1], 'Product', 1, 1000000);
    const data = await auditedWrite(db, auth, 'PRODUCT_UPDATED', 'PRODUCT', async connection => {
      const [rows] = await connection.execute('SELECT * FROM products WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Product not found.');
      const p = productPayload(input, rows[0]);
      const held = (await reservedStock(connection, [id])).get(id) || 0;
      if (held && (p.stockQuantity == null || p.stockQuantity < held)) throw new HttpError(409, 'STOCK_RESERVED', `${held} units are held for confirmed orders. Set on-hand stock to at least that amount or resolve those orders first.`);
      await connection.execute(`UPDATE products SET name=?, category=?, description=?, price_cents=?, price_label=?, image=?, stock_status=?, stock_quantity=?, active=?, featured=? WHERE id=?`,
        [p.name, p.cat, p.desc, p.priceCents, p.priceLabel, p.image, p.stockStatus, p.stockQuantity, p.active ? 1 : 0, p.featured ? 1 : 0, id]);
      return { subjectId: id, details: { changedFields: Object.keys(input) }, data: { id, saved: true } };
    });
    return json(response, 200, { data });
  }
  if (path === '/api/admin/orders' && method === 'GET') return json(response, 200, { data: { orders: await orders(db) } });
  const orderMatch = /^\/api\/admin\/orders\/(\d+)$/.exec(path);
  if (orderMatch && method === 'PATCH') {
    const id = integer(orderMatch[1], 'Order', 1, Number.MAX_SAFE_INTEGER);
    const data = await auditedWrite(db, auth, 'ORDER_UPDATED', 'ORDER', async connection => {
      const [rows] = await connection.execute('SELECT status, payment_link, known_subtotal_cents, has_unknown_prices, fulfillment_method FROM orders WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Order not found.');
      const status = input.status === undefined ? rows[0].status : string(input.status, 'Status', 32);
      if (['PAID', 'CANCELLED'].includes(status) && status !== rows[0].status) {
        const [[attempt]] = await connection.execute('SELECT state FROM payment_attempts WHERE order_id=? FOR UPDATE', [id]);
        if (attempt && ['CREATING', 'READY', 'EXPIRY_REVIEW'].includes(attempt.state)) {
          throw new HttpError(409, 'CHECKOUT_IN_PROGRESS', 'A hosted test checkout may still succeed. Review its payment status before recording payment or cancelling this order.');
        }
      }
      const paymentEvidence = validateOrderTransition(rows[0].status, status, input.paymentEvidence,
        { knownSubtotalCents: rows[0].known_subtotal_cents, hasUnknownPrices: Boolean(rows[0].has_unknown_prices), fulfillmentMethod: rows[0].fulfillment_method });
      let stockChange = null;
      if (rows[0].status === 'REQUESTED' && status === 'CONFIRMED') {
        const stock = await lockOrderStock(connection, id);
        assertStockCanReserve(stock);
        stockChange = 'HELD';
      } else if (status === 'FULFILLED' && rows[0].status === 'PAID') {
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
      await connection.execute('UPDATE orders SET status = ?, payment_link = ? WHERE id = ?', [status, paymentLink, id]);
      return { subjectId: id, details: {
        changedFields: Object.keys(input), fromStatus: rows[0].status, toStatus: status, ...(stockChange ? { stockChange } : {}),
        ...(paymentEvidence ? { reason: `Staff recorded ${paymentEvidence.method} payment of ZAR ${paymentEvidence.amount}; reference ${paymentEvidence.reference}. Gateway verification not performed.`,
          payment: { ...paymentEvidence, verification: 'STAFF_RECORDED' } } : {}),
      }, data: { id, status, paymentLink } };
    });
    return json(response, 200, { data });
  }
  if (path === '/api/admin/bookings' && method === 'GET') return json(response, 200, { data: { bookings: await bookings(db) } });
  if (path === '/api/admin/notifications' && method === 'GET') return json(response, 200, { data: await notificationStatus(db) });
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
    try {
      await acquireScheduleLock(connection);
      locked = true;
      await connection.beginTransaction();
      const [rows] = await connection.execute('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
      const previous = rows[0].status;
      if (!['REQUESTED', 'CONFIRMED'].includes(previous) || (previous === 'CONFIRMED' && status === 'REJECTED')) throw new HttpError(409, 'INVALID_STATE', 'This appointment can no longer be changed to that status.');
      if (status !== previous) {
        const notificationVersion = Number(rows[0].notification_version) + 1;
        await connection.execute('UPDATE bookings SET status = ?, notification_version = ? WHERE id = ?', [status, notificationVersion, id]);
        await invalidateStateBoundNotices(connection, id);
        if (status === 'REJECTED' || status === 'CANCELLED') await connection.execute('DELETE FROM booking_slots WHERE booking_id = ?', [id]);
        if (status === 'CONFIRMED') await enqueueConfirmationNotices(connection, { ...rows[0], status, notification_version: notificationVersion });
        await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'BOOKING_STATUS_CHANGED', subjectType: 'BOOKING', subjectId: id, details: { fromStatus: previous, toStatus: status } });
      }
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally {
      if (locked) await releaseScheduleLock(connection);
      connection.release();
    }
    return json(response, 200, { data: { id, status } });
  }
  if (path === '/api/admin/services' && method === 'GET') {
    const [rows] = await db.query('SELECT * FROM services ORDER BY sort_order, id');
    return json(response, 200, { data: { services: rows.map(row => ({ id: row.id, name: row.name, durationMinutes: row.duration_minutes, bufferMinutes: row.buffer_minutes, active: Boolean(row.active) })) } });
  }
  const serviceMatch = /^\/api\/admin\/services\/(\d+)$/.exec(path);
  if (serviceMatch && method === 'PATCH') {
    const id = integer(serviceMatch[1], 'Treatment', 1, 1000000);
    return json(response, 200, { data: await updateServiceSchedule(db, id, input, { id: auth.id, email: auth.email }) });
  }
  if (path === '/api/admin/therapists' && method === 'GET') {
    const [rows] = await db.query('SELECT * FROM therapists ORDER BY sort_order, id');
    return json(response, 200, { data: { therapists: rows.map(row => ({ id: row.id, name: row.name, active: Boolean(row.active) })) } });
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
      const [rows] = await connection.execute('SELECT * FROM therapists WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Therapist not found.');
      const name = string(input.name ?? rows[0].name, 'Therapist name', 140);
      const active = input.active === undefined ? Boolean(rows[0].active) : input.active === true;
      if (rows[0].active && !active && (await settings(connection)).booking_enabled) {
        const [[other]] = await connection.execute('SELECT COUNT(*) AS n FROM therapists WHERE active = 1 AND id <> ?', [id]);
        if (!Number(other.n)) throw new HttpError(409, 'LAST_ACTIVE_THERAPIST', 'Keep at least one active therapist while live booking is enabled. Turn live booking off first.');
      }
      await connection.execute('UPDATE therapists SET name=?, active=? WHERE id=?', [name, active ? 1 : 0, id]);
      await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'THERAPIST_UPDATED', subjectType: 'THERAPIST', subjectId: id,
        details: { changedFields: Object.keys(input), active } });
      await connection.commit();
      inTransaction = false;
      return json(response, 200, { data: { id, saved: true } });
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
    const connection = await db.getConnection();
    let locked = false;
    let inTransaction = false;
    try {
      await acquireScheduleLock(connection);
      locked = true;
      await connection.beginTransaction();
      inTransaction = true;
      const current = await settings(connection);
      const next = { ...current };
      for (const [key, value] of entries) {
        if (key === 'whatsapp_phone') next[key] = phone(value).replace(/\D/g, '');
        else if (key === 'contact_email') next[key] = email(value, true);
        else if (key === 'booking_enabled') { if (typeof value !== 'boolean') throw bad('Booking enabled must be true or false.'); next[key] = value; }
        else if (key === 'opening_hours') next[key] = validHours(value);
        else if (key === 'closed_dates') next[key] = validClosedDates(value);
        else next[key] = string(value, key, 500);
      }
      if (next.booking_enabled) {
        if (!Object.values(next.opening_hours || {}).some(rows => Array.isArray(rows) && rows.length)) throw bad('Set opening hours before enabling online booking.');
        const [[services]] = await connection.query('SELECT COUNT(*) AS n FROM services WHERE active = 1');
        const [[therapists]] = await connection.query('SELECT COUNT(*) AS n FROM therapists WHERE active = 1');
        if (!Number(services.n)) throw bad('Activate at least one treatment before enabling online booking.');
        if (!Number(therapists.n)) throw bad('Activate at least one therapist before enabling online booking.');
        if (!current.booking_enabled) {
          const emailState = await notificationReadiness(connection);
          if (!emailState.ready) throw new HttpError(409, 'EMAIL_NOT_READY', `${emailState.reason} Live requests remain off.`);
        }
      }
      if (entries.some(([key]) => key === 'opening_hours' || key === 'closed_dates')) await protectFutureBookings(connection, next);
      for (const [key] of entries) await connection.execute(`INSERT INTO site_settings (setting_key, setting_value)
        VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`, [key, JSON.stringify(next[key])]);
      await recordImmediateContentSettings(connection, next, entries.map(([key]) => key), auth.id);
      await recordAdminAudit(connection, { actor: { id: auth.id, email: auth.email }, action: 'SETTINGS_UPDATED', subjectType: 'SITE_SETTINGS', details: { changedFields: entries.map(([key]) => key) } });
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
