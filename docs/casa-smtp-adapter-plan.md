# Casa SMTP transport slice — 2026-12-28

## Outcome and scope

Staff can configure the owner-selected Smart AI Solutions SMTP route and see booking email readiness only when the configured route can attempt delivery. Existing GoDaddy loopback gateway remains the default. A test operator can run the same booking notice and controlled-test actions against a fake SMTP transport and see accepted, definite pre-send failure, or uncertain status without a duplicate replay.

## Connection

Booking request/confirmation/reminder or controlled test -> existing outbox/recipient policy -> explicit transport selection -> Nodemailer SMTP with TLS and authenticated sender -> accepted message ID or a classified issue in the existing Staff notification view. `replyTo` remains Casa's public Gmail. SMTP From defaults to the authenticated SMTP user, so a Casa-domain mailbox is not implied.

## Decisions and gates

- `CASA_EMAIL_TRANSPORT=smtp` opts into SMTP. Unset keeps the documented GoDaddy gateway.
- SMTP requires `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, and port 465 or 587. Port 587 requires STARTTLS; certificate validation stays on. No secrets enter the repository or logs.
- Missing SMTP config makes readiness false and the worker stays off. Definite pre-send rejection may retry; ambiguous handoff is marked UNKNOWN for Staff review.
- Local fake transport proves code paths. No real mailbox receipt, production secret write, or live delivery is claimed. PREVIEW shares production data, so no preview test send.
- `notificationReadiness` still uses worker heartbeat and queue age for the default GoDaddy gateway. Neither a healthy heartbeat nor SMTP configuration proves an inbox receipt. Staff must complete the existing controlled test-send and receipt-code workflow before enabling bookings operationally. A transport-bound receipt gate requires separate persisted sender identity and an owner rollout decision.

## Proof

Run the existing isolated notification and order-notice tests for gateway compatibility. Add a fake SMTP transport test for accepted, known pre-send failure and ambiguous handoff; verify staff/customer booking notice handling and readiness. Record the exact source revision and keep live delivery open until a controlled Staff and customer inbox receipt is observed.

## Current verification

- `node server/tests/email-smtp-transport.mjs`: pass (fake transport, no network email) on patched Nodemailer 11.4.1. The owner-selected Smart AI pattern uses Nodemailer's `createTransport` and `sendMail`; its pinned major version 8 had active advisories, so this branch uses the fixed major version and rechecked the API. Existing mysql2 and Vite audit findings are separate project follow-ups.
- `npm run build`: pass.
- `scripts/with-isolated-mysql8.ps1 -NodeScript server/tests/order-notices.mjs`: pass, with existing fake gateway and disposal.
- Legacy `server/tests/notifications.mjs` could not reach its booking assertions. One run had a 20-second fixture startup timeout; a logged run reached the app and exposed the current API's separate booking switch requirement; after adjusting only the temporary fixture, it reached `CAPACITY_NOT_SET`, then `THERAPIST_CALENDAR_NOT_READY`. Those fixture edits were reverted. Current source requires therapist hours, verified capacity and service facts; `server/tests/booking-e2e-joined.mjs` and `server/tests/service-facts-fixture.mjs` show the modern setup. This legacy suite remains unverified for the new branch, not a pass.
