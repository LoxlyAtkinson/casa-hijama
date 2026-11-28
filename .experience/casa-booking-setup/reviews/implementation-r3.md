# Independent implementation review — r3

## PM Filter

Applicable. The booking setup and public calendar are user-facing operational journeys with direct appointment and notification risk.

## Outcome Anchor

Staff can configure weekly hours and exceptional closures without moving an existing booking; visitors see eligible treatment sessions, while closed dates cannot be booked or used for staff rescheduling.

## Verdict

**PARTIAL / completion BLOCKED.** The requested C5 local browser-to-isolated-MySQL matrix passed at source revision `96d68c250e684ca159ca49919ad483a74088cf6e`. Read-only production smoke awaits deployment, and C7 real Casa/visitor inbox receipt is unobserved. The judge-authored machine packet is `implementation-r3-verdict.json`; the acceptance checker returned only the expected incomplete-criterion/gate blocks, not a pass. I did not build the implementation, edit implementation source, send real mail, or touch production records.

## Criterion verdicts

| Criterion | Verdict | Evidence and limit |
| --- | --- | --- |
| C1 | **PASS locally** | FACT: 1440/390 initial dashboard and setup were captured on the current revision. The dashboard says live booking is off, links directly to setup, and the setup shows treatments, therapists, seven days, closures, switch and the separate 60-minute studio gap. r2 separately verified paused versus open effective dashboard state. |
| C2 | **PASS locally** | FACT: 390 CMS saved Monday-Saturday 09:00–17:00 while Sunday remained off; adding/removing a future closure persisted in the isolated DB. Public options and availability returned the closed date as closed, a crafted `/api/booking/request` returned 400, the public day was `aria-disabled`, and removal restored available slots. A crafted staff reschedule into the closed date also returned 400. |
| C3 | **PASS locally** | FACT: after creating REQUESTED booking `CHB-000001`, saving a closure over its date produced an inline 409 conflict naming the reference and linking review. After staff rescheduled the booking to another open date, the same closure saved. No automatic start-time change occurred during the failed closure. |
| C4 | **PASS locally** | FACT: a new isolated DB showed no saved weekly hours and live booking off. Staff saved hours first, then deliberately enabled live requests. The public error state offered a preferred arrival enquiry with explicit no-slot-held copy. |
| C5 | **BLOCKED overall** | FACT: 14 current-revision browser observations passed against an isolated local MySQL DB and localhost server; captures cover 1440/390 dashboard/setup, weekly/closure operations, disabled/reopened public day, direct server rejections, conflict/recovery, keyboard, light/dark, reduced-motion, and error fallback. LIMIT: read-only production smoke follows deployment and is not observed. The checker appropriately blocks completion because C5/C7 and completion gates are not PASS. |
| C6 | **PASS locally** | FACT: treatment selection was required before choosing a date. The closed day remained focusable with `aria-disabled`; Enter displayed “studio closed on this date” and selected no date. After removal, the same date showed exact 75-minute treatment spans such as 09:00–10:15 and the separate studio gap. The existing browser selection check passed stale-slot clearing. |
| C7 | **BLOCKED external receipt** | FACT: prior isolated fake-gateway notification integration tests passed and the source was hash-bound in the packet. LIMIT: local acceptance cannot establish one real request email at `casahijama.cpt@gmail.com` or visitor confirmation/reminder inbox receipt. No paid plan or branded mailbox was provisioned by this review. |

## Source and wiring judgment

- **FACT:** The final browser run used the built app served from `server.mjs` on localhost port 4193 with a fresh `casa_judge_*` database in the local `casa-cms-test` MySQL container. The fake email gateway was bound to `127.0.0.1`. The database was dropped after the run.
- **FACT:** The source revision was checked at harness start and end; both were `96d68c250e684ca159ca49919ad483a74088cf6e`. The JSON packet binds the contract, 13 relevant source/test files, 14 screenshots and the browser log by SHA256.
- **FACT:** Direct closed-date public request and staff reschedule both returned 400 from the real local server. The conflict and recovery went through the real CMS and isolated DB, not a mocked API.
- **INFERENCE:** These local results are strong evidence for the same source wiring, but they do not prove production configuration or external inbox delivery.

## Visual and browser judgment

- **FACT:** I inspected `r3/setup-initial-1440.png`, `r3/closure-conflict.png`, `r3/public-closure-keyboard.png`, `r3/public-reopened-slots.png`, and `r3/public-error-dark.png`. The final public captures were scrolled so status text and slot cards were visible; the first successful local run's clipped modal images were preserved in `r3-attempt3-clipped/` and were not used for the final packet.
- **FACT:** 1440 and 390 setup views presented the controls in clear order without measured horizontal overflow; the conflict feedback included a reference and review action. The reopened public cards showed exact start/end time; the dark fallback stated no slot was held.
- **FACT:** Browser log entries include route, state, observed 1440×844 or 390×844 CSS viewport, UTC timestamp, action, expected and actual result, screenshot ID and source revision.
- **HYPOTHESIS:** The full-page mobile conflict capture has a large white scroll area around the fixed navigation. It does not hide the conflict banner or affected booking action, but a compact viewport capture would be easier to audit.

## What You Got Right

The current local experience is coherent from initial setup through activation, closure, conflict, recovery and public fallback. The closed day remains discoverable by keyboard, and server-side rules prevent crafted requests from bypassing the calendar.

## What Is Wrong / Unproven

No meaningful local defect remains from the frozen criteria in this run. Production smoke is not yet possible before deployment. Actual transactional email receipt at the Casa and visitor inboxes remains unverified. The checker cannot truthfully pass a packet with these gaps.

## Directive

After an authorized deployment, run a read-only production smoke and preserve its route/state evidence. Use an authorized controlled delivery check to verify actual Casa and visitor inbox receipt for C7, including confirmation/reminder behavior; do not infer receipt from gateway acceptance. Then obtain a fresh independent final review and checker packet against that final state.

## Skills / Thinking Required

Experience acceptance method, independent source and visual judgment, local database isolation, accessible keyboard behavior, notification delivery evidence.

## Evidence Required

`../contract-and-section-map.md`, `../evidence/r3/browser-log.json`, the 14 matching PNGs, current source hashes and `implementation-r3-verdict.json`. The local harness is `../evidence/independent-r3-local.mjs`. `npm run build` passed before the run. Two earlier harness attempts were preserved as `r3-attempt1/` and `r3-attempt2/`; both stopped on reviewer-harness save timing assertions. `r3-attempt3-clipped/` passed behavior but had incomplete public modal captures. The final r3 run passed all 14 checks with inspected final images.

## Stop Conditions

Do not claim complete until the read-only production smoke, real C7 inbox evidence and fresh independent checker verdict all pass. If inbox delivery cannot be observed, retain C7 as BLOCKED and do not promote the score or verdict.
