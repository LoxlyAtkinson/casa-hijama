# Independent booking and enquiry review — raw r2

Reviewer: `/root/booking_enquiry_blind_review`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: targeted rereview of P1 findings in `booking-enquiry-blind-r1.md`, with the same frozen booking and enquiry/check-in contracts. R1 remains intact.

## PM Filter

The outcome at issue is truthful recovery after an uncertain save. A visitor must be able to retry without generating another contact or health record and must know whether later edits were stored.

## Outcome Anchor

After a server commit and lost response, the visitor edits an enabled form and retries. The original reference is returned, only one row exists, Casa retains the original values, and the confirmation warns that later edits were not saved.

## Verdict

**P1 retry defects CLOSED for the specifically tested enquiry and check-in paths. Overall scoped verdict remains PARTIAL.** The fixes and revised isolated browser/database run directly exercise the timing missed by r1. Missing conditional-state captures, final committed-revision evidence, real inbox receipts, owner-set hours, and production checks remain open. This is not a full C5 or C1–C12 acceptance PASS.

## What You Got Right

- **FACT:** `src/whatsapp-enquiry.js` no longer clears `requestId` when an enabled form is edited. The revised script waits until the first server write persists, aborts its response, waits for the button to be enabled, edits name/category/question, and retries. It asserts the original reference, saved WhatsApp text, unchanged DB row and one-row count. The rerun log records `enquiry-replay` PASS at 1280×800.
- **FACT:** `src/body-journey.js` retains `checkInRequestId` through contact input and the Edit answers path after an uncertain save. `server/body-checkins.mjs` compares the replayed input to persisted contact and all four answers, returning only `repeated` and `changesNotSaved` flags with the reference. The revised script asserts the original CHC reference, unchanged original row, one-row count, warning and hidden edited-answer summary. The rerun log records `checkin-replay` PASS at 390×844.
- **FACT:** I inspected the new `checkin-replay-390.png`. It visibly says the original check-in is saved, later changes were not saved, and displays the reference without presenting the edited answer as a saved fact. This resolves the specific misleading confirmation in r1.

## What Is Wrong / Unproven

1. **P2 — The remaining conditional-state and viewport evidence from r1 is still open. FACT.** The booking log has not gained captures of treatment-first gating, off/closed days, failure/conflict feedback or mobile saved confirmation. The enquiry log has not gained a screenshot of the failed-network form before recovery, a mobile saved enquiry, a desktop check-in result or a phone staff record. The new retry captures are useful but do not replace these required states under `.experience/experience-acceptance.md`.
2. **P2 — Final-revision and production evidence remain open. FACT.** The new enquiry log names HEAD `d9edd300...` plus a changed-source SHA-256 `13045073...` and built index SHA-256 `2319bce7...`. Shared source and media work is still in progress. Rerun affected journeys after final source/build stabilization. The booking fixture still uses a fake mail gateway and test hours; no real recipient receipt or client operating schedule is proven.

## Directive

Keep the revised request-ID and changed-detail behavior. Complete the missing rendered conditional-state captures and desktop/phone coverage, then rerun the affected browser/database journeys against the final committed source and build. Obtain fresh independent judgment for the full affected contract after those captures. Keep production booking gated until the client has set hours and real staff/customer email delivery is verified.

## Skills / Thinking Required

Use the mandatory experience acceptance method for the remaining coverage and evidence gates. Preserve the master-review-agent boundary between fixture proof and user-visible/live outcomes.

## Evidence Required

Revision-bound route/state/viewport captures for loading, closed, conflict, error and saved states; one-row DB assertions for both repaired retries; final source/build hashes; real controlled recipient inbox receipts; and an independent judge-authored final record when every frozen criterion is actually met.

## Stop Conditions

Do not reopen the closed P1 merely to seek a different score on unchanged evidence. Do not mark scoped C5 or the full goal complete while the listed P2 gates remain unverified. Do not treat the fake gateway or local hours fixture as production readiness.

## Review limits

I did not implement the repair. I inspected source diff, revised harness assertions, nine observation records and the new check-in screenshot. Builder and reviewer share a filesystem, limiting procedural blinding. I did not run a separate MySQL/browser session or inspect real inboxes; r2 closure is supported by specific source control flow plus the builder's isolated runtime regression, not by production proof.
