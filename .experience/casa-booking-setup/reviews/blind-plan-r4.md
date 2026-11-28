# Blind booking email addendum review — round 4

## PM Filter

- **FACT:** C7 promises that the business receives one request email and that the business and visitor receive confirmation and one pre-appointment reminder, without stale or duplicate intended messages. This review assesses delivery, timing, privacy and customer expectation. Evidence inspected: C7 and the email addendum, plus minimal read-only booking/status/API/schema source. No gateway or inbox result was observed.

## Outcome Anchor

- **FACT:** After a saved online request, Casa receives a request notification. On a real staff confirmation, Casa and the visitor receive confirmation and one reminder for the current confirmed appointment time. Cancellation, rejection and rescheduling prevent obsolete reminders. The CMS tells staff what was accepted, pending, failed or ambiguous without implying inbox receipt.

## Verdict

**PARTIAL.** The outbox direction is sound and the mailbox entitlement is handled honestly, but the addendum does not yet specify a reliable reminder runner, a safe send-time schedule check, or sufficient end-to-end receipt evidence. It also leaves the frozen “no automatic client messaging” boundary contradictory to C7.

## What You Got Right

- **FACT:** The GoDaddy mailbox eligibility response is stated as `422 EMAIL_PLAN_NOT_AVAILABLE` plus `DOMAIN_NOT_ELIGIBLE`; the plan does not promise a mailbox or purchase one. It routes transaction mail through the local hosting gateway and replies to the existing Casa Gmail address.
- **FACT:** The plan uses a transactional MySQL outbox, unique logical event keys, actual status transitions, invalidation on reschedule, retry backoff, authenticated delivery state, and an explicit unknown-send state instead of blindly retrying ambiguous sends.
- **FACT:** It keeps booking-off/manual WhatsApp enquiries outside C7, requires a visitor email for saved online requests, distinguishes gateway acceptance from delivery, and avoids real recipient test mail in local/shared test runs.

## What Is Wrong / Unproven

1. **FACT:** The addendum says a “bounded server worker checks due jobs” but does not specify how it is started and kept running on GoDaddy Node Hosting, how often it wakes, or how failure/restart is monitored. **INFERENCE:** A durable queue without a reliable runner can miss the 24-hour reminder entirely. Define the hosting-supported trigger, restart behavior, and observable lateness threshold before claiming C7.
2. **FACT:** The plan cancels pending old reminders on status/schedule change but does not require the worker to re-read the locked booking status, schedule version and due time immediately before gateway handoff. **INFERENCE:** A job already claimed when staff cancels or reschedules can send a stale reminder. Define a send-time eligibility guard and the allowed race boundary; test cancellation/reschedule between claim and send. Do not hold a database transaction across an unbounded gateway call.
3. **FACT:** The event key includes `scheduleVersion`, but the addendum does not specify where that version is stored, when it increments, or whether job content is a frozen event snapshot. **INFERENCE:** Worker retries or a late confirmation job may describe the wrong time, treatment, recipient or status after an edit. Define durable monotonic versioning and immutable recipient/content fields (or revalidation that suppresses obsolete jobs). Test confirm → reschedule → reconfirm and duration edit with pending/sent messages.
4. **FACT:** The reminder rule is “24 hours before ... or promptly if confirmation is within that window,” without an appointment-start cutoff, maximum lateness, or rule for an unconfirmed request that stays pending. **INFERENCE:** A delayed worker or late staff confirmation could emit a “reminder” after the appointment starts. State that no reminder is sent for past starts, define the within-24-hour behavior, and surface skipped/late jobs in the CMS.
5. **FACT:** The frozen contract's Boundaries still says “No automatic client messaging,” while C7 and the addendum require automatic visitor confirmation/reminder emails. **INFERENCE:** Two authoritative instructions conflict. Amend the boundary to explicitly permit only the C7 transactional emails, while preserving no automatic WhatsApp messages, cancellations or other outreach.
6. **FACT:** The current `email(input.email)` call in `createBooking` is optional because the helper defaults `required = false` (`server/public-api.mjs`, `server/api-utils.mjs`). **INFERENCE:** A browser `required` field alone would not enforce C7 for direct API requests. Require and validate email server-side before the booking transaction, and test empty/malformed direct POSTs with no booking or outbox row created.
7. **FACT:** The plan proposes production verification by controlled recipient gateway acceptance **or** app logs, while C7 says people receive messages. **INFERENCE:** Gateway acceptance or logs alone cannot prove inbox receipt, sender reputation, reply routing, or both recipient variants. Require a controlled end-to-end inbox check for Casa Gmail and a visitor test inbox before reporting “receives”; record gateway acceptance and observed receipt separately. Keep this controlled send distinct from the read-only production smoke and require the appropriate owner authorization before using real addresses.
8. **HYPOTHESIS:** Email could fail after a booking is saved. C7 says the CMS shows failures, but the addendum does not specify an actionable staff path for a missed request notification or visitor confirmation. Define who notices failed/unknown jobs, how staff can inspect the booking, and how any manual resend is made safe and audited. The visitor success screen should say the appointment is pending staff confirmation, without promising that an email has already arrived.
9. **HYPOTHESIS:** A successful treatment duration edit can change future booked end times. The email addendum names rescheduling but does not specify whether previously queued confirmation/reminder content is invalidated or corrected when duration changes. Include this schedule-changing path in the notification version/state model and tests.

## Directive

1. Reconcile the C7 automatic-email exception in the contract boundary and explicitly define gateway-only scope while the branded mailbox remains ineligible.
2. Specify a hosting-supported persistent runner or scheduler, restart/health checks, due-job polling interval, and a late-job alert/recovery path.
3. Define transactional schedule-version increments and job snapshot/revalidation for booking creation, confirmation, cancellation/rejection, reschedule, and treatment-duration edits. At send time, suppress jobs whose booking state/version no longer matches; test the claim-to-send race and past-start cutoff.
4. Enforce visitor email in the server API and test invalid direct requests atomically. Make delivery/unknown states actionable in the CMS without falsely labeling accepted mail as delivered.
5. Add controlled end-to-end receipt evidence for the Casa Gmail recipient and a visitor inbox, including reply-to behavior, while keeping local tests on fake addresses/gateway and production smoke read-only.

## Skills / Thinking Required

- **FACT:** Apply the project experience acceptance contract and outcome-first `master-review-agent` standard. Use database transaction/state-machine reasoning for notifications and a controlled operational check for the hosting gateway.

## Evidence Required

- **FACT:** Isolated MySQL and fake-gateway tests must cover one request job on idempotent POST, confirmation transition once, both recipients, cancellation/rejection, reschedule/reconfirmation, duration edit, concurrent worker claims, transient and unknown gateway responses, process restart, claim-to-send race, time-zone/due calculation, past-start suppression, and no outbox row on invalid email. CMS evidence must show pending/accepted/failed/unknown states and a usable recovery route.
- **INFERENCE:** A complete C7 claim additionally needs observed receipt at both controlled inbox roles. Gateway message IDs and HTTP success are only acceptance evidence.

## Stop Conditions

- Do not implement automatic visitor emails under the unchanged “No automatic client messaging” boundary.
- Do not send or schedule reminders until the runner, send-time state/version guard, and past-start suppression are defined and verified.
- Do not claim “delivered” from gateway acceptance or app logs; do not claim C7 complete without controlled inbox receipt and the required independent implementation and project acceptance gates.
- Do not provision a paid or branded mailbox under the recorded ineligible GoDaddy entitlement.
