# Phase 1 worksheet

## Request and outcome
Owner requested a goal to build out every feature needed in the Casa CMS. The operational outcome is that Casa staff can run bookings, commerce and content without a developer, while visitors see the same current state and receive reliable next-step feedback.

## Known starting point
`src/admin.js` has Overview, Orders, Enquiries, Body check-ins, Appointments, Notifications, Products, Booking setup, Site settings and Team accounts. `server/migrations/001-init.mjs` has corresponding tables. These are implementation leads, not evidence that every journey works. Existing booking review is `.experience/casa-booking-setup/reviews/implementation-r6.md`; its external inbox receipt remained outstanding. Production booking was intentionally disabled pending client configuration. The working branch is `codex/commerce-cms` and tracked files were clean at goal creation.

## Boundaries and assumptions
Maintain the existing React/Node/MySQL app and Casa identity. Reuse existing admin and public flows before adding systems. Client chooses their own hours, off days, closures and buffer; do not invent live hours. Protect health-related check-ins and contact details. Avoid recurring WordPress/Shopify/CMS fees. Actual online payment and transactional mail may have unavoidable provider terms or fees; record an explicit decision before provisioning or spending. No change to live DNS or production settings occurs merely by executing this goal.

## Scope map
1. Baseline and acceptance: map roles, controls, data and actual journeys.
2. Secure CMS access and operations: superadmin/staff roles, first login, recovery, audit, dashboard.
3. Bookings and communications: services, durations, gaps, staff schedules, off days, closures, day slots, requests, reschedule/cancel, confirmations/reminders, WhatsApp and check-ins.
4. Commerce: catalogue, media, variants/stock, cart/order lifecycle, fulfilment, customer notices and payment approach.
5. Content and release: page/section editing, preview/publish, media, safe deployment, analytics/export and final independent acceptance.

## Risk tier and evidence
Full gauntlet: production-facing CMS, personal data, ecommerce, booking and outbound email. For user-facing claims, browser entry/action/feedback/destination/recovery plus database state are needed. Email claims need actual authorized inbox receipts. Release needs independent review and production smoke.
