import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:4180';
let cookie = '';
let csrf = '';

async function call(path, method = 'GET', payload, expected = 200, admin = false) {
  const headers = { Accept: 'application/json' };
  if (payload !== undefined) { headers['Content-Type'] = 'application/json'; headers.Origin = base; }
  if (admin) { headers.Cookie = cookie; headers['X-CSRF-Token'] = csrf; }
  const response = await fetch(base + path, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
  const result = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
  return { response, result };
}

function tomorrow() {
  const now = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const { result: health } = await call('/api/health');
assert.equal(health.data.database, 'ready');
const { result: firstCatalog } = await call('/api/catalog');
assert.equal(firstCatalog.data.products.length, 30);
assert(firstCatalog.data.products.every(product => product.image && product.stockStatus));
const { result: disabled } = await call('/api/booking/options');
assert.equal(typeof disabled.data.enabled, 'boolean');

const orderId = randomUUID();
const orderPayload = {
  requestId: orderId,
  customer: { name: 'Integration Guest', phone: '0712345678', email: 'guest@example.com' },
  fulfillment: { method: 'collection' },
  items: [{ id: 1, quantity: 2 }, { id: 3, quantity: 1 }],
  consent: true,
};
const { result: quote } = await call('/api/orders/quote', 'POST', { items: orderPayload.items });
assert.equal(quote.data.knownSubtotal, 560);
assert.equal(quote.data.hasUnknownPrices, true);
assert.equal(quote.data.items.length, 2);
assert.equal(quote.data.items.find(item => item.id === 3).lineTotal, null);
assert.match(quote.data.caveat, /excludes items awaiting a price/i);
await call('/api/orders/quote', 'POST', { items: [{ id: 999999, quantity: 1 }] }, 409);
await call('/api/orders/quote', 'POST', { items: [{ id: 1, quantity: 0 }] }, 400);
const { result: order } = await call('/api/orders/request', 'POST', orderPayload, 201);
assert.match(order.data.reference, /^CHO-/);
assert.equal(order.data.knownSubtotal, quote.data.knownSubtotal);
assert.equal(order.data.hasUnknownPrices, true);
assert.match(order.data.whatsappUrl, /^https:\/\/wa\.me\//);
const { result: repeatOrder } = await call('/api/orders/request', 'POST', orderPayload, 201);
assert.equal(repeatOrder.data.reference, order.data.reference);

const loginResponse = await call('/api/admin/login', 'POST', { email: 'test@casahijama.local', password: 'TestPass123!' });
cookie = loginResponse.response.headers.get('set-cookie')?.split(';')[0] || '';
csrf = loginResponse.result.data.csrfToken;
assert(cookie.startsWith('casa_admin_session='));
await call('/api/admin/me', 'GET', undefined, 200, true);
const { result: adminOrders } = await call('/api/admin/orders', 'GET', undefined, 200, true);
assert(adminOrders.data.orders.some(item => item.reference === order.data.reference));
await call(`/api/admin/orders/${adminOrders.data.orders.find(item => item.reference === order.data.reference).id}`, 'PATCH', { status: 'CONFIRMED' }, 200, true);

const allHours = Object.fromEntries(Array.from({ length: 7 }, (_, day) => [day, [['09:00', '18:00']]]));
await call('/api/admin/settings', 'PATCH', { opening_hours: allHours, booking_enabled: true }, 200, true);
const { result: enabled } = await call('/api/booking/options');
assert.equal(enabled.data.enabled, true);
const date = tomorrow();
const { result: openSlots } = await call(`/api/booking/availability?date=${date}&serviceId=1&therapistId=1`);
assert(openSlots.data.slots.some(slot => slot.time === '10:00' && slot.available));
const bookingPayload = {
  requestId: randomUUID(), name: 'Integration Guest', phone: '0712345678', email: 'guest@example.com',
  serviceId: 1, therapistId: 1, date, time: '10:00', people: 1, consent: true,
};
const { result: booking } = await call('/api/booking/request', 'POST', bookingPayload, 201);
assert.match(booking.data.reference, /^CHB-/);
const { result: repeatedBooking } = await call('/api/booking/request', 'POST', bookingPayload, 201);
assert.equal(repeatedBooking.data.reference, booking.data.reference);
await call('/api/booking/request', 'POST', { ...bookingPayload, requestId: randomUUID() }, 409);
const { result: adminBookings } = await call('/api/admin/bookings', 'GET', undefined, 200, true);
const row = adminBookings.data.bookings.find(item => item.reference === booking.data.reference);
assert(row);
await call(`/api/admin/bookings/${row.id}`, 'PATCH', { status: 'REJECTED' }, 200, true);
const { result: released } = await call(`/api/booking/availability?date=${date}&serviceId=1&therapistId=1`);
assert(released.data.slots.some(slot => slot.time === '10:00' && slot.available));
const { result: adminProducts } = await call('/api/admin/products', 'GET', undefined, 200, true);
assert.equal(adminProducts.data.products.length, 30);
const { result: dashboard } = await call('/api/admin/dashboard', 'GET', undefined, 200, true);
assert.equal(typeof dashboard.data.pendingOrders, 'number');
await call('/api/admin/logout', 'POST', {}, 200, true);
await call('/api/admin/me', 'GET', undefined, 401, true);
console.log('Casa CMS integration: 25 HTTP checks passed');
