# Independent implementation review — r1

## PM Filter

Applicable: this review concerns whether staff can safely open booking and visitors can request correct sessions and receive the intended notices.

## Outcome Anchor

The Super Admin and staff can configure genuine hours and closures, deliberately open live requests, and see conflicts; a visitor can select an eligible treatment session, while a closed date cannot be booked and transactional email follows the booking state.

## Verdict

**PARTIAL — do not claim completion or deploy.** Source and isolated tests support much of C1–C4 and C6–C7. The dashboard can misstate whether live booking is actually open; the closed-day explanation is not discoverable to a keyboard or touch visitor; required C5 evidence remains incomplete. Actual GoDaddy inbox receipt is unobserved.

Source revision observed: `2840eec3c78de2ab857e238622b7d7bcb5aeac3e`. This is a separate review by an agent that did not build the feature. I did not read builder commentary or prior reviews. Shared filesystem and local runtime were visible; builder identity was not blinded. Captures use a mocked API on the local Vite server, so they establish rendering/client interaction, not server persistence. The isolated MySQL scripts created their own databases in the `casa-cms-test` container and did not write production records.

## Criterion verdicts

| Criterion | Verdict | Evidence and limit |
| --- | --- | --- |
| C1 | **FAIL** | FACT: 1440/390 dashboard and setup captures show direct setup entry, treatments/team, seven switches, closures, live switch, and separate 60-minute gap. FACT: `renderDashboard` in `src/admin.js` bases its “Live booking is open” claim on `settings.booking_enabled`; `bookingOptions` in `server/public-api.mjs` also requires a healthy notification worker. INFERENCE: when the worker is unhealthy, dashboard tells staff visitors can request slots although public live slots are off. |
| C2 | **PARTIAL** | FACT: isolated `server/tests/schedule.mjs` passed, including closure and weekday request rejection, reschedule rejection, reopen and rollback. FACT: mocked UI add/save/remove and disabled/reopened public date behaved as expected. LIMIT: my browser run did not use a real API/database end to end. |
| C3 | **PARTIAL** | FACT: `protectFutureBookings` locks future REQUESTED/CONFIRMED records and returns `SCHEDULE_CONFLICT` with affected references; the isolated schedule suite passed conflict/rollback cases. LIMIT: I did not personally render the conflict recovery state or verify actual client contact. |
| C4 | **PARTIAL** | FACT: database default is booking off with seven empty weekly days; setup says no hours assumed and has a separate live switch. Mock dashboard/setup rendered this sequence. LIMIT: actual fresh-owner CMS journey and production fallback were not observed. |
| C5 | **FAIL** | FACT: inspected 1440/390 dashboard/setup and public mobile captures; keyboard Enter opened setup; reduced-motion context was used. FACT: isolated schedule and notification suites passed. LIMIT: no inspected dark-mode capture, error-recovery capture, real browser-to-local-MySQL journey, or read-only production smoke in this review. The mocked direct API response would not prove server rejection. Checker acceptance cannot pass with those missing gates. |
| C6 | **FAIL** | FACT: `scripts/verify-booking-selection.mjs` passed treatment-first, selected-day start/end and stale-slot clearing in live/manual/group/no-service modes. FACT: mocked closed day was disabled and had an `aria-label` reason, then became enabled when removed. FACT: the reason is only on the disabled button's label/title in `src/booking.js`; the visible calendar has no closed-day legend or nearby explanation. INFERENCE: keyboard users cannot focus the disabled date to discover its reason, and touch users have no hover title. The requirement that closed days explain why no slots appear is unmet. |
| C7 | **PARTIAL / BLOCKED external receipt** | FACT: my isolated `server/tests/notifications.mjs` passed request, confirmation, reminders, cancellation, versioning, worker race/restart, retry and uncertain-send/reissue cases against a fake gateway. FACT: visitor email is required in the live request form and server. LIMIT: fake gateway acceptance cannot prove one email arrived at `casahijama.cpt@gmail.com` or visitor inboxes. Live gateway/GoDaddy receipt remains unverified. |

