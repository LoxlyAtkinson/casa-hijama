# Independent implementation review — r4

## PM Filter

Applicable. A visitor who chooses a treatment before booking options finish loading could lose the choice or enter a misleading calendar state.

## Outcome Anchor

The visitor waits for genuine treatments before selecting a day; if options fail, the form offers a named-treatment preferred-arrival enquiry and makes clear that no live slot is held.

## Verdict

**PARTIAL overall; the focused loading-race repair passes locally.** Current observed source revision: `a549c420b3fd6d70284b6d9b968258cb8d4a2ff6`. I did not build the fix or edit implementation. Existing C5 production/current-revision end-to-end evidence and C7 real inbox receipt remain outstanding; r3 public JavaScript captures are stale and were not reused as final evidence for this change.

## Criterion verdicts

| Criterion | Verdict | Evidence and limit |
| --- | --- | --- |
| C1 | **Unchanged source; earlier local PASS** | FACT: this commit does not change dashboard/setup source. r3 CMS captures remain relevant to that unchanged surface. |
| C2 | **PARTIAL on current revision** | FACT: fresh mocked public closed/reopened captures show an `aria-disabled` closed date with keyboard explanation and a slot after reopening. Server implementation was unchanged. LIMIT: r4 did not repeat real local MySQL crafted-request tests after this public JavaScript edit; r3 did so at its prior revision. |
| C3 | **Unchanged source; earlier local PASS** | FACT: conflict handling source was not changed by this commit. r3's isolated DB conflict/recovery result remains evidence for that server path. |
| C4 | **PASS for focused fallback** | FACT: when `/api/booking/options` returned 503, named static treatments were restored, treatment/date controls became usable, and selecting a day offered only preferred arrival windows with “no slot is held” copy. The separate flow note is hidden in the 390 dialog layout; the calendar status remains visible. |
| C5 | **BLOCKED overall** | FACT: fresh 1440/390 delayed-options loading, selected-slot and treatment-reset captures were made; 390 dark/reduced-motion options-failure, closed-day keyboard and reopened captures were inspected. LIMIT: r4 uses mocked API for the new public states and has no current-revision complete isolated-DB packet or post-fix read-only production smoke. No judge-authored passing checker packet exists for this revision. |
| C6 | **PASS for focused browser interaction** | FACT: before options resolved, treatment and date were disabled. After resolve, valid treatments replaced the loading option; selecting treatment/day displayed exact start/end session cards. Changing treatment cleared the selected day and time. Closed-day Enter displayed the reason without choosing a date; reopened date displayed a slot. `node scripts/verify-booking-selection.mjs` passed. |
| C7 | **BLOCKED external receipt** | FACT: notification server source was not changed by this public JavaScript fix. LIMIT: actual Casa and visitor inbox receipt is still unobserved. |

## Source and wiring judgment

- **FACT:** `src/booking.js` replaces the static treatment list with a disabled “Loading treatments…” option before the options fetch, then enables the API-provided list only after the response resolves. The date gate remains closed until a treatment is selected.
- **FACT:** On options-fetch failure, the original named-treatment list is restored and the form stays in manual preferred-arrival mode. The request does not claim to reserve a live slot.
- **INFERENCE:** The repair removes the original race because the visitor cannot select a static option while the asynchronous API may replace it. This was also observed in a delayed-response browser run at both viewports.
- **FACT:** Two reviewer harness attempts stopped on test assumptions, not product behavior: static `<option>` entries have a DOM `value` derived from text rather than an explicit `value` attribute, and `.booking-flow-note` is intentionally hidden at mobile width. The corrected focused checks used the DOM value and inspected the visible calendar status.

## Visual and browser judgment

- **FACT:** I inspected `evidence/r4/loading-1440.png`, `loading-390.png`, `live-selected-390.png`, `options-failure-dark-390.png`, `options-failure-recovery-dark-390.png`, `closed-keyboard-390.png`, and `reopened-390.png`. The loading gate is visible and the calendar days are inactive until options arrive. The selected card shows 09:00–09:45 for a 45-minute treatment. The dark fallback shows preferred arrival windows and explicitly states no slot is held.
- **FACT:** Browser checks measured 1440×844 and 390×844 viewports, used reduced motion, and exercised keyboard Enter on the closed date. The option delay was 1000 ms for the primary regression capture.
- **HYPOTHESIS:** A first-time visitor may have to scroll to see the manual fallback explanation at 390; the form remains usable and the no-slot-held sentence is visible near the arrival choices.

## What You Got Right

The repair blocks interaction until the API treatment list is authoritative, preserves a usable manual path when options fail, and retains the treatment-first and stale-slot clearing behavior.

## What Is Wrong / Unproven

No actionable defect was found in the focused loading-race repair. The full current-revision C5 browser-to-isolated-MySQL and production evidence is not yet complete. C7 real delivery remains unverified. Gateway acceptance or mocked browser responses cannot close those gaps.

## Directive

Run the complete affected current-revision local MySQL browser matrix, recapture the public states against that server, then run read-only production smoke after an authorized publish. Verify real Casa and visitor inbox receipt through an authorized controlled path. Obtain a fresh independent final checker packet; retain r1–r4 raw reports.

## Skills / Thinking Required

Experience acceptance gates; independent browser evidence; asynchronous loading and fallback behavior; keyboard accessibility; source/runtime separation.

## Evidence Required

Frozen contract, current `src/booking.js` and `scripts/verify-booking-selection.mjs`, the fresh r4 PNGs named above, console output from the focused browser checks and the selection regression script. No production writes or real email sends were made.

## Stop Conditions

Do not claim complete or promote the r3 checker packet to the new revision. C5 remains BLOCKED until current source browser/production evidence and checker pass; C7 remains BLOCKED until actual inbox receipt is observed.
