import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { HttpError, bad, unavailable } from './api-utils.mjs';
import { lockOrderStock } from './order-stock.mjs';
import { quoteExists } from './order-quotes.mjs';
import { advanceOrderNoticeVersion } from './order-notices.mjs';

const accessHours = 48;
const expiryGraceHours = 24;
const checkoutMinutes = 31;
const gatewayDefault = 'https://payments.yoco.com';
const referencePattern = /^CHO-\d{6,20}$/;
const checkoutPattern = /^ch_[A-Za-z0-9_-]{6,100}$/;
const idPattern = /^[A-Za-z0-9_-]{3,120}$/;
const isoSql = date => date.toISOString().slice(0, 19).replace('T', ' ');

function constantEqual(expected, actual) {
  const a = Buffer.from(String(expected));
  const b = Buffer.from(String(actual));
  return a.length === b.length && timingSafeEqual(a, b);
}

function config() {
  if (process.env.CASA_YOCO_TEST_CHECKOUT_ENABLED !== 'true') return null;
  const key = process.env.CASA_YOCO_TEST_SECRET_KEY || '';
  const webhook = process.env.CASA_YOCO_TEST_WEBHOOK_SECRET || '';
  const access = process.env.CASA_CHECKOUT_ACCESS_SECRET || '';
  const merchant = process.env.CASA_YOCO_TEST_MERCHANT_ID || '';
  const publicUrl = process.env.CASA_PUBLIC_URL || '';
  if (!key.startsWith('sk_test_') || !/^whsec_[A-Za-z0-9+/=]{24,}$/.test(webhook) || access.length < 32 || !idPattern.test(merchant)) return null;
  let publicOrigin;
  try { publicOrigin = new URL(publicUrl); } catch { return null; }
  if (publicOrigin.pathname !== '/' || publicOrigin.search || publicOrigin.hash ||
      (publicOrigin.protocol !== 'https:' && !(publicOrigin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(publicOrigin.hostname)))) return null;
  let gateway = gatewayDefault;
  if (process.env.CASA_YOCO_TEST_API_URL) {
    const url = new URL(process.env.CASA_YOCO_TEST_API_URL);
    if (process.env.NODE_ENV === 'production' || url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) || url.username || url.password || url.pathname !== '/') return null;
    gateway = url.origin;
  }
  return { key, webhook, access, merchant, publicOrigin: publicOrigin.origin, gateway };
}

export const testCheckoutEnabled = () => Boolean(config());

export function checkoutAccessToken(order) {
  const cfg = config();
  if (!cfg || !order?.request_id || !order?.id) return null;
  return createHmac('sha256', cfg.access).update(`casa-test-checkout-v1:${order.id}:${order.request_id}`).digest('base64url');
}

function authorize(order, token) {
  const expected = checkoutAccessToken(order);
  if (!expected || typeof token !== 'string' || !constantEqual(expected, token)) throw new HttpError(403, 'ORDER_ACCESS_DENIED', 'This payment link is invalid. Ask Casa Hijama for help.');
  return expected;
}

async function orderForAccess(connection, reference, token, lock = false) {
  if (!referencePattern.test(reference)) throw bad('Order reference is invalid.');
  const [[order]] = await connection.execute(`SELECT id,request_id,reference,status,fulfillment_method,known_subtotal_cents,has_unknown_prices,
    created_at,updated_at FROM orders WHERE reference=? ${lock ? 'FOR UPDATE' : ''}`, [reference]);
  if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  authorize(order, token);
  const [[age]] = await connection.execute('SELECT created_at > UTC_TIMESTAMP() - INTERVAL ? HOUR AS valid FROM orders WHERE id=?', [accessHours, order.id]);
  if (!age?.valid) throw new HttpError(410, 'ORDER_LINK_EXPIRED', 'This private order link has expired. Contact Casa Hijama with your reference.');
  return order;
}

