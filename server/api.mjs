import { body, checkOrigin, HttpError, json, rateLimit, unavailable } from './api-utils.mjs';
import { readyDb, databaseConfigured, settings } from './db.mjs';
import { handleAdmin } from './admin-api.mjs';
import { availability, bookingOptions, catalog, createBooking, createEnquiry, createOrder, quoteOrder } from './public-api.mjs';
import { createBodyCheckin } from './body-checkins.mjs';
import { extendedContentKeys } from '../shared/content-fields.mjs';
import { serveMedia } from './media-cms.mjs';
import { handleTestWebhook, paymentStatus, startTestCheckout } from './payment-checkout.mjs';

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
    if (request.method === 'GET' && path === '/api/site-content') {
      const values = await settings(db);
      return json(response, 200, { data: { home_hero_title: values.home_hero_title, home_hero_body: values.home_hero_body, shop_intro: values.shop_intro, whatsapp_phone: values.whatsapp_phone, contact_email: values.contact_email, team_title: values.team_title, team_body: values.team_body, team_caption_1: values.team_caption_1, team_caption_2: values.team_caption_2, team_caption_3: values.team_caption_3, team_caption_4: values.team_caption_4, team_caption_5: values.team_caption_5, ...Object.fromEntries(extendedContentKeys.map(key => [key, values[key]])) } });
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