## Source and wiring judgment

- **FACT:** `server/admin-api.mjs` validates hours/closed dates, checks future booking conflicts under the schedule lock, and requires schedule and notification readiness before live activation.
- **FACT:** `server/public-api.mjs` applies closed dates/weekdays to availability and request creation; `server/booking-admin.mjs` applies them to rescheduling.
- **FACT:** `server/notifications.mjs` records logical notification keys, skips obsolete state-bound jobs, and exposes delivery status. The fake-gateway integration suite passed.
- **INFERENCE:** Notification worker health can change after live activation; dashboard and setup badge need to describe effective public state, not only the stored switch. This is observable from the differing conditions in `src/admin.js` and `server/public-api.mjs`.

## Visual and browser judgment

- **FACT:** I inspected `evidence/review-dashboard-1440.png` and `evidence/review-setup-390.png`; the dashboard status sits above daily stats, setup follows the four-step sequence, all seven days are present, and there was no measured horizontal overflow at 390. The other 1440/390 captures and `evidence/independent-browser-log.json` record the mocked route/state observations.
- **FACT:** `evidence/review-closure-draft-390.png` shows the closure before save; `evidence/review-public-closed-390.png` and `evidence/review-public-reopened-390.png` record the public calendar states. Public images were full-page captures and are very tall, limiting fine visual judgment of the modal; the disabled state was also checked through Playwright.
- **INFERENCE:** The disabled closed date needs visible explanation beside the calendar or an accessible focusable explanation that works with keyboard and touch. A disabled button title alone is insufficient.

## What You Got Right

The setup destination and ordering are clear; hours were not prefilled from the third-party listing; closure conflicts are transactionally guarded; the public form makes treatment selection precede a day/slot; notification jobs use state and version checks rather than sending blindly.

## What Is Wrong / Unproven

1. **C1 actionable defect:** dashboard “Live booking is open” can disagree with the effective public `enabled` state when email worker readiness fails. Align staff status and explanatory copy with the same public readiness rule, and show the stored switch separately if useful.
2. **C6 actionable defect:** closed dates have no visible or keyboard-discoverable reason in the calendar. Add an explanation tied to closed/off dates that remains available to touch and keyboard users.
3. **C5 evidence gap:** run and inspect a full local-MySQL browser journey, dark mode, error recovery, direct closed-date API request, and read-only production smoke. Retain 1440/390 state captures and keyboard/reduced-motion observations with observed viewport, timestamps and source hashes.
4. **C7 external dependency:** verify real gateway delivery and actual receipt at the Casa inbox and controlled visitor inbox. Gateway `ACCEPTED` is not delivery proof.

## Directive

Repair defects 1–2, rerun the affected browser and isolated API journeys, capture final images/logs, and get a fresh independent review. Keep this raw report unchanged as the r1 record. Do not mark C5/C7 PASS from source inspection or fake-gateway tests.

## Skills / Thinking Required

Experience acceptance gates, source/runtime separation, keyboard accessibility, transaction and notification state review. No implementation edits were made in this review.

## Evidence Required

Frozen contract `.experience/casa-booking-setup/contract-and-section-map.md`; checked source files above; local run `node scripts/verify-booking-selection.mjs` PASS; isolated `node server/tests/schedule.mjs` PASS; isolated `node server/tests/notifications.mjs` PASS; local mocked browser captures and log under `.experience/casa-booking-setup/evidence/`. These are current against the observed revision, but mocked UI evidence does not prove API persistence or inbox receipt.

## Stop Conditions

No completion claim until C1/C6 defects are repaired, all C5 browser/production/checker gates are observed and pass, and C7 delivery is verified beyond fake gateway acceptance. If real inbox receipt cannot be obtained, record C7 BLOCKED rather than PASS.