function safeAttempt(row) {
  if (!row) return null;
  return { state: row.state, amountCents: Number(row.amount_cents), currency: row.currency,
    expiresAt: row.expires_at, checkoutAvailable: row.state === 'READY' && Date.now() < Date.parse(`${row.expires_at.replace(' ', 'T')}Z`),
    ...(row.last_error_code ? { issue: row.last_error_code } : {}) };
}

export async function paymentStatus(db, reference, accessToken) {
  if (!config()) throw unavailable();
  const order = await orderForAccess(db, reference, accessToken);
  const hasQuote = await quoteExists(db, order.id);
  const [[attempt]] = await db.execute('SELECT state,amount_cents,currency,expires_at,last_error_code FROM payment_attempts WHERE order_id=?', [order.id]);
  return { reference: order.reference, orderStatus: order.status, fulfillmentMethod: order.fulfillment_method,
    totalCents: hasQuote ? null : attempt ? Number(attempt.amount_cents) : Number(order.known_subtotal_cents),
    totalFrozen: !hasQuote && Boolean(attempt),
    attempt: hasQuote && attempt ? { ...safeAttempt(attempt), amountCents: null, checkoutAvailable: false } : safeAttempt(attempt),
    testMode: true, canStart: !hasQuote && order.status === 'AWAITING_PAYMENT' && !attempt && !order.has_unknown_prices && order.fulfillment_method === 'collection' && Number(order.known_subtotal_cents) >= 200,
    canResume: !hasQuote && order.status === 'AWAITING_PAYMENT' && attempt?.state === 'READY' && Date.now() < Date.parse(`${attempt.expires_at.replace(' ', 'T')}Z`),
    nextStep: hasQuote ? 'This order has a separate quote. Do not use the earlier test payment amount or link; contact Casa Hijama.'
      : order.status === 'PAID' ? 'Your test payment has been verified. Casa Hijama will contact you about collection.'
      : order.status === 'PAYMENT_EXPIRED' ? 'This test checkout expired. Contact Casa Hijama to request a fresh order.'
      : order.status === 'PAYMENT_REVIEW' ? 'This test payment needs staff review. Do not pay again; contact Casa Hijama.'
      : order.status === 'AWAITING_PAYMENT' && attempt?.last_error_code === 'PAYMENT_FAILED' ? (Date.now() < Date.parse(`${attempt.expires_at.replace(' ', 'T')}Z`) ? 'The provider reported an unsuccessful test payment. No payment is confirmed. You can return to the same test checkout while it is open, or contact Casa Hijama.' : 'The provider reported an unsuccessful test payment, and the checkout window has closed. No payment is confirmed. Contact Casa Hijama with your reference.')
      : order.status === 'AWAITING_PAYMENT' ? 'Only a signed payment notice can confirm payment. Refresh this page after returning from checkout.'
      : 'Casa Hijama is reviewing your request. You can contact the team with this reference.' };
}

function validateSnapshot(order, items) {
  if (order.status !== 'AWAITING_PAYMENT') throw new HttpError(409, 'ORDER_NOT_READY', 'Casa Hijama must confirm this collection order before checkout.');
  if (order.fulfillment_method !== 'collection') throw new HttpError(409, 'DELIVERY_NOT_PRICED', 'Delivery needs a confirmed final total before checkout.');
  if (order.has_unknown_prices || !items.length || items.some(item => item.unit_price_cents == null || item.unit_price_cents <= 0)) throw new HttpError(409, 'PRICE_NOT_FINAL', 'Each product needs a final recorded price before checkout.');
  const subtotal = items.reduce((sum, item) => sum + Number(item.unit_price_cents) * Number(item.quantity), 0);
  if (!Number.isSafeInteger(subtotal) || subtotal < 200 || subtotal !== Number(order.known_subtotal_cents)) throw new HttpError(409, 'TOTAL_NOT_FINAL', 'The order total is not ready for checkout. Ask Casa Hijama to review it.');
  return { version: 1, currency: 'ZAR', fulfillment: 'collection', items: items.map(item => ({ productId: Number(item.product_id),
    name: item.product_name, quantity: Number(item.quantity), unitPriceCents: Number(item.unit_price_cents) })),
  subtotalCents: subtotal, discountCents: 0, deliveryCents: 0, taxPolicy: 'TEST_ONLY_UNCONFIGURED', totalCents: subtotal };
}

