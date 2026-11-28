# C8 test checkout independent review — r1

Reviewer: `/root/checkout_blind_review` (read-only, independent of the implementation). Date: 2026-11-29. Contract: `../contract-and-section-map.md`; progress: `../progress.md`. This is a scoped local test-mode review, not a live payment or parent C8 acceptance. Shared worktree and synthetic gateway are visible to the reviewer; merchant/provider runtime behavior is not independently verified.

## PM Filter

The important outcome is that a visitor who returns from checkout can tell whether payment is verified, pending, failed, or needs staff review, and can recover without paying twice.

## Outcome Anchor

The customer can open a private order link, start only an eligible test checkout, and see an accurate status after a signed provider event. Staff can identify an exception without silently fulfilling an order.

## Verdict

**PARTIAL.** The visual pending state and substantial synthetic server path are present. A required failure state is inaccurate, and the user-visible journey evidence is too narrow for C5/C6 acceptance. Parent CMS C8 remains open.

## What You Got Right

- **FACT:** `evidence/pending-390.png` and `pending-1280.png` show an intelligible, branded collection total, explicit test label, refresh action and an in-flow contact action. The mobile capture has no obvious horizontal clipping or floating control overlap.
- **FACT:** `server/tests/test-checkout.integration.mjs` covers priced collection eligibility, private token rejection, repeated checkout creation, signed webhook rejection/mismatch/duplicate, verified paid transition, expiry grace, held stock and a late-success exception against disposable MySQL and a fake loopback gateway.
- **FACT:** `server/payment-checkout.mjs` requires test keys, validates gateway ID/amount/currency/mode/merchant/redirect, and does not mark PAID from a browser return.

## What Is Wrong / Unproven

1. **P1 — signed failure is invisible to the customer (C5).** `server/payment-checkout.mjs` handles `payment.failed` by journaling `PAYMENT_FAILED_RETRYABLE` only (around line 247). It leaves `payment_attempts.state` and `last_error_code` unchanged. `paymentStatus` consequently returns the prior `READY` attempt and generic awaiting-payment copy, and `src/order-payment.js` renders “Payment awaiting verification.” The UI does not distinguish a signed failure from a genuine pending payment or tell the customer whether retry is safe. The integration test does not assert a signed failure status. This is a source-proven behavior defect, not only missing evidence.
2. **P1 — browser journey not demonstrated (C5, C6).** The browser portion of `server/tests/test-checkout.integration.mjs` opens only the pre-checkout `AWAITING_PAYMENT` page and captures it. The rest of the test uses API calls. There is no observed button click to hosted redirect, provider return, pending verification, verified paid, expiry, failed, invalid/private link, contact dialog, or recovery in a browser. Keyboard and dark/reduced-motion outcomes are not observed beyond a reduced-motion context flag. One screenshot per width cannot substantiate the contract’s status and recovery states.
3. **P1 — evidence cannot be bound to the tested revision (C6, acceptance evidence gate).** `evidence/browser-log.json` has only `width`, `state`, `overflow`, and `errors`; it omits route, timestamp, actual viewport height, action, expected/actual result, screenshot ID, and source/dist hash. The checkout files are currently untracked or modified in a shared worktree, while `dist/index.html` may change during parallel builds. The screenshots may be visually valid but cannot prove the exact current implementation.
4. **P2 — real Yoco compatibility unverified.** The fake gateway and hand-constructed webhook validate the adapter against its own assumptions. No actual Yoco sandbox checkout creation/webhook payload, late settlement, or refund is evidenced. This is properly listed as an open merchant gate in `progress.md`; do not promote this local result to production readiness.

## Directive

Record a client-visible failure signal for a signed `payment.failed` without falsely releasing stock or marking paid; explain retry/contact in the page. Then run the full affected browser journey at 390 and 1280 CSS px: private-link entry, start, fake hosted redirect, return while unverified, signed success, signed failure, expiry/review, invalid-link and contact recovery. Capture keyboard and reduced-motion checks. Recapture after source/build freeze with route, measured viewport, timestamp and source/build hashes; seek fresh independent r2 judgment. Do not enable live Pay or publish the test feature on production.

## Skills / Thinking Required

`master-review-agent` outcome-first, evidence-over-proxy protocol; project mandatory experience acceptance method. Keep server verification and customer-visible status in agreement.

## Evidence Required

Fresh screenshots and browser log for the final changed states; API assertions for signed failure and any new transition; current source/build hash; independent visual and behavior review of the recapture. Merchant credentials and real provider evidence remain separate production gates.

## Stop Conditions

Stop scoped acceptance if a signed failure still appears as generic pending, a redirect/return changes paid status without a signed success, evidence is stale or only API-level, or a late success can silently release/fulfil stock. Preserve this r1 raw verdict when repairing.
