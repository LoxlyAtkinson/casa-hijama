# CMS capability baseline — 2026-11-28

This is a source and isolated-runtime inventory, not authenticated browser acceptance. The working tree may change after this snapshot; recheck relevant rows against the release revision.

| Actor / outcome | Current evidence | Gap to goal | Priority |
|---|---|---|---|
| Staff signs in and accesses allowed areas | `server/admin-api.mjs` has HttpOnly SameSite Strict sessions, CSRF, role checks and a first-password gate. Isolated `server/tests/admin-roles.mjs` passed after requiring temporary-password change on staff creation/reset. | Fresh browser role journeys, recovery and access audit remain. | P1 |
| Staff configures booking | `src/admin.js` provides treatments, duration/gap, therapists, weekly hours, off days and closures; `server/booking-admin.mjs` handles schedule edits. Existing isolated schedule evidence in `.experience/casa-booking-setup/`. | Real client hours/capacity, authenticated browser-to-public check and conflict regression before live enablement. | P1 |
| Visitor requests booking | `src/booking.js` has treatment-first date/slot selection. Manual/group/no-live-slot paths now persist `/api/enquiries` and show a CHE reference before optional WhatsApp; `scripts/verify-booking-manual-enquiry.mjs` and selection checks passed. | Isolated database and final rendered evidence for revised manual path; real staff receipt. | P1 |
| Staff handles messages | Admin enquiries/check-ins, notifications outbox, retry/reissue and controlled test send exist. Historical booking review C7 blocked actual inbox receipt. | Confirm actual staff/customer inbox delivery, sender/reply routing, privacy and recovery. | P1 |
| Owner manages products/orders | Admin catalogue/order controls and public quote/order request exist; `src/shop.js` now exposes active CMS additions and respects finite/zero stock. | Authenticated admin-to-public browser proof; paid checkout, provider decision, settlement proof and fulfilment/refund policy. Current `PAID` order status is manually settable, so it is not settlement evidence. | P1 |
| Owner edits public content | Site settings edit WhatsApp, contact email, home hero, shop intro and team text/captions; `/api/site-content` maps to public DOM. | Most page sections, media, preview/publish/version/rollback and browser proof remain. | P1 |
| Owner operates and recovers CMS | Dashboard counts pending orders/bookings and low stock. | Access audit, export, backup/restore, monitoring and recovery UI. | P2 |

The baseline is intentionally incomplete until a signed-in staff browser walkthrough freezes every control, empty/error state, viewport and corresponding numbered experience criteria. No row above is a full-domain PASS.
