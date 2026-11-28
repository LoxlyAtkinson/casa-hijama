# Blind booking setup plan review — round 3

## PM Filter

- **FACT:** Scope is the latest C6 plan amendment against the round-two directives only. Evidence inspected: current `implementation-plan.md` and this reviewer's `blind-plan-r2.md`. This is a plan review, not an implementation or browser review.

## Outcome Anchor

- **FACT:** A visitor must choose a named treatment before a day or time in every booking-dialog mode. Live booking then shows eligible exact treatment sessions; manual modes show clearly labeled preferred arrival windows. Changes must clear stale selections.

## Verdict

**PASS for plan readiness.** The C6 ambiguity identified in round two is resolved in the plan. Implementation and acceptance remain unverified.

## What You Got Right

- **FACT:** Sequence step 4 now explicitly applies mandatory named treatment → day → times → selected time to live, booking-off, and group/manual enquiry modes. It disables day/time controls until treatment selection.
- **FACT:** The plan routes “Not sure — please advise” to a separate general WhatsApp enquiry rather than treating it as a booking treatment. With no active treatment, it explains that treatment booking is unavailable, offers the separate contact route, and keeps day selection disabled.
- **FACT:** Live slots are specified as exact start/end times for the chosen treatment and day; manual times are described as preferred arrival windows without a held slot. Treatment, therapist, and day changes clear and refresh the time selection.
- **FACT:** Steps 4 and 6 require loading/no-times states, keyboard and 1440px/390px evidence, treatment-first gating, selected-day times, stale-slot clearing, and error recovery across live, booking-off, and group paths. The round-one plan directives remain present.

## What Is Wrong / Unproven

- **FACT:** No implementation, database result, browser interaction, or checker output was inspected for this round. The plan's specified behavior is not evidence that the UI and API deliver it.
- **INFERENCE:** The separate general enquiry route will need a clear public affordance so visitors without a named treatment can still contact the team without accidentally entering the booking sequence.

## Directive

- Resume implementation under this plan. Verify each C6 mode and transition in the actual browser, including disabled pre-treatment controls, a visibly selected exact live slot with start/end times, closed-day explanation, stale-slot clearing, keyboard behavior, and availability-error recovery. Keep the round-one data-safety and project acceptance gates.

## Skills / Thinking Required

- **FACT:** Apply the project experience acceptance contract and the outcome-first evidence standard from `master-review-agent` during implementation review.

## Evidence Required

- **FACT:** The plan calls for isolated MySQL checks, 1440px/390px browser state evidence, independent implementation review, project checker, and read-only production smoke. C6 proof must cover live single-person, booking-off, group/manual, and no-active-treatment routes.

## Stop Conditions

- Do not claim implementation or C6 acceptance complete on this plan verdict. Stop if any reachable booking-dialog mode permits day/time selection before a named treatment, retains a stale selected time, or presents an enquiry window as a held exact slot.
- Preserve the round-one stop conditions for split windows, existing-booking safety, honest live status, conflict recovery, and required acceptance gates.
