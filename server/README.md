# Casa Hijama CMS and request API

The Node server serves the built site and `/api/*`. It uses the managed MySQL database supplied with GoDaddy Node.js Hosting. Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in the hosting environment. The schema and seed catalog are applied automatically on the first API request. Do not run preview tests against the production database: GoDaddy preview and published deployments share database credentials.

## First administrator

Set a random secret of at least 32 characters as `CMS_SETUP_TOKEN` in the hosting environment. Visit `/super-admin`; the first-account setup screen can submit the token, an email, a display name, and a password of at least 12 characters. This creates the Super Admin account. `GET /api/admin/bootstrap-status` reports whether setup is available. `POST /api/admin/bootstrap` accepts `{setupToken,email,password,displayName}` once. After an administrator exists, the setup route closes even if the environment variable remains. Remove `CMS_SETUP_TOKEN` after setup. The Super Admin creates the client's staff account in the CMS Accounts view; staff sign in at `/admin`.

For automated staging only, `CMS_BOOTSTRAP_EMAIL` plus a scrypt hash in `CMS_BOOTSTRAP_PASSWORD_HASH` can seed the first administrator. Do not put a plaintext password in source code or deployment variables.

## Operating model

The catalog starts with the 30 products in `products.json`. Editors can change price, availability, images, and copy in `/admin`. Product images accept a local `/assets/` path or an HTTPS image URL. The bag uses `POST /api/orders/quote` with `{items:[{id,quantity}]}` to read current prices and availability from the database. It returns `{data:{knownSubtotal,hasUnknownPrices,items,caveat}}` without creating an order. Unknown-price items have a `null` line total and are excluded from the subtotal. The checkout records an **order request** with a fresh server-calculated known-price subtotal and opens a prefilled WhatsApp message; it does not charge a card or promise stock. A payment link can be saved against an order after the team confirms its amount and availability.

Online booking starts disabled, with no opening hours. Configure hours and treatments in `/admin` before enabling it. Appointment submissions reserve 15-minute segments against a therapist, so overlapping requests cannot be accepted. They remain **requests** until staff confirms them. Rejecting or cancelling a request releases its slot. The booking timezone is `Africa/Johannesburg`, with a 12-hour lead and 60-day horizon.

Each treatment starts with a 60-minute post-session gap. `PATCH /api/admin/services/:id` accepts `durationMinutes` and `bufferMinutes` in 15-minute increments (15–240 minutes for duration; 0–180 for gap). A change recalculates slot holds and end times for future pending/confirmed appointments without moving their starts. The whole edit is rejected with HTTP 409 `SCHEDULE_CONFLICT` if a new interval overlaps another appointment. The response includes `adjustedFutureBookings` and `clientUpdateNeeded`; staff should contact affected clients when treatment duration changes. The one-time default migration updates only the unmistakably untouched four-service 15-minute seed with no bookings; it preserves customized or already-booked schedules for staff review.

`PATCH /api/admin/bookings/:id/schedule` accepts `{serviceId,therapistId,date,time}` for a pending or confirmed appointment. It uses the same active treatment/therapist, opening-hours, 12-hour lead, 60-day horizon, and collision rules as the public calendar. A changed schedule atomically releases and reassigns slot holds, returns the new details and `needsClientConfirmation: true`, and sets the status to `REQUESTED`. No message is sent automatically; staff must contact the client to confirm the new time. A collision returns HTTP 409 `SLOT_TAKEN` without changing the appointment. Both admin endpoints require a valid admin session and `X-CSRF-Token`.

Weekly off days use an empty day array in `opening_hours`. Staff can set `closed_dates` through `PATCH /api/admin/settings` as an array of unique `YYYY-MM-DD` dates within the public 60-day booking horizon; the API sorts and deduplicates them. `/api/booking/options` exposes `closedDates` and `weeklyOffDays` (0 is Sunday). Until any weekly hours are configured, `weeklyOffDays` stays empty so the manual preferred-date enquiry remains usable. Closed or off dates return `closed: true` and no slots from `/api/booking/availability`; crafted public requests and changed staff reschedules are rejected. A settings edit that would place an existing future pending or confirmed appointment outside the new schedule returns HTTP 409 `SCHEDULE_CONFLICT` with the affected count and references; staff must reschedule those clients first. Turning live booking off does not cancel existing appointments.

Admin login uses a one-day HttpOnly, SameSite=Strict cookie. Every admin mutation requires the CSRF token returned by `/api/admin/me` in `X-CSRF-Token`. Login and public submissions are rate limited. Request IDs on order and booking submissions are optional UUIDs that prevent duplicate records on retry.

The login endpoint accepts `expectedRole: 'STAFF' | 'SUPER_ADMIN'`; the two CMS entry pages send their own role. `/api/admin/users` and `/api/admin/users/:id` require Super Admin on the server, and account creation is limited to staff. Both roles can change their own password via `/api/admin/change-password`; this revokes all their sessions. A Super Admin reset revokes the target's sessions. A new install defaults accounts to staff, while a one-time migration assigns the oldest pre-role administrator to Super Admin. No password hash is returned by the account API. Without verified email delivery, staff password recovery is a Super Admin reset.

The first account created through `/api/admin/bootstrap` is marked `mustChangePassword`. Its first login can access only `/api/admin/me`, logout, and `/api/admin/change-password`; all other CMS routes respond `PASSWORD_CHANGE_REQUIRED`. Changing the password clears the flag and revokes all sessions, requiring a fresh sign-in. The owner's temporary credential must not be stored in source or deployment variables.

The separate WhatsApp enquiry dialog saves name, email, category, optional phone/message, and consent via `POST /api/enquiries` before returning a prefilled WhatsApp link. The link uses the CMS-managed `whatsapp_phone` setting, initially `27838738292` (+27 83 873 8292). Both roles can review and update enquiry status in the CMS. No WhatsApp message is sent automatically.

There is no outgoing email or payment gateway configured. WhatsApp URLs are returned to the browser for customer-initiated handoff; the site does not send WhatsApp messages itself.

## People section content

The Home “People you talk to” title, introduction, and five journey captions are editable under Site settings. Use `|` in the title to separate its teal second line, for example `The people | you talk to.`. The portraits are illustrative assets in the site build, not photos of actual staff; replace them with approved staff photos when provided.

## Local verification

Use an isolated MySQL database; never point tests at the GoDaddy database. With `DB_*` and `PORT=4180` set, run `npm run build`, `npm start`, and in another process `node server/tests/integration.mjs`. The test exercises the HTTP catalog, order idempotency and pricing, admin session, booking availability and collision, slot release, and dashboard. It creates test order and appointment records in the chosen database.

For the scheduling transaction checks, set `TEST_DB_PASSWORD` to the local MySQL root password and run `node server/tests/schedule.mjs`. This test creates and removes its own isolated database and checks the initial one-hour gap, future slot recalculation, overlap rollback, reschedule, and rejected reschedule rollback. Never use a production MySQL host for this test.
