# Casa Hijama CMS and request API

The Node server serves the built site and `/api/*`. It uses the managed MySQL database supplied with GoDaddy Node.js Hosting. Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in the hosting environment. The schema and seed catalog are applied automatically on the first API request. Do not run preview tests against the production database: GoDaddy preview and published deployments share database credentials.

## First administrator

Set a random secret of at least 32 characters as `CMS_SETUP_TOKEN` in the hosting environment. Visit `/admin`; the first-admin setup screen can submit the token, an email, a display name, and a password of at least 12 characters. `GET /api/admin/bootstrap-status` reports whether setup is available. `POST /api/admin/bootstrap` accepts `{setupToken,email,password,displayName}` once. After an administrator exists, the setup route closes even if the environment variable remains. Remove `CMS_SETUP_TOKEN` after setup.

For automated staging only, `CMS_BOOTSTRAP_EMAIL` plus a scrypt hash in `CMS_BOOTSTRAP_PASSWORD_HASH` can seed the first administrator. Do not put a plaintext password in source code or deployment variables.

## Operating model

The catalog starts with the 30 products in `products.json`. Editors can change price, availability, images, and copy in `/admin`. Product images accept a local `/assets/` path or an HTTPS image URL. The bag uses `POST /api/orders/quote` with `{items:[{id,quantity}]}` to read current prices and availability from the database. It returns `{data:{knownSubtotal,hasUnknownPrices,items,caveat}}` without creating an order. Unknown-price items have a `null` line total and are excluded from the subtotal. The checkout records an **order request** with a fresh server-calculated known-price subtotal and opens a prefilled WhatsApp message; it does not charge a card or promise stock. A payment link can be saved against an order after the team confirms its amount and availability.

Online booking starts disabled, with no opening hours. Configure hours and treatments in `/admin` before enabling it. Appointment submissions reserve 15-minute segments against a therapist, so overlapping requests cannot be accepted. They remain **requests** until staff confirms them. Rejecting or cancelling a request releases its slot. The booking timezone is `Africa/Johannesburg`, with a 12-hour lead and 60-day horizon.

Admin login uses a one-day HttpOnly, SameSite=Strict cookie. Every admin mutation requires the CSRF token returned by `/api/admin/me` in `X-CSRF-Token`. Login and public submissions are rate limited. Request IDs on order and booking submissions are optional UUIDs that prevent duplicate records on retry.

There is no outgoing email or payment gateway configured. WhatsApp URLs are returned to the browser for customer-initiated handoff; the site does not send WhatsApp messages itself.

## People section content

The Home “People you talk to” title, introduction, and five journey captions are editable under Site settings. Use `|` in the title to separate its teal second line, for example `The people | you talk to.`. The portraits are illustrative assets in the site build, not photos of actual staff; replace them with approved staff photos when provided.

## Local verification

Use an isolated MySQL database; never point tests at the GoDaddy database. With `DB_*` and `PORT=4180` set, run `npm run build`, `npm start`, and in another process `node server/tests/integration.mjs`. The test exercises the HTTP catalog, order idempotency and pricing, admin session, booking availability and collision, slot release, and dashboard. It creates test order and appointment records in the chosen database.