function gatewayRedirectAllowed(cfg, value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.username || url.password || url.hash) return false;
  if (cfg.gateway !== gatewayDefault) return url.origin === cfg.gateway;
  return url.protocol === 'https:' && url.hostname === 'c.yoco.com';
}

async function createAtGateway(cfg, order, attempt) {
  const returnBase = `${cfg.publicOrigin}/order-payment?reference=${encodeURIComponent(order.reference)}`;
  const payload = { amount: Number(attempt.amount_cents), currency: 'ZAR', expiresAt: new Date(`${attempt.expires_at.replace(' ', 'T')}Z`).toISOString(),
    externalId: order.reference, clientReferenceId: order.reference, metadata: { orderId: order.reference },
    successUrl: `${returnBase}&result=returned`, cancelUrl: `${returnBase}&result=cancelled`, failureUrl: `${returnBase}&result=failed` };
  let response;
  try { response = await fetch(`${cfg.gateway}/api/checkouts`, { method: 'POST', headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': attempt.request_key },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(8000) }); }
  catch { throw new HttpError(503, 'CHECKOUT_UNREACHABLE', 'The test checkout could not be reached. Please try again shortly.'); }
  if (!response.ok) throw new HttpError(503, 'CHECKOUT_REJECTED', 'The test checkout could not be prepared. Contact Casa Hijama.');
  let result;
  try { result = await response.json(); } catch { throw unavailable(); }
  if (!checkoutPattern.test(result?.id || '') || Number(result.amount) !== Number(attempt.amount_cents) || result.currency !== 'ZAR' ||
      result.processingMode !== 'test' || String(result.merchantId) !== cfg.merchant || !gatewayRedirectAllowed(cfg, result.redirectUrl)) {
    throw new HttpError(502, 'CHECKOUT_RESPONSE_MISMATCH', 'The test checkout did not match the order. Contact Casa Hijama.');
  }
  return result;
}

export async function startTestCheckout(db, reference, accessToken) {
  const cfg = config();
  if (!cfg) throw unavailable();
  const connection = await db.getConnection();
  let order;
  let attempt;
  try {
    await connection.beginTransaction();
    order = await orderForAccess(connection, reference, accessToken, true);
    if (await quoteExists(connection, order.id)) throw new HttpError(409, 'QUOTED_PAYMENT_GATED', 'This order has a separate quote. The earlier test checkout amount cannot be used.');
    const [[existing]] = await connection.execute('SELECT * FROM payment_attempts WHERE order_id=? FOR UPDATE', [order.id]);
    if (existing) {
      if (order.status !== 'AWAITING_PAYMENT') throw new HttpError(409, 'ORDER_NOT_READY', 'This order is no longer awaiting checkout. Refresh its payment status.');
      if (existing.state === 'READY' && Date.now() >= Date.parse(`${existing.expires_at.replace(' ', 'T')}Z`)) {
        await connection.commit(); return { state: 'EXPIRY_REVIEW', reference, reused: true };
      }
      if (existing.state === 'READY') { await connection.commit(); return { state: 'READY', redirectUrl: existing.redirect_url, reference, reused: true }; }
      if (existing.state !== 'CREATING' || Date.now() - Date.parse(`${existing.updated_at.replace(' ', 'T')}Z`) < 30000) {
        await connection.commit(); return { state: existing.state, reference, reused: true };
      }
      attempt = existing;
      await connection.execute('UPDATE payment_attempts SET updated_at=UTC_TIMESTAMP() WHERE id=?', [attempt.id]);
    } else {
      const [items] = await connection.execute('SELECT product_id,product_name,quantity,unit_price_cents FROM order_items WHERE order_id=? ORDER BY id FOR UPDATE', [order.id]);
      const snapshot = validateSnapshot(order, items);
      const stock = await lockOrderStock(connection, order.id);
      for (const item of stock.items) {
        const product = stock.products.find(row => row.id === item.product_id);
        if (product.stock_quantity == null || Number(product.stock_quantity) < (stock.reserved.get(item.product_id) || 0)) throw new HttpError(409, 'STOCK_REVIEW_REQUIRED', 'Casa Hijama must reconcile tracked stock before checkout.');
      }
      const encoded = JSON.stringify(snapshot);
      const key = randomUUID();
      const expiry = isoSql(new Date(Date.now() + checkoutMinutes * 60000));
      const [created] = await connection.execute(`INSERT INTO payment_attempts
        (order_id,request_key,provider_mode,provider_merchant_id,amount_cents,currency,snapshot_json,snapshot_sha256,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?)`, [order.id, key, 'test', cfg.merchant, snapshot.totalCents, 'ZAR', encoded, createHash('sha256').update(encoded).digest('hex'), expiry]);
      attempt = { id: created.insertId, request_key: key, amount_cents: snapshot.totalCents, expires_at: expiry };
    }
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
  const gateway = await createAtGateway(cfg, order, attempt);
  const [saved] = await db.execute(`UPDATE payment_attempts SET checkout_id=?,redirect_url=?,state='READY',last_error_code=NULL
    WHERE id=? AND state='CREATING'`, [gateway.id, gateway.redirectUrl, attempt.id]);
  if (saved.affectedRows !== 1) throw new HttpError(409, 'CHECKOUT_STATE_CHANGED', 'The test checkout changed while it was being prepared. Refresh the payment page.');
  return { state: 'READY', redirectUrl: gateway.redirectUrl, reference, reused: false };
}

export async function readSignedWebhook(request, secret) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'JSON_REQUIRED', 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 65536) throw new HttpError(413, 'WEBHOOK_TOO_LARGE', 'Webhook body is too large.');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks);
  const id = request.headers['webhook-id'];
  const timestamp = request.headers['webhook-timestamp'];
  const signatures = request.headers['webhook-signature'];
  if (typeof id !== 'string' || !idPattern.test(id) || typeof timestamp !== 'string' || !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 180 || typeof signatures !== 'string') throw new HttpError(403, 'INVALID_WEBHOOK', 'Webhook verification failed.');
  const key = Buffer.from(secret.slice(6), 'base64');
  const expected = createHmac('sha256', key).update(id).update('.').update(timestamp).update('.').update(raw).digest('base64');
  const accepted = signatures.split(/\s+/).some(part => part.startsWith('v1,') && constantEqual(expected, part.slice(3)));
  if (!accepted) throw new HttpError(403, 'INVALID_WEBHOOK', 'Webhook verification failed.');
  let event;
  try { event = JSON.parse(raw.toString('utf8')); } catch { throw bad('Webhook JSON is invalid.'); }
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw bad('Webhook JSON is invalid.');
  return { event, webhookId: id, payloadSha256: createHash('sha256').update(raw).digest('hex') };
}

function eventCheckoutId(event) {
  return event.type === 'checkout.expired' ? event.payload?.id : event.payload?.metadata?.checkoutId;
}

export async function handleTestWebhook(db, request) {
  const cfg = config();
  if (!cfg) throw new HttpError(404, 'NOT_FOUND', 'Webhook route unavailable.');
  const { event, webhookId, payloadSha256 } = await readSignedWebhook(request, cfg.webhook);
  if (!idPattern.test(event.id || '') || !['payment.succeeded', 'payment.failed', 'checkout.expired'].includes(event.type) ||
      !checkoutPattern.test(eventCheckoutId(event) || '')) throw bad('Webhook event is invalid.');
  const checkoutId = eventCheckoutId(event);
  const [found] = await db.execute('SELECT order_id FROM payment_attempts WHERE checkout_id=?', [checkoutId]);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    let order = null;
    if (found.length) {
      const [[lockedOrder]] = await connection.execute('SELECT id,status,known_subtotal_cents FROM orders WHERE id=? FOR UPDATE', [found[0].order_id]);
      order = lockedOrder;
    }
    const [[attempt]] = await connection.execute('SELECT * FROM payment_attempts WHERE checkout_id=? FOR UPDATE', [checkoutId]);
    const [prior] = await connection.execute('SELECT event_id,webhook_id,payload_sha256 FROM payment_events WHERE event_id=? OR webhook_id=?', [event.id, webhookId]);
    if (prior.length) {
      if (prior[0].event_id !== event.id || prior[0].payload_sha256 !== payloadSha256) throw new HttpError(409, 'EVENT_ID_REUSED', 'Webhook event identity changed.');
      await connection.commit();
      return { repeated: true };
    }
    let result = 'UNKNOWN_CHECKOUT';
    if (attempt && order) {
      const hasQuote = await quoteExists(connection, order.id);
      const payload = event.payload || {};
      const matches = Number.isSafeInteger(payload.amount) && payload.amount === Number(attempt.amount_cents) && payload.currency === 'ZAR' &&
        payload.mode === 'test' && attempt.provider_mode === 'test' && attempt.provider_merchant_id === cfg.merchant &&
        Number(order.known_subtotal_cents) === Number(attempt.amount_cents);
      if (event.type === 'payment.succeeded' && hasQuote) {
        await connection.execute("UPDATE payment_attempts SET state='EXCEPTION',last_error_code='QUOTED_LATE_PAYMENT' WHERE id=?", [attempt.id]);
        await connection.execute("UPDATE orders SET status='PAYMENT_REVIEW' WHERE id=?", [order.id]);
        if (order.status !== 'PAYMENT_REVIEW') await advanceOrderNoticeVersion(connection, order.id, 'PROVIDER_PAYMENT_REVIEW');
        result = matches ? 'QUOTED_PAYMENT_REVIEW' : 'QUOTED_PAYMENT_MISMATCH_REVIEW';
      } else if (!matches) result = 'AMOUNT_OR_MODE_MISMATCH';
      else if (event.type === 'payment.succeeded') {
        if (order.status === 'AWAITING_PAYMENT' && ['READY', 'EXPIRY_REVIEW'].includes(attempt.state)) {
          await connection.execute("UPDATE payment_attempts SET state='SUCCEEDED' WHERE id=?", [attempt.id]);
          await connection.execute("UPDATE orders SET status='PAID' WHERE id=?", [order.id]);
          await advanceOrderNoticeVersion(connection, order.id, 'PROVIDER_PAID');
          result = 'PAID_VERIFIED';
        } else if (order.status === 'PAID' && ['SUCCEEDED', 'RECONCILED_PAID'].includes(attempt.state)) {
          result = 'SUCCESS_ALREADY_RECORDED';
        } else {
          await connection.execute("UPDATE payment_attempts SET state='EXCEPTION',last_error_code='LATE_OR_DUPLICATE_SUCCESS' WHERE id=?", [attempt.id]);
          if (['PAYMENT_EXPIRED', 'CANCELLED'].includes(order.status)) {
            await connection.execute("UPDATE orders SET status='PAYMENT_REVIEW' WHERE id=?", [order.id]);
            await advanceOrderNoticeVersion(connection, order.id, 'PROVIDER_LATE_PAYMENT');
          }
          result = 'LATE_OR_DUPLICATE_PAYMENT_REVIEW';
        }
      } else if (event.type === 'checkout.expired') {
        if (order.status === 'AWAITING_PAYMENT' && attempt.state === 'READY') {
          await connection.execute("UPDATE payment_attempts SET state='EXPIRY_REVIEW',expired_notified_at=UTC_TIMESTAMP() WHERE id=?", [attempt.id]);
          result = 'EXPIRY_REVIEW';
        } else result = 'EXPIRY_IGNORED';
      } else if (event.type === 'payment.failed' && order.status === 'AWAITING_PAYMENT' && attempt.state === 'READY') {
        await connection.execute("UPDATE payment_attempts SET last_error_code='PAYMENT_FAILED' WHERE id=?", [attempt.id]);
        result = 'PAYMENT_FAILED_RETRYABLE';
      } else result = 'PAYMENT_FAILED_IGNORED';
    }
    await connection.execute(`INSERT INTO payment_events
      (event_id,webhook_id,event_type,checkout_id,attempt_id,payload_sha256,result) VALUES (?,?,?,?,?,?,?)`,
    [event.id, webhookId, event.type, checkoutId, attempt?.id || null, payloadSha256, result]);
    await connection.commit();
    return { received: true, result };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function reconcileExpiredTestCheckouts(db) {
  const cfg = config();
  if (!cfg) return { checked: 0, released: 0 };
  const [candidates] = await db.execute(`SELECT id,order_id,checkout_id,amount_cents FROM payment_attempts
    WHERE (state='EXPIRY_REVIEW' AND expired_notified_at < UTC_TIMESTAMP() - INTERVAL ? HOUR)
       OR (state='READY' AND expires_at < UTC_TIMESTAMP() - INTERVAL ? HOUR) LIMIT 20`, [expiryGraceHours, expiryGraceHours]);
  let released = 0;
  for (const candidate of candidates) {
    let provider;
    try {
      const response = await fetch(`${cfg.gateway}/api/checkouts/${encodeURIComponent(candidate.checkout_id)}`, {
        headers: { Authorization: `Bearer ${cfg.key}` }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) continue;
      provider = await response.json();
    } catch { continue; }
    if (provider?.id !== candidate.checkout_id || provider?.processingMode !== 'test' || Number(provider.amount) !== Number(candidate.amount_cents) ||
        provider.currency !== 'ZAR' || String(provider.merchantId) !== cfg.merchant) continue;
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[order]] = await connection.execute('SELECT id,status FROM orders WHERE id=? FOR UPDATE', [candidate.order_id]);
      const [[attempt]] = await connection.execute('SELECT state FROM payment_attempts WHERE id=? FOR UPDATE', [candidate.id]);
      if (order?.status === 'AWAITING_PAYMENT' && ['EXPIRY_REVIEW', 'READY'].includes(attempt?.state)) {
        if (provider.status === 'expired') {
          await connection.execute("UPDATE payment_attempts SET state='EXPIRED' WHERE id=?", [candidate.id]);
          await connection.execute("UPDATE orders SET status='PAYMENT_EXPIRED' WHERE id=?", [candidate.order_id]);
          await advanceOrderNoticeVersion(connection, candidate.order_id, 'PROVIDER_EXPIRED');
          released += 1;
        } else if (provider.status === 'completed') {
          await connection.execute("UPDATE payment_attempts SET last_error_code='COMPLETED_WITHOUT_SIGNED_PAYMENT' WHERE id=?", [candidate.id]);
        }
      }
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }
  return { checked: candidates.length, released };
}

export function startTestPaymentWorker(readyDatabase) {
  if (!config()) return;
  const timer = setInterval(async () => {
    try { const db = await readyDatabase(); if (db) await reconcileExpiredTestCheckouts(db); }
    catch (error) { console.error('Casa test checkout reconciliation:', error?.code || error?.name || 'unknown'); }
  }, 10 * 60 * 1000);
  timer.unref?.();
}
