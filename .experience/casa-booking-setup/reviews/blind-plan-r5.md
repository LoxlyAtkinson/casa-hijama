# Blind booking email addendum review — round 5

## PM Filter

- **FACT:** This is a plan-readiness review of the revised C7 boundary and email addendum against round-four findings. Evidence: revised `contract-and-section-map.md`, revised email addendum in `implementation-plan.md`, and `blind-plan-r4.md`. No code, gateway or inbox behavior was verified in this round.

## Outcome Anchor

- **FACT:** Every saved online request yields one intended Casa request notice. A real confirmation yields one confirmation per recipient and one reminder per recipient for the current future appointment. Staff can see and recover notification failures without claiming accepted mail was delivered.

## Verdict

**PARTIAL.** The round-four gaps are substantially addressed, but the new version rule can suppress a required request email if staff confirms, cancels or reschedules before the poller sends it. Resolve event-specific eligibility before implementation.

## What You Got Right

- **FACT:** The contract now authorizes only C7 transactional booking emails and excludes automatic WhatsApp and other outreach, resolving the boundary conflict.
- **FACT:** The revised addendum requires server-side email validation before the booking transaction, with direct-POST no-row tests; a truthful pending confirmation message; and no false delivery promise.
- **FACT:** It defines a startup and 60-second outbox poller, restart scan, authenticated run/lag health, late-job flag, bounded gateway timeout, serialized send/change lock, send-time booking check, unknown-state handling, audited staff recovery, and distinct accepted versus received evidence.
- **FACT:** It adds monotonic notification versioning, immutable job snapshots, past-start reminder suppression, treatment-duration changes, claim-to-send races, concurrency and restart tests, and controlled Casa/visitor inbox receipt evidence.

## What Is Wrong / Unproven

1. **FACT:** The addendum creates a staff request job in the booking transaction, increments `notification_version` on confirmation/cancellation/reschedule, and instructs the worker to check that version and suppress stale jobs immediately before send. **INFERENCE:** If staff acts within the poller's first 60 seconds, the request job's version will no longer match and can be skipped. That contradicts C7's one business request email for every saved online request. The plan needs an explicit event-specific rule: a request-received notice remains eligible once per booking, independent of later schedule versions, with wording that remains true if delayed; confirmation/reminder jobs are tied to the relevant version and current state.
2. **HYPOTHESIS:** A delayed request notice arriving after cancellation may confuse staff if it reads as a current pending request. Snapshot copy should say a request was submitted at a recorded time and point to the current CMS status, or the plan must define another way to fulfill C7 without misleading staff. Test confirm/cancel/reschedule before initial request job dispatch.

## Directive

1. Separate immutable request-event eligibility from version-bound confirmation/reminder eligibility. Keep the request event unique and sendable once after booking commit even if status/version changes; make the copy historically accurate and link to the current booking.
2. Add isolated MySQL/fake-gateway tests for booking → immediate confirmation, booking → immediate cancellation, and booking → immediate reschedule before the request worker runs. Assert exactly one intended Casa request notice in each case, no stale confirmation/reminder, and correct current CMS status.
3. Retain the revised round-four safeguards and require actual implementation, browser, worker/restart, inbox and checker evidence before a C7 completion claim.

## Skills / Thinking Required

- **FACT:** Use the project experience acceptance contract and outcome-first `master-review-agent` standard. Model request, confirmation and reminder as distinct events with explicit eligibility rules.

## Evidence Required

- **FACT:** Show persisted outbox rows and fake-gateway sends for the immediate status-change cases above, alongside the existing concurrency, unknown-response, version, race, time-zone and past-start tests. Demonstrate the CMS distinguishes pending, accepted, failed, unknown and skipped jobs. Controlled inbox receipt at Casa and visitor roles remains necessary for the final C7 claim.

## Stop Conditions

- Do not implement one blanket version-match rule for all event types if it can drop the required business request notice.
- Do not mark C7 plan-ready until the request event's post-transition eligibility and copy are specified. Do not claim C7 implemented or delivered from this plan review.
