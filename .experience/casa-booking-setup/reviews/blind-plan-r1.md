# Blind booking setup plan review — round 1

## PM Filter

- **FACT:** This review concerns the team's ability to set a trustworthy calendar, protect existing appointments, and give visitors accurate availability. Product outcome and data safety are in scope.
- **FACT:** Evidence inspected: the frozen `contract-and-section-map.md`, `implementation-plan.md`, and minimal read-only portions of `src/admin.js`, `src/booking.js`, `server/admin-api.mjs`, `server/booking-admin.mjs`, and `server/public-api.mjs`. No prior reviews or builder rationale were read. No runtime or browser result was observed.

## Outcome Anchor

- **FACT:** The required result is: staff can choose weekly hours/off days and one-off closures, explicitly enable live requests, and visitors and staff cannot book or reschedule into closed time; existing appointments remain visible and unchanged until staff acts.

## Verdict

**PARTIAL.** The plan gives a useful implementation and verification sequence, but it is not yet safe to execute unchanged. The first two findings can discard configured hours or alter existing booking details without the complete staff action promised by the outcome. The remaining findings leave activation and conflict recovery under-specified.

## What You Got Right

- **FACT:** The plan keeps booking off until hours are deliberately saved, refuses to infer hours from Goldie, separates treatment length from the studio gap, and preserves the manual enquiry path.
- **FACT:** It calls for one CMS entry point, server-side closure enforcement, atomic conflict rejection, isolated MySQL tests, browser evidence at both required widths, an independent implementation review, and read-only production smoke.
- **FACT:** It identifies a real settings isolation risk: the current ordinary Site settings submission includes `opening_hours` and `booking_enabled`, so saving unrelated content can overwrite scheduling values (`src/admin.js`, settings submit branch).

## What Is Wrong / Unproven

1. **FACT:** `validHours` accepts up to three windows per weekday (`server/admin-api.mjs`), but the current Booking setup renders only `hours[index]?.[0]` and serializes one window for every checked day (`src/admin.js`). **INFERENCE:** Saving an existing split-day schedule from this screen would silently delete its second or third windows. The plan does not state whether the UI must support all persisted windows, preserve unseen windows, or reject editing until staff resolves them. This is a release blocker.
2. **FACT:** A treatment update can rewrite future bookings' `end_minute` and slot holds, returning only `adjustedFutureBookings` and a boolean for client updates (`server/booking-admin.mjs`). **INFERENCE:** The plan's treatment edit step can change the promised end of existing appointments while the staff UI provides only a count and no affected references. The frozen contract prohibits silently moving appointments and requires actionable handling of affected bookings. Define whether a duration edit is blocked pending staff action or accepted with a complete affected-booking review and explicit confirmation; prove the resulting appointment details are communicated as an action for staff, with no automatic client message.
3. **FACT:** The settings API's live-booking guard checks for at least one hours window, while public options can have zero active treatments or therapists (`server/admin-api.mjs`, `server/public-api.mjs`). **INFERENCE:** The final switch may report live booking open while no requestable slot exists. The plan says staff should review treatments and therapists but does not require activation validation or an honest degraded status. Specify and test the minimum viable live configuration, including an active treatment and therapist, or make the dashboard/public state explicitly explain why slots cannot be requested.
4. **FACT:** A schedule conflict response includes the affected count and at most five references (`server/admin-api.mjs`). **INFERENCE:** For six or more affected bookings, staff cannot identify all clients from that response alone. The plan says to identify affected references but gives no API/UI path for the full list or a route from feedback to the correct records. Define complete, actionable recovery for any count without exposing client data publicly.
5. **FACT:** The CMS setup form writes weekly hours, closures, and `booking_enabled` in one request; treatment and therapist edits use separate requests (`src/admin.js`). **INFERENCE:** A successful treatment edit followed by a failed schedule save leaves a partially changed setup. The plan calls the destination one setup journey but does not state how the UI explains independently persisted steps or warns before staff leaves with unsaved schedule changes. Specify visible saved/draft state per section and test failure recovery without claiming the whole setup was saved.
6. **FACT:** The frozen contract asks for adding a specific future closure, while the existing API and plan limit closures to the next 60 days. **INFERENCE:** A known closure beyond the public booking horizon cannot be entered yet and may be forgotten. The plan proposes explaining the limit, but the acceptance result should explicitly confirm staff see that boundary before relying on the closure list. If the owner needs advance planning beyond 60 days, the current scope does not meet that outcome.
7. **HYPOTHESIS:** A staff member may turn live booking on while existing future bookings sit on a day subsequently marked closed, or while a saved closure sits beyond the currently visible public month. The plan's tests name conflicts but do not specify a combined request that both adds a closure and flips the switch, a conflict with more than five bookings, or persistence after reload. These are high-value acceptance cases for the single-request save and recovery flow.

## Directive

1. Before implementing the setup form, choose and document a lossless representation for all existing daily windows. Verify a round trip of a two-window weekday through load, edit, save, reload, and public availability.
2. Define treatment-duration and gap edit semantics for future bookings. Require an affected-booking list or conflict response with a path to every record, preserve start and booked details until the chosen action is completed, and test successful and rejected edits.
3. Add explicit activation preconditions or an honest status for missing active treatments/therapists; test zero-active-item states.
4. Make conflict recovery complete at arbitrary affected counts, with references and direct navigation or an equivalent full booking list. Preserve unsaved inputs on 409 and after reload.
5. Document which controls save separately, provide per-section saved/draft feedback, and test a partial failure. Make the 60-day closure boundary visible in the CMS and include it in owner-facing acceptance evidence.
6. Keep the plan's isolated database, browser, independent review, checker, and read-only production smoke gates. Add tests for combined closure-and-activation requests, more than five affected bookings, and rollback of every submitted setting after 409.

## Skills / Thinking Required

- **FACT:** Apply the project experience acceptance contract during implementation. Use the booking API's transaction and schedule-lock semantics as the source of truth for conflict behavior, then verify the user-visible CMS and public path in a browser.

## Evidence Required

- **FACT:** Required proof is a database-backed round trip of split hours; unchanged stored settings and bookings after each rejected edit; complete conflict recovery for more than five affected appointments; activation with and without active offerings; closed/off-day crafted request and staff reschedule rejection; closure removal and reopened availability; and browser evidence for dashboard/setup/public flows at 1440px and 390px, keyboard, light/dark, reduced motion, and error recovery.
- **INFERENCE:** Passing HTTP responses or isolated screenshots alone cannot prove the complete staff and visitor outcomes. Record actual persisted values, visible status, and appointment references before and after actions.

## Stop Conditions

- Stop implementation before any setup save can truncate an existing multi-window schedule.
- Do not enable or publish a live-booking state that claims requestable slots when no active treatment or therapist can serve one.
- Do not claim schedule safety if a closure, weekday, treatment, or gap edit alters existing appointment details without the defined staff review and complete affected-record path.
- Do not claim acceptance complete while any frozen browser/checker gate is failing or unverified. Keep production smoke read-only and report a blocked visual check as blocked.
