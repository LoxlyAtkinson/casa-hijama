# Independent inbox receipt review — r3

Reviewer: `/root/inbox_receipt_blind`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: `.experience/casa-cms-inbox-receipt/contract-and-section-map.md` C1–C4. Read-only adversarial review of repaired source, tests, nine-observation browser log and rendered captures. The reviewer did not build or edit the feature. Agents share one workspace; the browser used a fake loopback gateway and disposable database.

## PM Filter

This is an operational proof workflow. The Super Admin needs to distinguish an email reaching the gateway from a code actually read in an approved inbox, with a bounded test-send path.

## Outcome Anchor

The Super Admin sends a test to an allowlisted inbox, matches its nonsecret ID to the CMS form, enters the received code, and sees an audited receipt; another active test and a seventh hourly send are refused. Staff cannot use proof controls.

## Verdict

**PASS for the scoped local C1–C4 journey.** The r2 durable-quota and rate-limit-copy findings are closed in the current source and nine-state isolated browser evidence. **Parent C6 remains PARTIAL:** no real Casa/customer inbox receipt, booking confirmation/reminder receipt, or production release was inspected.

## What You Got Right

- **FACT — r2 durable-cap finding CLOSED:** `sendControlledTestEmail` takes one MySQL named lock around the idempotency, active-recipient and `notification_test_sends` hourly count checks, then inserts the row before releasing the lock. The count is stored in MySQL and does not depend on `X-Forwarded-For` or process memory. The seventh request returns `EMAIL_TEST_LIMIT` before gateway handoff. `server/tests/notifications.mjs` exercises the cap, and `scripts/verify-cms-inbox-receipt.mjs` asserts six stored rows and exactly six fake-gateway mails after the seventh UI request. This proves the tested single-instance path; a restart/concurrent-worker stress run was not part of this browser capture, though source locking supports the intended cross-worker behavior.
- **FACT — r2 wording finding CLOSED:** The 429 now follows six persisted send attempts; `owner-send-throttled-1280.png` visibly says the test email limit was reached and gives a one-hour retry. The revised copy matches the observed count.
- **FACT:** The earlier same-address ambiguity is resolved with a nonsecret test ID in email subject/body and code-form label. An active second send returns an ID-specific message and no second mail. The code is hashed, expires, has five wrong attempts, and is absent from status responses; verification records an audit event. The Staff API route denies writes and the Staff UI omits proof controls.
- **FACT:** I independently computed source SHA-256 `7af52bba…` for the browser harness's five implementation files and build SHA-256 `3cc56247…` for `dist/index.html`; both match the nine browser-log entries. I inspected the refreshed pending, active-test, throttled and mobile verified captures. The changed panels are legible, aligned and contain next actions at 1280×800 and 390×844.

## What Is Wrong / Unproven

- **Parent C6 (FACT):** All messages were sent to a fake local gateway. Neither the Casa staff inbox nor a controlled customer inbox was read, and appointment confirmation/reminder delivery was not exercised in production. Gateway acceptance and code verification in a fake inbox do not meet that gate.
- **Operational limit (INFERENCE):** The MySQL lock and persisted count make the quota durable in source. This review did not restart the app mid-hour or load-test simultaneous app workers; those would increase confidence before a production volume claim, but no contradictory behavior appears in current evidence.

## Directive

Retain r1, r2 and r3. Treat the local inbox-proof feature as ready for the next controlled deployment stage, while keeping live booking gated. Obtain authorized staff and customer inbox receipt evidence tied to current appointment references and notification rows before claiming full C6.

## Skills / Thinking Required

Use the experience acceptance method for final revision evidence and defense-in-depth for production mail gateway and inbox verification. Keep gateway, inbox and appointment-message proofs separate.

## Evidence Required

Controlled actual inbox timestamps for Casa and a customer test address, matching server test-send IDs or booking references; confirmation/reminder content and outbox status; current production revision and a fresh full-goal independent review.

## Stop Conditions

Do not mark parent C6 or the CMS goal complete from the isolated PASS. Do not call gateway acceptance an inbox receipt.
