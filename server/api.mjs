import { body, checkOrigin, cookie, HttpError, json, rateLimit, unavailable } from './api-utils.mjs';
import { readyDb, databaseConfigured, settings } from './db.mjs';
import { handleAdmin } from './admin-api.mjs';
import { availability, bookingOptions, catalog, createBooking, createEnquiry, createOrder, quoteOrder } from './public-api.mjs';
import { createBodyCheckin, resumeBodyCheckin } from './body-checkins.mjs';
import { extendedContentKeys } from '../shared/content-fields.mjs';
import { serveMedia } from './media-cms.mjs';
import { handleTestWebhook, paymentStatus, startTestCheckout } from './payment-checkout.mjs';
import { businessProfileFromSettings } from './business-profile.mjs';
import { safePublicContent } from './content-cms.mjs';
import { publicServiceFacts } from './service-facts.mjs';
import { createBuyerSession, decideOrderQuote, loadBuyerSession, privateOrderStatus, quoteLocalTestMode } from './order-quotes.mjs';

const buyerCookieName = 'casa_buyer_session';
export const buyerTransport = request => {
  if (request.socket?.encrypted === true) return true;
  const remote = request.socket?.remoteAddress?.replace(/^::ffff:/, '');
  const trusted = (process.env.CASA_TRUSTED_PROXY_IPS || '').split(',').map(value => value.trim()).filter(Boolean);
  return Boolean(remote && trusted.includes(remote) && request.headers['x-forwarded-proto'] === 'https');
};
const requireBuyerTransport = request => {
  if (!buyerTransport(request) && !quoteLocalTestMode()) throw new HttpError(403, 'HTTPS_REQUIRED', 'Open the private link over HTTPS.');
};

