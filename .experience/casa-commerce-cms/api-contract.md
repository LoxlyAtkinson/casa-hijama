# Casa CMS API contract

All JSON API responses use `{ data }` for success and `{ error: { code, message } }` for failure. Do not expose SQL or credential details. Public mutation requests are JSON, capped at 32 KiB. All times are Cape Town local `YYYY-MM-DD` and `HH:mm`; timezone is `Africa/Johannesburg`.

## Public

- `GET /api/health` → `{ data: { status, database } }`.
- `GET /api/catalog` → `{ data: { products: [{ id, name, cat, desc, price, priceLabel, active, stockStatus, image }] } }`. Only active products returned.
- `GET /api/site-content` → public hero/shop/contact copy and editable `team_title`, `team_body`, `team_caption_1` through `team_caption_5`.
- `POST /api/orders/quote` body `{ items: [{ id, quantity }] }` → `{ data: { knownSubtotal, hasUnknownPrices, items, caveat } }`. Reads current database prices and availability without creating a request. An unavailable item returns 409.
- `POST /api/orders/request` body `{ customer: { name, phone, email }, fulfillment: { method: "collection"|"delivery", address? }, items: [{ id, quantity }], notes?, consent: true }`. Re-read active products and prices; persist order/items. Return 201 `{ data: { reference, status: "REQUESTED", knownSubtotal, hasUnknownPrices, whatsappUrl } }`.
- `GET /api/booking/options` → `{ data: { enabled, timezone, services, therapists, minDate, maxDate } }`.
- `GET /api/booking/availability?date=YYYY-MM-DD&serviceId=N&therapistId=N|any` → `{ data: { date, slots: [{ time, available }] } }`. Disabled state returns empty slots and explanatory message.
- `POST /api/booking/request` body `{ name, phone, email?, serviceId, therapistId: N|"any", date, time, people: 1, notes?, consent: true }`. Server validates and reserves all 15-minute segments for service duration plus buffer in one transaction; concurrent overlap returns 409. Return 201 `{ data: { reference, status: "REQUESTED", whatsappUrl } }`.

## Admin

One private staff area at `/admin`; admin endpoints require authenticated HttpOnly same-site session. Mutations also require matching origin and `X-CSRF-Token`. Login and public mutations are rate limited. Initial admin is provisioned only when an explicit server-side bootstrap secret is configured; no default password.

- `POST /api/admin/login` body `{ email, password }` → `{ data: { admin, csrfToken } }`; sets session cookie.
- `GET /api/admin/bootstrap-status` reports whether one-time first-admin setup is available; `POST /api/admin/bootstrap` requires the server-side `CMS_SETUP_TOKEN`, an email, display name and password. It closes after the first admin exists.
- `POST /api/admin/logout`, `GET /api/admin/me`.
- `GET /api/admin/dashboard` → pending order/booking counts, low-stock count.
- `GET /api/admin/products`, `POST /api/admin/products`, `PATCH /api/admin/products/:id`.
- `GET /api/admin/orders`, `PATCH /api/admin/orders/:id` for status and optional staff-created payment link.
- `GET /api/admin/bookings`, `PATCH /api/admin/bookings/:id` for confirm/reject/cancel.
- `GET /api/admin/services`, `PATCH /api/admin/services/:id`; `GET /api/admin/therapists`, `PATCH /api/admin/therapists/:id`.
- `GET /api/admin/settings`, `PATCH /api/admin/settings` for WhatsApp number, booking enabled flag, opening hours, and core public text.

Public WhatsApp links are client-initiated. Admin actions may prepare `wa.me` links but must not send messages automatically. No API accepts card information. If the database is unavailable, public catalog falls back to the existing static catalog and booking falls back to its current WhatsApp request, while admin shows a service-unavailable state.
