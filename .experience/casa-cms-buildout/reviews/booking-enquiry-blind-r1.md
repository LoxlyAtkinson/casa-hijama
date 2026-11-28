# Independent booking and enquiry review — raw r1

Reviewer: `/root/booking_enquiry_blind_review`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: booking C2–C4 and enquiry/check-in C5 slices of `.experience/casa-cms-buildout/contract-and-section-map.md`; this is not a verdict on the complete C1–C12 CMS goal.

## PM Filter

The review concerns whether a visitor can trust the saved request and whether staff can act on it, rather than a style preference. A duplicate enquiry after uncertain delivery can make follow-up inconsistent.

## Outcome Anchor

The visitor chooses a treatment, sees an exact available time, sends a durable pending request, and staff can change it without silently misrepresenting the appointment. For enquiries and health check-ins, the visitor sees the saved reference and can recover from an interrupted submission without accidentally creating another record.

## Verdict

**PARTIAL for the booking slice; FAIL for enquiry recovery criterion C2; PARTIAL for the combined scoped journey.** The isolated builder runs demonstrate several real paths, and I inspected their rendered captures and source. A lost-response edit after the form becomes enabled remains an achievable defect. Both slices also lack required final-revision and full conditional-state evidence. Do not use this report as a full CMS PASS.

## What You Got Right

- **FACT:** The booking browser script uses a disposable local MySQL database and fake local email gateway. Its log and the inspected `visitor-times-1280.png`, `visitor-gap-390.png`, `visitor-confirmation-1280.png`, `staff-schedule-1280.png`, and `staff-rescheduled-1280.png` show a 45-minute treatment, a separate 60-minute gap, pending reference, and staff reschedule state. The script asserts slot rows, 409 overlap, off/closed days, keyboard activation, and cancel reopening. This supports the tested C2–C4 path, not real inbox delivery.
- **FACT:** The enquiry/check-in script and inspected `enquiry-replay-1280.png`, `checkin-consent-390.png`, `checkin-saved-390.png`, and `staff-checkins-1280.png` show an optional WhatsApp link after persistence, explicit health consent, a CHC reference, and private staff display. The `createBodyCheckin` response contains only id/reference/status; its answers are read from an authenticated admin endpoint.
- **FACT:** The booking reschedule source invalidates state-bound notices, frees/reassigns slots under the schedule lock, and returns the appointment to `REQUESTED`. The admin capture explicitly instructs staff to contact the client and does not claim an automatic reschedule message.

## What Is Wrong / Unproven

1. **P1 — Enquiry retry can duplicate a saved request after a lost response. FACT from source; independently derived scenario.** `src/whatsapp-enquiry.js:49` resets `requestId` on any input while the submit button is enabled. A network failure after the server commits enters the catch branch, which re-enables submit at line 83. If the visitor then fixes or changes a field, the ID is cleared; the next submit creates a fresh row and the first saved request remains unacknowledged. The builder test edits *while the first request is still pending* (`scripts/verify-cms-enquiries.mjs:121`), so submit remains disabled and the ID survives. That test proves one timing only, not the stated recovery outcome. This fails the scoped enquiry C2 and its C5 recovery requirement.
1a. **P1 — Body check-in has the same ambiguous-save duplicate path, with sensitive answers. FACT from source; independently derived scenario.** `src/body-journey.js:927–928` clears `checkInRequestId` on contact form input whenever the send button is enabled, then re-enables it after a failed response at line 969. The "Edit answers" path also clears the ID at line 973. A server commit followed by lost response and a visitor edit can produce a second CHC row. Unlike the enquiry result, the check-in result only returns a reference and does not warn that changed visible answers/contact were not saved on a same-ID replay. The builder script tests rejected consent and a successful first submission, but not interrupted persistence/retry. This fails scoped check-in C5 recovery and leaves the visitor unsure what Casa received.
2. **P2 — Conditional-state and viewport evidence is incomplete. FACT.** The booking log has no captured treatment-first gate, closed Sunday/one-off day, loading/error fallback, conflict response, or mobile saved confirmation. The enquiry log has no captured failed-network form state, mobile saved enquiry, desktop check-in saved state, or phone staff record. Code assertions cover some of these, but the mandatory acceptance method requires inspected final changed states, including failure and narrow/desktop journeys. The `visitor-times-1280.png` capture is intentionally scrolled into the dialog and cannot alone show the treatment/date step or full composition. This leaves scoped booking C5 and enquiry C5 PARTIAL.
3. **P2 — Final revision remains unproven. FACT.** Browser logs state source revision `d9edd300...` with uncommitted source/build hashes. Shared media/content files are still changing, and the final combined build has not been recaptured against a committed revision. Evidence must be invalidated where those edits affect routes or UI; no production release is proven by local fixture runs.
4. **P2 — Notification delivery and current client schedule remain open goal dependencies. FACT.** The booking harness uses a fake local gateway, and the fixture's Monday–Saturday 09:00–17:00 hours were chosen for testing only. These support neither real staff/customer inbox receipt (goal C6) nor owner-set production hours (goal C2). The production booking switch should remain closed until the client configures hours and controlled delivery is verified.

## Directive

Repair request ID handling so an uncertain enquiry or check-in keeps its original ID through edits and retry until the visitor explicitly chooses a fresh request, or provide an equally clear recovery flow that checks the original before a new save. Add isolated browser tests where the server persists each request, the response is lost, the form re-enables, the visitor edits, then retries; assert one row, the original saved details, and a visible changed-detail warning. Rebuild and rerun the complete affected paths. Capture the missing conditional states for both journeys at 390 and 1280 CSS px, then request a fresh independent review. Keep the live booking gate off until owner schedule and actual recipient receipts are confirmed.

## Skills / Thinking Required

Apply `.experience/experience-acceptance.md` and the `master-review-agent` evidence-over-proxy protocol. Treat the lost response as an ambiguous distributed write, not a simple failed save. Preserve the originally submitted payload with its request ID until the server confirms whether it was stored.

## Evidence Required

The next review needs a revision-bound browser log and inspected screenshots for the repaired post-error edit/retry, one-row database assertion, exact WhatsApp payload, and the treatment/day/closed/conflict/confirmation states across both viewports. Record real inbox receipts separately from gateway acceptance. Supply the final source and build hashes, a fresh raw reviewer report, and a judge-authored machine record before any full acceptance claim.

## Stop Conditions

Do not mark scoped enquiry C2/C5 or check-in C5 PASS while a post-error edit can create a second row or conceal which sensitive answers were stored. Do not mark goal C6 or C12 PASS from fixture mail or stale screenshots. Do not publish a claim that production booking is live from this isolated test.

## Review limits

I did not build these journeys. I read source, harnesses, contracts, and logs and visually inspected eight captures. Builder and reviewer shared the same filesystem, so procedural blinding was limited. I did not run a second MySQL/browser session or inspect a real inbox; the identified retry defect is established by source control flow and must be verified with a new runtime regression test after repair.