export async function handleApi(request, response, url) {
  const path = url.pathname;
  if (!path.startsWith('/api/')) return false;
  try {
    if (path === '/api/health' && request.method === 'GET') {
      try {
        const db = await readyDb();
        if (!db) return json(response, 200, { data: { status: 'degraded', database: 'not_configured' } });
        await db.query('SELECT 1');
        return json(response, 200, { data: { status: 'ok', database: 'ready' } });
      } catch {
        return json(response, 200, { data: { status: 'degraded', database: 'unavailable' } });
      }
    }
    if (!databaseConfigured()) throw unavailable();
    const db = await readyDb();
    if (!db) throw unavailable();
    if (path === '/api/payments/yoco-test/webhook' && request.method === 'POST') {
      return json(response, 200, { data: await handleTestWebhook(db, request) });
    }
    const input = ['POST', 'PATCH', 'PUT'].includes(request.method) && !(path === '/api/admin/media' && request.method === 'POST') ? await body(request) : null;
    if (path.startsWith('/api/admin/')) {
      await handleAdmin(db, request, response, path, input);
      return true;
    }
    if (path.startsWith('/api/media/')) { await serveMedia(db, request, response, path); return true; }
    if (request.method === 'GET' && path === '/api/catalog') return json(response, 200, { data: await catalog(db) });
    if (request.method === 'GET' && path === '/api/service-facts') return json(response, 200, { data: await publicServiceFacts(db) });
    if (request.method === 'GET' && path === '/api/site-content') {
      const values = await settings(db);
      const publishedCopy = await safePublicContent(db);
      return json(response, 200, { data: { home_hero_title: publishedCopy.home_hero_title, home_hero_body: publishedCopy.home_hero_body, shop_intro: publishedCopy.shop_intro, whatsapp_phone: values.whatsapp_phone, business_profile: businessProfileFromSettings(values), contact_email: values.contact_email, team_title: publishedCopy.team_title, team_body: publishedCopy.team_body, team_caption_1: publishedCopy.team_caption_1, team_caption_2: publishedCopy.team_caption_2, team_caption_3: publishedCopy.team_caption_3, team_caption_4: publishedCopy.team_caption_4, team_caption_5: publishedCopy.team_caption_5, ...Object.fromEntries(extendedContentKeys.map(key => [key, publishedCopy[key]])) } });
    }
    if (request.method === 'POST' && path === '/api/orders/quote') {
      checkOrigin(request);
      rateLimit(request, 'order-quote', 120, 10 * 60 * 1000);
      return json(response, 200, { data: await quoteOrder(db, input) });
    }
    if (request.method === 'POST' && path === '/api/orders/request') {
      checkOrigin(request);
      rateLimit(request, 'order-request', 12, 60 * 60 * 1000);
      return json(response, 201, { data: await createOrder(db, input) });
    }
    const buyerSession = /^\/api\/orders\/(CHO-\d{6,20})\/private-session$/.exec(path);
    if (request.method === 'POST' && buyerSession) {
      checkOrigin(request);
      requireBuyerTransport(request);
      rateLimit(request, 'private-order-session', 20, 10 * 60 * 1000);
      const session = await createBuyerSession(db, buyerSession[1], input);
      const secure = buyerTransport(request) || !quoteLocalTestMode() ? '; Secure' : '';
      return json(response, 200, { data: { csrfToken: session.csrfToken, scope: session.scope,
        expiresInSeconds: session.expiresInSeconds } }, { 'Cache-Control': 'no-store',
        'Set-Cookie': `${buyerCookieName}=${session.sessionToken}; Path=/api/orders; HttpOnly; SameSite=Strict; Max-Age=900${secure}` });
    }
    const privateStatus = /^\/api\/orders\/(CHO-\d{6,20})\/private-status$/.exec(path);
    if (request.method === 'POST' && privateStatus) {
      checkOrigin(request);
      requireBuyerTransport(request);
      rateLimit(request, 'private-order-status', 30, 10 * 60 * 1000);
      const session = await loadBuyerSession(db, privateStatus[1], cookie(request, buyerCookieName));
      return json(response, 200, { data: await privateOrderStatus(db, privateStatus[1], { buyerSession: session }) }, { 'Cache-Control': 'no-store' });
    }
    const quoteDecision = /^\/api\/orders\/(CHO-\d{6,20})\/quote-decision$/.exec(path);
    if (request.method === 'POST' && quoteDecision) {
      checkOrigin(request);
      requireBuyerTransport(request);
      rateLimit(request, 'private-quote-decision', 12, 60 * 60 * 1000);
      const session = await loadBuyerSession(db, quoteDecision[1], cookie(request, buyerCookieName), request.headers['x-csrf-token'], true);
      return json(response, 200, { data: await decideOrderQuote(db, quoteDecision[1],
        { decision: input?.decision, operationId: input?.operationId, sessionQuoteId: session.quoteId }) }, { 'Cache-Control': 'no-store' });
    }
    const testCheckout = /^\/api\/orders\/(CHO-\d{6,20})\/test-checkout$/.exec(path);
    if (request.method === 'POST' && testCheckout) {
      checkOrigin(request);
      rateLimit(request, 'test-checkout', 15, 60 * 60 * 1000);
      return json(response, 200, { data: await startTestCheckout(db, testCheckout[1], input?.accessToken) });
    }
    const testStatus = /^\/api\/orders\/(CHO-\d{6,20})\/test-payment$/.exec(path);
    if (request.method === 'GET' && testStatus) {
      rateLimit(request, 'test-payment-status', 60, 10 * 60 * 1000);
      return json(response, 200, { data: await paymentStatus(db, testStatus[1], request.headers['x-order-access']) });
    }
    if (request.method === 'POST' && path === '/api/enquiries') {
      checkOrigin(request);
      rateLimit(request, 'enquiry-request', 8, 60 * 60 * 1000);
      return json(response, 201, { data: await createEnquiry(db, input) });
    }
    if (request.method === 'POST' && path === '/api/body-checkins') {
      checkOrigin(request);
      rateLimit(request, 'body-checkin', 5, 60 * 60 * 1000);
      return json(response, 201, { data: await createBodyCheckin(db, input) });
    }
    if (request.method === 'POST' && path === '/api/body-checkins/resume') {
      checkOrigin(request);
      rateLimit(request, 'body-checkin-resume', 30, 60 * 60 * 1000);
      return json(response, 200, { data: await resumeBodyCheckin(db, input) });
    }
    if (request.method === 'GET' && path === '/api/booking/options') return json(response, 200, { data: await bookingOptions(db) });
    if (request.method === 'GET' && path === '/api/booking/availability') return json(response, 200, { data: await availability(db, url.searchParams) });
    if (request.method === 'POST' && path === '/api/booking/request') {
      checkOrigin(request);
      rateLimit(request, 'booking-request', 12, 60 * 60 * 1000);
      return json(response, 201, { data: await createBooking(db, input) });
    }
    throw new HttpError(404, 'NOT_FOUND', 'API route not found.');
  } catch (error) {
    if (!(error instanceof HttpError)) {
      console.error('Casa API error:', error?.code || error?.name || 'unknown');
      error = unavailable();
    }
    if (!response.headersSent) json(response, error.status, { error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } });
    return true;
  }
}
