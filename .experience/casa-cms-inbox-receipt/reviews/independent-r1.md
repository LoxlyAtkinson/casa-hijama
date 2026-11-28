# Independent inbox receipt review — r1

Reviewer: `/root/inbox_receipt_blind`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: `.experience/casa-cms-inbox-receipt/contract-and-section-map.md` C1–C4 and parent C6/C11. This is read-only adversarial review of the builder's source, test, browser log and rendered captures. The reviewer did not build the feature or alter application source. All agents share one workspace, and no real Casa/customer inbox was accessible for this review.

## PM Filter

The outcome is operational: Casa should know whether an approved inbox actually received a controlled test, without treating gateway acceptance as proof. This review does not evaluate the whole CMS or payment system.

## Outcome Anchor

The Super Admin sends one approved test email, reads its code from that inbox, enters it in Notifications, and sees a verifiable receipt time. Staff cannot send or verify controlled tests. Wrong or expired codes have an understandable recovery path.

## Verdict

**PARTIAL** for the local controlled-test increment. The one-code journey works in disposable MySQL and a fake gateway. Two achievable P2 issues and stale visual evidence remain. **PARTIAL** for parent C6: actual Casa and customer inbox receipts, confirmation/reminder end-to-end delivery, and production revision are unverified.

## What You Got Right

- **FACT:** `server/notifications.mjs` generates a 12-hex-character random code, stores only its SHA-256 hash, checks expiry and a five-wrong-attempt cap in a row lock, clears the hash after success and writes an audit event in the same transaction. `server/admin-api.mjs` restricts send and verify to Super Admin and rate-limits verification requests.
- **FACT:** `server/db.mjs` has an idempotent existing-database migration for the new columns; `server/business-restore.mjs` clears old code and receipt flags so recovered hosting cannot inherit an old delivery proof. Isolated migration, notification and recovery tests were reported passing; source checks support the intended assertions.
- **FACT:** The seven-observation browser log and screenshots show a controlled send form, pending code form, wrong-code feedback, verified state, expired-code recovery and Staff view at 1280×800 and 390×844. I inspected `owner-test-form-1280.png`, `owner-pending-1280.png`, `owner-expired-1280.png`, `owner-verified-390.png` and `staff-denied-390.png`. The UI distinguishes gateway acceptance from inbox receipt and does not show controlled-test controls to Staff. The browser harness checks direct Staff API denial, keyboard focus, no phone overflow, database hash/audit state and fake gateway recipients.

## What Is Wrong / Unproven

1. **P2 — ambiguous parallel tests for the same address (FACT).** `sendControlledTestEmail` allows multiple unexpired test rows per recipient. The email subject/body identifies only the address and secret code; pending forms in `src/admin.js` are each labeled only `Code from <address>`. When two tests go to one inbox, the operator cannot reliably match a code to its form; a reasonable attempt can consume that row's five tries. The browser test sends a second test only after the first is verified, so this state is untested. Add a nonsecret test ID in the email and form, or allow only one active test per address, then capture the multi-test state.
2. **P2 — unbounded controlled sends (FACT).** The test-send route in `server/admin-api.mjs` has no rate limit, while verify does. Every new request ID creates another row and gateway send to an allowlisted address. A Super Admin session can flood that inbox, and the UI shows only the latest 20 rows and up to five pending forms. Add a server-enforced send cap/active-test limit with a clear retry message and an isolated test.
3. **P2 — evidence stale after copy edit (FACT).** The browser log binds source SHA-256 `b4c706d8…` and build SHA-256 `074130d7…`; current `src/admin.js` SHA-256 differs after the instruction was corrected. Captures still show “The code is never shown in this CMS,” while current source says the screen cannot retrieve it. The old copy was visibly contradicted by the user-entered code in `owner-expired-1280.png`. Rebuild, rerun the affected Notifications states and recapture against the final source before visual acceptance.
4. **Parent C6 remains open (FACT).** The fake gateway proves app behavior only. No authorized real staff/customer inbox receipt, actual booking confirmation/reminder receipt or production release is in this evidence. The current feature must not be described as live email delivery proof.

## Directive

Keep this r1 report intact. Repair the two P2 behaviors, rerun the controlled journey with parallel tests and throttled sends, recapture the changed 1280/390 states, then request a fresh independent review. Keep real inbox and production C6 gates separate.

## Skills / Thinking Required

Use the experience acceptance contract for the repair loop. Apply database and security review to the send cap and duplicate-test handling. Use browser evidence for the final form labels and recovery copy.

## Evidence Required

An isolated browser/database run showing two same-address tests either clearly correlated or intentionally refused, a bounded send failure/retry, wrong/correct/expired codes, Staff 403, and screenshots/log hashes tied to the final revision. Real Casa and controlled customer inbox timestamps are required for parent C6, not for this local scoped test.

## Stop Conditions

Do not mark scoped C1–C4 PASS while the two P2 issues or stale captures remain. Do not mark parent C6 PASS from a fake gateway or a GoDaddy acceptance ID.
