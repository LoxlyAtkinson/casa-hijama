# Independent implementation review — r6

## PM Filter

Applicable. This run checks whether the current booking source can guide staff and visitors through a safe setup, closure, conflict and recovery journey.

## Outcome Anchor

Staff can save real weekly hours and one-off closures without silently moving future bookings; visitors can choose only eligible treatment sessions and receive truthful fallback when live times fail.

## Verdict

**Local C5 matrix PASS; frozen-contract completion BLOCKED solely on unverified C7 real inbox receipt and the consequent final checker gate.** Current observed source revision: `89a66c4181747d4db0f79c60a119311f4bf5f9ac`. I did not build the implementation, edit implementation source, mutate production, deploy, or send real mail. The local run used a fresh isolated MySQL database, a separate localhost app and a fake localhost email gateway, then dropped the database.

## Criterion verdicts

| Criterion | Verdict | Current-revision evidence and limit |
| --- | --- | --- |
| C1 | **PASS locally** | FACT: 1440/390 initial dashboard and setup captures show live booking off, a direct Booking setup action, configured treatments/therapists, seven day switches, closure controls, explicit live switch and separate 60-minute gap. |
| C2 | **PASS locally** | FACT: the 390 CMS saved Monday-Saturday hours with Sunday off, added and removed a future closure. The real isolated API returned no availability on the closed date and 400 for a crafted booking request. A crafted staff reschedule into the closure also returned 400. After removal, availability returned exact slots. The public calendar showed `aria-disabled` and a keyboard explanation while closed, then selectable slots when reopened. |
| C3 | **PASS locally** | FACT: saving a closure over future REQUESTED booking `CHB-000001` returned 409, with an inline reference and review action. Rescheduling the booking to another eligible date allowed the closure to save; no automatic change followed the rejected closure. |
| C4 | **PASS locally** | FACT: the new isolated DB began with empty weekly hours and live booking off. Saving hours alone did not enable live slots. The explicit switch then opened requests. Dark reduced-motion availability failure fell back to preferred arrival windows and stated no slot was held. |
| C5 | **PASS for local matrix and read-only production entry smoke; completion BLOCKED** | FACT: 14 current-revision browser observations and matching inspected PNGs cover 1440/390 dashboard/setup, weekly/closure add/remove, direct API rejection, reopened slots, conflict/recovery, keyboard, light/dark, reduced motion and error fallback. r5 independently confirmed deployed read-only entry smoke at 1440/390. LIMIT: the project checker cannot issue an all-criteria pass while C7 real receipt is unverified. |
| C6 | **PASS locally** | FACT: treatment is required before day/slot selection. The final public capture shows the closed-day reason after Enter with no selected date; the reopened capture shows 75-minute treatment start/end cards and a separate gap. Treatment/day reset was verified by the browser selection regression check in r4. |
| C7 | **BLOCKED external receipt** | FACT: notification worker tests used a fake gateway in the isolated environment, and CMS delivery-state wiring exists. LIMIT: actual request email receipt at `casahijama.cpt@gmail.com`, visitor confirmation and both reminders remain unobserved. Fake gateway acceptance is not inbox proof. |

## Source and wiring judgment

- **FACT:** `npm run build` passed at HEAD `89a66c4181747d4db0f79c60a119311f4bf5f9ac`. The isolated harness checked the Git revision at start and end and logged that same SHA for all 14 observations.
- **FACT:** The harness used port 4193, a fresh `casa_judge_*` database in local `casa-cms-test` MySQL, and a fake gateway bound to `127.0.0.1`. The database was dropped in cleanup; no production API mutation was made.
- **FACT:** The hash-bound judge packet `implementation-r6-verdict.json` binds the frozen contract, 14 source/test files, 14 screenshots and the browser log. The checker reported only explicit all-PASS/completion/evidence blocks caused by C7 and the resulting BLOCKED verdict; it did not report broken paths, hashes, PNGs or browser-log metadata.
- **INFERENCE:** Current local behavior and r5 production entry smoke support the deployed journey, but neither verifies delivery to actual inboxes.

## Visual and browser judgment

- **FACT:** I inspected `evidence/r6/setup-initial-1440.png`, `setup-initial-390.png`, `closure-conflict.png`, `public-closure-keyboard.png`, `public-reopened-slots.png` and `public-error-dark.png`. The setup hierarchy remains clear at both widths; the conflict names the booking and offers a review action; closed date focus, reopened treatment times, and the dark no-slot-held fallback are visible.
- **FACT:** The final public screenshots are scrolled to include the relevant status and slots, resolving the clipping limit from r3's first capture attempt. Browser log observations record route, state, observed CSS viewport, timezone-aware timestamp, action, expected/actual result, screenshot and source revision.
- **HYPOTHESIS:** The mobile full-page conflict image still has a large scroll gap around the sticky navigation; the conflict and affected-booking action are readable. A shorter viewport capture would make third-party review easier but is not needed to establish the observed response.

## What You Got Right

The current code passed the full local sequence from unconfigured setup through activation, closure, crafted rejection, conflict, recovery and public fallback. The treatment-loading fix did not regress the local matrix.

## What Is Wrong / Unproven

No actionable local defect remains in C1–C6 based on this run. C7 actual transactional inbox receipt is still unverified, so the all-criteria completion claim is blocked. Production smoke was read-only and deliberately did not create booking records.

## Directive

Use an authorized controlled inbox path to verify actual Casa and visitor request/confirmation/reminder receipt, duplicate behavior and cancellation/reschedule timing without creating unintended production bookings. Then obtain a fresh independent final review and checker packet. Keep r1–r6 raw reports and this blocked packet intact.

## Skills / Thinking Required

Experience acceptance gates, independent source and visual judgment, isolated database browser testing, keyboard accessibility, external notification delivery evidence.

## Evidence Required

Frozen `../contract-and-section-map.md`; `../evidence/r6/browser-log.json` and its 14 PNGs; `../evidence/independent-r6-local.mjs`; `implementation-r6-verdict.json`; successful current-source build; r5 read-only production smoke evidence. This run did not send real mail or mutate production.

## Stop Conditions

Do not mark C7 or completion PASS until actual inbox receipts and the final checker pass are observed. A fake gateway response or worker-ready indicator cannot satisfy that condition.
