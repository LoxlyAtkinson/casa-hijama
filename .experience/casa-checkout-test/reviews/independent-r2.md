# C8 test checkout independent review — r2

Reviewer: `/root/checkout_blind_review`, independent read-only review of the repair. Date: 2026-11-29. Frozen criteria: `../contract-and-section-map.md`. Prior raw report: `independent-r1.md`. This verdict is limited to the local synthetic Yoco test-mode increment. The reviewer did not edit the implementation or rely on a real provider account.

## PM Filter

The customer must receive an accurate, recoverable payment status. A synthetic API assertion alone cannot establish the customer experience or merchant readiness.

## Outcome Anchor

After a failed or returned test checkout, the customer sees what happened, what remains unverified and how to continue safely. A verified signed success is the only route to PAID.

## Verdict

**PARTIAL.** The r1 signed-failure behavior defect is repaired and rendered. The full affected journey and evidence record remain incomplete; production C8 remains open.

## What You Got Right

- **FACT:** `server/payment-checkout.mjs` now records `last_error_code='PAYMENT_FAILED'` only for a signed failure on an awaiting order with a READY attempt. `paymentStatus` returns failure guidance and `canResume` only while the existing checkout is open. `src/order-payment.js` renders a distinct failure heading and same-checkout retry action.
- **FACT:** `server/tests/test-checkout.integration.mjs` asserts the new failure marker and captures browser states for ready, synthetic hosted redirect, returned pending, failed retry, keyboard-opened contact, paid verified and expiry review at 390/1280 CSS widths. The captured failure and paid pages are visually clear and not horizontally clipped.
- **FACT:** I recomputed the source digest over the nine files listed in the test and the aggregate dist digest over `index.html` plus sorted `index-*` JS/CSS. Both match `evidence/browser-log.json`: source `fcdedb5283ca49bbb0b32fa33b0f6259929890f591cbbabf7ebe4fede75ccf13`, bundle `c5127f198d5893125223c01fa35df3278bf65032c718cf2715f4820800cd9011`. A direct hash of `dist/index.html` is a different calculation and does not contradict this bundle match.
- **FACT:** The synthetic provider page is explicitly labelled fake in its screenshot, so it does not imply a real Yoco experience.

## What Is Wrong / Unproven

1. **P1 — source test and capture inventory are out of sync.** Current `server/tests/test-checkout.integration.mjs` contains a 390/1280 `expired-recovery` browser capture after authenticated expiry reconciliation. Neither `expired-recovery-390.png` nor `expired-recovery-1280.png` nor those states in `browser-log.json` exists. The latest test source therefore cannot be the exact run that produced this evidence. The contract explicitly requires expiry and recovery at both widths; the existing `expiry-review` capture shows only a pending hold, not the expired state.
2. **P1 — browser evidence record remains below the mandatory acceptance format.** `evidence/browser-log.json` now records source and aggregate bundle hashes, but each state still has only width, label, overflow and errors. It lacks route, measured viewport height, timestamp, action, expected/actual outcome and screenshot binding. The tests have useful assertions, yet the portable evidence cannot independently tie each screenshot to an observed action and result. Recapture with the final harness and record those fields before C5/C6 acceptance.
3. **P2 — required negative and recovery states are not fully demonstrated in the browser.** The test rejects a guessed access token through HTTP but has no invalid/private-link page capture. Keyboard Enter opens the enquiry dialog, but the 390 screenshot cuts off its bottom action at the viewport edge; the test closes it without demonstrating form scrolling or submission/WhatsApp handoff. The failure route's visible contact action is a good improvement, but end-to-end contact recovery is still indirect. No dark-mode capture is present; reduced motion is set in browser contexts but no motion assertion is recorded.
4. **P2 — provider/merchant and production evidence remains open.** The fake server accepts the adapter's constructed request and webhook payload. There is still no real Yoco sandbox response, actual webhook delivery, merchant agreement, stock reconciliation, refund/settlement handling or deployed rollback. `progress.md` correctly identifies these as parent C8 gates.

## Directive

Freeze the test and build, rerun the disposable MySQL/fake-gateway test, capture `expired-recovery` at both widths, and write a browser log that binds every final screenshot to route, measured viewport, time, action, expected and actual result plus source/bundle hashes. Capture invalid/private-link and demonstrate the mobile contact dialog can scroll to its action; include a dark/reduced-motion check or record a genuine contract-level N/A. Preserve r1/r2, then request independent r3 review. Keep test-only Pay off in production.

## Skills / Thinking Required

`master-review-agent` evidence-over-proxy review and the project experience acceptance method. A single page image is not a full journey.

## Evidence Required

Current test run exit/result; exact source/bundle digests; both-width ready, redirect, return, failure/retry, paid, expiry review and expired recovery; invalid link; mobile contact completion or observed safe fallback; keyboard/reduced-motion/dark behavior; independent r3 visual and source review.

## Stop Conditions

Do not upgrade this to PASS with missing final states, stale source/harness evidence, or only API-level proof. Do not infer live provider readiness from fake gateway behavior.
