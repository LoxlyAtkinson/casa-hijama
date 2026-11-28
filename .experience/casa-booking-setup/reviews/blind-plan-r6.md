# Blind booking email addendum review — round 6

## PM Filter

- **FACT:** This narrow review checks the post-round-five request-email change in `implementation-plan.md` against `blind-plan-r5.md`. No source implementation, gateway or inbox behavior was inspected.

## Outcome Anchor

- **FACT:** Every saved online request must generate one intended historical Casa request notice even if staff changes the appointment before the first worker poll. Confirmation and reminder notices must reflect only the current eligible schedule state.

## Verdict

**PASS for plan readiness.** The round-five blocker is resolved in the plan. Implementation and delivery acceptance remain unverified.

## What You Got Right

- **FACT:** The request event now has an immutable booking-level key, `bookingId + request + Casa`, separate from version-bound confirmation/reminder keys.
- **FACT:** The plan says that the historical request notice remains eligible after rapid confirmation, cancellation or reschedule, and its copy records original receipt rather than falsely claiming the booking is still pending.
- **FACT:** Send-time version/status suppression is expressly limited to confirmation and reminder jobs. The test list now includes immediate confirm, cancel and reschedule before the first poll and still expects one accurate Casa request notice.

## What Is Wrong / Unproven

- **FACT:** The addendum tells staff to inspect current CMS status and says each CMS job links to its booking. It does not explicitly require the request email itself to carry a direct CMS booking link. **INFERENCE:** A booking reference plus clear instruction may still be actionable, but adding the direct authenticated link during implementation would reduce lookup friction. This is a non-blocking detail for plan readiness.
- **FACT:** No code, fake-gateway run, browser check or inbox receipt was reviewed. The plan's stated rules do not prove C7 in operation.

## Directive

- Resume implementation under the revised plan. Include the booking reference and, where safe, a direct authenticated CMS booking link in the historical request notice. Verify the three rapid-transition cases and all round-four delivery, timing, race and inbox gates before claiming C7 complete.

## Skills / Thinking Required

- **FACT:** Apply the project experience acceptance contract and the outcome-first `master-review-agent` standard to implementation evidence.

## Evidence Required

- **FACT:** Isolated MySQL/fake-gateway results must show exactly one Casa request notice after booking → immediate confirm, cancel and reschedule, no stale confirmation/reminder, and the correct current CMS state. Controlled Casa and visitor inbox receipt and reply-to behavior are still required for the final C7 claim.

## Stop Conditions

- Do not use a blanket version guard on the immutable request event. Do not claim implementation or inbox delivery complete from this plan verdict. Retain the round-four operational and acceptance stop conditions.
