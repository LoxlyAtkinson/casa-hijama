# Casa commerce and booking CMS acceptance contract

Date: 2026-11-28. Active task directory: `.experience/casa-commerce-cms/`.

## Outcome and scope

Extend the live Casa Hijama Node/Vite site with a no-new-monthly-fee shop, booking requests with real shared availability, WhatsApp handoff, and a private staff CMS. Keep the existing public visual identity, dark mode, home/body journey, product imagery, and current routes. Reuse Smart AI's server-validated pending-slot and staff-approval pattern, adapted to Casa's in-person treatments. Use GoDaddy Node.js Hosting's included managed MySQL; do not connect Casa to Smart AI's Supabase, CRM, or Teams. Payment is staff-confirmed: the site records an order request, then staff confirm stock, delivery and final price and can send a payment link. Do not imply the site charges a card or confirms an appointment automatically.

Entry routes: `/products`, `/#book`, `/admin`. Roles: public visitor, staff admin. Viewports: desktop 1440px and narrow 390px. Locale: English; times in Africa/Johannesburg and currency ZAR. Supported browser states: light/dark, reduced motion, loading, empty, validation error, network failure, pending, confirmed, cancelled. Existing public pages beyond the affected sections stay intact.

## Frozen criteria

C1 The existing catalog stays browsable with all 30 seeded products, search, filters, sorting, details, imagery, light/dark mode, and enquiry bag; live CMS data replaces static data when available and a safe fallback remains when the API is down.
C2 Visitors can review a bag, enter contact and collection/delivery preferences, see a server-calculated price summary and any unknown-price caveat, create a persisted order request, and continue to a prefilled WhatsApp message. No payment or fulfillment is represented as complete before staff action.
C3 The booking section offers service, therapist preference, date and available times from shared data where configured; submit is validated server-side, persists a pending request, prevents overlapping active bookings, and gives a WhatsApp continuation and failure recovery. Group requests and unavailable scheduling have a clear manual path.
C4 Staff can sign in to `/admin` and use a responsive CMS to manage products and availability, review and update orders and appointments, and update core contact/content settings. Unauthorized requests and browser-only edits cannot mutate server data.
C5 Product/order/booking values are validated on the server; prices are recalculated from stored products, no card details are accepted, and sessions use secure cookies, origin/CSRF checks, and rate limiting. Secrets remain out of browser bundles and Git.
C6 The GoDaddy adapter uses its `DB_*` environment variables and `mysql2`, versioned repeatable migrations, and safe seed behavior. Local MySQL setup and production prerequisites are documented. No customer records depend on process memory or deploy files.
C7 Critical journeys are browser-verified at 1440px and 390px, with keyboard, dark mode, reduced motion, loading/error recovery and no primary content clipping. Captures and a browser log bind the final revision.
C8 A fresh independent reviewer checks the frozen criteria and the final evidence, writes a raw verdict, and all required gates pass before claiming completion. Production publish must follow a verified preview and not expose unconfigured admin or booking features.

## Numbered changes

1. Add shared MySQL persistence and migrations for products, orders, services, therapists, availability, bookings, content settings, admins and sessions.
2. Add public catalog, order-request and booking API endpoints with server validation and WhatsApp handoff.
3. Add private admin login, dashboard, product, order, appointment, availability and settings screens.
4. Connect the current shop and home booking sections to the API while preserving safe fallback behavior.
5. Document setup, security, no-fee operating model, and validate local/preview journeys before publish.

## Section and control map

| Surface | Purpose and position | Adjacent relationship | Motion/static treatment |
| --- | --- | --- | --- |
| Product hero and showroom | Preserve the collection journey | Leads to catalog controls | Existing scroll motion; content remains readable without it |
| Catalog controls/cards/detail | Find and evaluate products | Leads to bag | Existing interaction and state; static text for reading |
| Bag and order form | Review quantities, contact, fulfillment, total and caveats | Leads to recorded request then WhatsApp | Drawer/dialog transition; explicit pending status and recovery link |
| Booking introduction and calendar | Explain request/confirmation, choose service/date/time | Leads to contact fields | Static calendar; selected and unavailable slots labelled, no decorative motion |
| Booking request result | Show reference and next action | Leads to WhatsApp or phone | Static persistent feedback for accessibility |
| Admin sign-in | Protect private workspace | Leads to dashboard | Static, clear errors and password visibility control |
| Admin dashboard | Surface pending work | Leads to orders, appointments and catalog | Static operational summary |
| Admin products | Manage names, prices, availability and visibility | Feeds public catalog | Static editable table/form, save feedback |
| Admin orders | Confirm stock, payment link and fulfillment state | Feeds WhatsApp staff follow-up | Static state badges and actions |
| Admin bookings/availability | Review pending requests, confirm/reject, configure slots | Feeds public calendar | Static calendar/list; collision feedback |
| Admin settings | Manage contact and content text | Feeds public pages/WhatsApp | Static form and save feedback |

## Hard limits and dependencies

GoDaddy's included managed MySQL is the intended production database; its `DB_*` settings must be verified on the actual app. Staff must configure real opening hours, therapists, services, and credentials before live slot booking is enabled. A payment processor account is not present; online card checkout remains an explicit later integration. The shop's request-to-payment-link path is the no-new-monthly-fee sales flow.
