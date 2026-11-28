# Blind booking setup plan review — round 2

## PM Filter

- **FACT:** This review tests whether the revised plan can deliver the frozen staff and visitor outcomes, including new C6. It reviews a plan, not implementation. Evidence: current `contract-and-section-map.md`, current `implementation-plan.md`, and this reviewer's round-one findings. The minimal source facts cited in round one remain the baseline; no runtime or browser evidence was inspected in this round.

## Outcome Anchor

- **FACT:** Staff must safely configure the calendar and deliberately open live booking. In the public dialog, every visitor must choose a treatment before a day or slot, then see that treatment's open session start/end times for the selected day and choose one exact slot. Closed days explain the absence of slots; changes clear stale selections.

## Verdict

**PARTIAL.** The revised plan resolves the round-one blockers as plan directives, but C6 is scoped only to live selection. The contract applies treatment-first order to the public booking dialog, including its booking-off enquiry fallback and group/manual path. Repair this ambiguity before implementation. No implementation gate is passed by this plan review.

## What You Got Right

- **FACT:** The plan now requires editing all saved daily windows and a split-day round trip, resolving round-one finding 1 at the plan level.
- **FACT:** It requires a complete affected-booking list or rejection before treatment duration/gap edits alter booked end times, resolving finding 2 at the plan level.
- **FACT:** It adds server-side live activation prerequisites for active treatment and therapist, full conflict recovery beyond five bookings, per-section saved/draft feedback, a visible 60-day closure boundary, and targeted atomicity/reload tests. These resolve findings 3–7 as plan directives.
- **FACT:** For live slots, it now specifies treatment → day → open times → selected slot, disables day/slot interaction before treatment, and clears/refetches a stale slot after treatment, therapist, or day changes.

## What Is Wrong / Unproven

1. **FACT:** C6 says, without a live-only qualifier, that a visitor in the public booking dialog must choose a treatment before choosing a day or slot. The revised sequence says **“Live selection order”** and separately preserves the booking-off preferred-date/time enquiry. **INFERENCE:** The manual path can still allow day/time selection before treatment, violating the mandatory ordering the owner just added. The current booking UI also has a booking-off “Not sure — please advise” treatment option, so the plan must decide explicitly how that option satisfies or is replaced under C6.
2. **FACT:** The revised test list adds many data-safety cases, but the browser acceptance step does not explicitly require evidence of treatment-first gating and stale-slot clearing across live, booking-off, and group/manual flows. **INFERENCE:** A browser pass on one live single-person path could leave C6 unverified in other reachable modes.
3. **HYPOTHESIS:** The treatment-first rule may need a visible explanation when live booking is off and no treatment is available. The plan should define the truthful fallback and ensure the date/time control is not silently usable before a valid treatment choice. This is especially relevant to the plan's zero-active-treatment state.

## Directive

1. State that treatment-first gating applies to **every** public booking-dialog path: live single-person slots, booking-off enquiry, and group/manual enquiry. Define whether “Not sure — please advise” is a valid treatment choice for enquiry only, and what happens when no active treatments exist. Do not present it as an exact-slot treatment.
2. Add browser and state tests at 1440px/390px for attempting day/time interaction before treatment in each reachable mode; selecting treatment then day; seeing start/end times; choosing a visibly selected exact slot; changing treatment, therapist, and day; clearing stale slot; and a closed-day reason. Include keyboard operation and recovery after availability failure.
3. Keep every round-one repair directive and stop condition in the plan through implementation; verify them against actual persisted values and user-visible states before declaring completion.

## Skills / Thinking Required

- **FACT:** Apply the project experience acceptance contract and `master-review-agent` outcome-first evidence standard. Resolve the dialog state machine across live and enquiry modes before treating C6 as implemented.

## Evidence Required

- **FACT:** Evidence for the round-one blockers remains required: split-window persistence, safe treatment edits, activation prerequisites, complete conflict recovery, section save/draft truth, visible closure horizon, and atomic rollback.
- **FACT:** C6 additionally needs browser evidence of treatment-first gating and selected-slot start/end visibility in every reachable dialog mode, with stale selection cleared after every relevant change. API availability data alone is insufficient evidence of the interaction order.

## Stop Conditions

- Do not resume implementation from this plan until the manual/enquiry path's C6 ordering and “Not sure” behavior are specified.
- Do not mark C6 complete from a live single-person screenshot or an API test; prove the dialog's reachable modes and transitions.
- Do not claim any round-one blocker is fixed in code on the strength of its new plan text. The previously required implementation, database, browser, independent review, checker, and read-only production smoke gates still apply.
