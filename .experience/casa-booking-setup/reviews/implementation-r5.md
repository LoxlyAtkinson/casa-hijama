# Independent implementation review — r5 production smoke

## PM Filter

Applicable. A deployed booking page can differ from the reviewed local build; the owner needs a truthful live closed-booking state before configuration.

## Outcome Anchor

A visitor can open the live booking dialog, choose a treatment only after options load, and see an honest preferred-arrival enquiry while live slot requests remain off. Staff can reach the private sign-in without exposing setup controls publicly.

## Verdict

**PARTIAL overall. Read-only production entry smoke PASS; C5 completion and C7 delivery remain BLOCKED.** The local HEAD I observed is `89a66c4181747d4db0f79c60a119311f4bf5f9ac`, matching the deploy hash reported for deployment `lImUFGt0gi`. I did not independently query deployment-platform metadata, and the public site does not expose a Git SHA; therefore deploy-hash identity is **inferred from the reported deployment metadata plus matching local HEAD**, not proven by the public page. I made no production writes, test emails, code edits or deployment.

## Criterion verdicts

| Criterion | Verdict | Evidence and limit |
| --- | --- | --- |
| C1 | **PARTIAL production** | FACT: `/super-admin` returned 200 and rendered the Super Admin sign-in at 390. LIMIT: authenticated dashboard/setup were not inspected in production; r3 local source/browser evidence covers those controls at an earlier revision. |
| C2 | **Local evidence only** | FACT: r3 isolated MySQL run covered closure/weekday rules and crafted API rejection. LIMIT: production read-only scope correctly did not add closures or submit booking writes. The current public JavaScript revision was only mocked in r4 for closed/reopened UI states. |
| C3 | **Local evidence only** | FACT: r3 isolated MySQL run covered conflict and recovery. LIMIT: no production booking mutation was attempted. |
| C4 | **PASS for live closed state** | FACT: my fresh GET to `https://casahijema.com/api/booking/options` returned 200 with `enabled:false`, four services, zero closed dates and no weekly off-day claims. At 1440/390, after selecting a loaded treatment, live copy said booking is currently closed and no slot is held. `/api/health` returned 200 with database ready. |
| C5 | **BLOCKED overall; production entry smoke PASS** | FACT: I inspected the three production PNGs and independently revisited live 1440/390 booking and 390 admin entry read-only. The live dialog returned HTTP 200, loaded five treatment choices including the placeholder, kept date disabled before treatment, then enabled it after selection. The script `scripts/smoke-production-booking.mjs` performs the same read-only checks and its reported run passed. LIMIT: the full local browser-to-isolated-MySQL matrix was completed at r3 before the a549c42 public JavaScript loading change. r4 recaptured affected public states using mocked API only. No final current-revision judge-authored checker packet can pass while C7 remains unverified. |
| C6 | **PASS for observed live entry and r4 focused path** | FACT: live 1440/390 treatment loaded before date activation; r4 local delayed-options, selected-slot and stale-slot reset checks passed. LIMIT: live booking remains off, so no live exact-slot submission was observed or attempted. |
| C7 | **BLOCKED external receipt** | FACT: production options were closed and I sent no email. LIMIT: no actual Casa inbox request receipt or visitor confirmation/reminder receipt was observed; a healthy worker flag or gateway acceptance cannot prove delivery. |

## Source and wiring judgment

- **FACT:** `git rev-parse HEAD` and `git show` identified local commit `89a66c4181747d4db0f79c60a119311f4bf5f9ac`; the reported deployment hash is identical. `scripts/smoke-production-booking.mjs` targets `https://casahijema.com`, reads options, checks disabled-date/required-email state, and captures the public dialog plus admin login without submitting forms.
- **FACT:** My fresh read-only live requests returned `/api/health` 200 with `database:"ready"` and `/api/booking/options` 200 with `enabled:false`, four services, zero closed dates and no weekly-off-day assertion.
- **INFERENCE:** The live behavior is consistent with the reviewed loading-gate source and the reported deploy. The page response alone cannot authenticate the exact Git hash, and I did not inspect platform deployment metadata independently.

## Visual and browser judgment

- **FACT:** I inspected `.experience/casa-booking-setup/evidence/production/booking-1440.png`, `booking-390.png` and `admin-login-390.png`. The 1440 dialog shows the explicit closed/no-slot-held banner, selected treatment and separate 60-minute gap; the 390 dialog shows treatment/date order and calendar; the admin login is visible and readable. The 390 closed-booking explanatory status is lower in the scrollable dialog and outside the captured viewport, but my live browser check read the actual text.
- **FACT:** My own live Playwright visit used observed 1440×844 and 390×844 viewports with reduced motion. It saw treatment enabled only after options populated, date initially disabled, date enabled after treatment, and truthful closed-booking copy at both sizes. A fresh unauthenticated `/super-admin` visit rendered sign-in at 390.
- **HYPOTHESIS:** The lower placement of the mobile status may delay discovery of the no-slot-held explanation for a visitor who does not scroll. The visible choices still do not claim live availability, and this entry smoke alone cannot establish a criterion failure.

## What You Got Right

The deployed public entry is available, responds from a ready database, starts with live booking off, and does not present treatment selection before options are ready. The Super Admin route remains behind sign-in.

## What Is Wrong / Unproven

No production entry defect was found. The full C5 local matrix has not been rerun on the deployed public JavaScript revision, and the final checker cannot pass. Actual C7 delivery to Casa and visitor inboxes remains unobserved. Deployment hash identity is supported by the reported platform result and local Git hash, but not independently proven from the public response.

## Directive

Rerun the complete affected C5 browser-to-isolated-MySQL matrix on the current source, inspect final captures, and author a new hash-bound machine packet. Verify actual transactional receipt using an authorized controlled inbox path before marking C7 complete. Preserve read-only production captures and avoid production booking writes during verification.

## Skills / Thinking Required

Experience acceptance gates, source/deployment provenance, read-only production smoke, browser and visual judgment, notification delivery evidence.

## Evidence Required

Frozen contract; r3 local and r4 focused raw reports; the production PNGs named above; live read-only `/api/health`, `/api/booking/options`, 1440/390 booking dialog and 390 admin sign-in observations; reported deployment metadata `lImUFGt0gi`/`89a66c4`. The internet page-open tool could not access the domain, so the live inspection used Playwright and direct HTTPS GET requests. No production mutation occurred.

## Stop Conditions

Do not claim frozen-contract completion while the current-revision C5 end-to-end packet or real C7 inbox receipt is missing. Do not present the public site response as cryptographic proof of the deployed Git SHA.
