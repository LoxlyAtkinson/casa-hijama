# Independent inbox receipt review — r2

Reviewer: `/root/inbox_receipt_blind`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: `.experience/casa-cms-inbox-receipt/contract-and-section-map.md` C1–C4 and parent C6/C11. Read-only review of repaired source, nine-observation browser log, source/build hashes and rendered captures. The reviewer did not build or edit the feature. Agents share the same workspace; this was a fake local gateway, not a real inbox check.

## PM Filter

Casa needs a reliable way to prove a controlled email reached an approved inbox, with a clear distinction between gateway acceptance and receipt. This review assesses that local workflow and does not make a live-delivery claim.

## Outcome Anchor

The Super Admin sends a controlled test, matches the received message to its CMS test ID, enters the code, and sees an audited receipt. Repeated sends have a clear limit. Staff cannot operate proof controls.

## Verdict

**PARTIAL** for the secure local increment. The tested C1–C4 single-test paths and the two r1 repair paths now pass, with matching current source/build hashes. The send throttle is best-effort rather than a durable six-per-hour limit, so its production guarantee needs clarification or hardening. **PARTIAL** for parent C6: real Casa/customer inbox receipt and booking confirmation/reminder delivery remain unverified.

## What You Got Right

- **FACT — r1 ambiguous-test finding CLOSED:** `server/notifications.mjs` includes test `#id` in the subject/body and uses a per-recipient MySQL named lock plus an active unexpired-test query before creating a new row. `src/admin.js` labels the matching code form with test `#id`. The browser test verifies subject/form ID match and a second active send returns explicit feedback without another fake email. I inspected `owner-pending-1280.png` and `owner-active-test-1280.png`; both are readable and match the route/state log.
- **FACT — r1 unbounded-send finding CLOSED in the running process:** `server/admin-api.mjs` now calls `rateLimit` on test sends, returns a specific 429, and the browser test records a throttled state with no additional gateway message. `owner-send-throttled-1280.png` shows a visible retry message. The code remains allowlist-only and Super Admin-only.
- **FACT — r1 stale-copy/evidence finding CLOSED:** The nine browser observations bind source SHA-256 `753d9ad8…` and build SHA-256 `3cc56247…`; I independently computed the same hashes from the listed implementation files and `dist/index.html`. The recaptured pending and mobile verified screens use the corrected code explanation. The expired form disappears on reload with a new-test next step. I inspected those captures and the Staff phone capture; no clipping or horizontal overflow is apparent in the changed panel.
- **FACT:** The one-time code remains hashed, expires, is capped at five wrong attempts, is not returned by the status API, and verification writes a timestamp and audit record. Isolated unit/integration and browser tests cover the main transitions. Restored business data clears old receipt proof.

## What Is Wrong / Unproven

1. **P2 — throttle strength is narrower than “six per hour” (FACT with production impact inferred).** The shared `rateLimit` helper uses the caller-supplied leftmost `x-forwarded-for` value for the six-request key, a socket fallback of `limit * 12` (72 requests), and in-memory counters. A client able to vary that header can exceed six requests until the socket fallback is hit; process restart resets both counters. The repaired browser test proves only six requests in one process with one apparent IP. If the intended promise is a durable six-per-hour send limit, use a database-backed per-account/recipient quota or verify that production ingress strips/overwrites forwarded headers and state the actual bound. A best-effort throttle is still an improvement over r1's unbounded route.
2. **P3 — rate-limit copy counts rejected requests as “test emails” (FACT).** Active-test conflicts consume the request throttle. The test itself records only three fake emails before the 429, while the screen says “Test email limit reached.” “Too many test requests” would describe what happened more accurately. This is a small clarity repair, not evidence of extra sends.
3. **Parent C6 is unproven (FACT).** No actual approved Casa inbox, customer inbox, appointment confirmation/reminder receipt, or production revision was inspected. A fake gateway, database row or gateway ID is supporting evidence only.

## Directive

Keep r1 and r2 raw. Decide whether the send limit is meant as a hard operational cap or best-effort abuse control; implement and test the former or document the latter truthfully. Correct the minor 429 wording. Then obtain actual controlled inbox receipts and booking-message receipts before any full C6 or goal completion claim.

## Skills / Thinking Required

Use the experience acceptance repair loop and defense-in-depth reasoning for ingress trust, durable counters and email-cost exposure. Keep local and production evidence separate.

## Evidence Required

For a hard cap: concurrency/header/restart tests with six-per-hour enforcement from durable state. For parent C6: timestamped real staff/customer inbox receipts reconciled to current booking references and notification outbox rows, followed by final production revision smoke.

## Stop Conditions

Do not describe this as real booking email delivery or a proven durable six-per-hour limit. Do not mark parent C6 PASS until authorized real inbox and production evidence exists.
