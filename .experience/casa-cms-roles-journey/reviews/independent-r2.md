# Independent role and account review — r2

Reviewer: `/root/roles_blind_review`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: `.experience/casa-cms-roles-journey/contract-and-section-map.md` R1–R5 and goal contract C1/C10/C11. This is a fresh read-only review of the repaired browser evidence. The reviewer did not build the flow or run the harness; shared filesystem and synthetic runtime limit procedural blinding.

## PM Filter

Relevant. The account flow determines whether the client can grant, revoke and audit staff access without developer help.

## Outcome Anchor

The owner can create, reset and disable staff access and export records; staff must replace temporary passwords and cannot reach owner-only controls.

## Verdict

**PARTIAL overall; r1 evidence defects closed for this captured source/build.** The synthetic core account path and rendered Records & activity recovery/export path are supported by current 1280/390 browser evidence. Full C1/C10/C11 still needs complete keyboard/dark-mode coverage, production identity checks and hosting recovery acceptance. No new concrete authorization defect was found.

## What You Got Right

- **FACT — r1 source drift CLOSED at review:** `evidence/browser-log.json` records `src/admin.js` SHA-256 `5b631b6a53a5b863f91b4c24a04ea7e2d8e5235670b1d653119ace5bc0fbf33c` and `dist/index.html` SHA-256 `3cc56247aea85c29ab8545fc83d1228fc18b29406f372f294c49055b82151c41`; both matched the files I hashed during r2. The log records 15 observations at 1280×850 or 390×844 with timezone-aware timestamps and no page errors. Any later edit to an affected file requires a new evidence binding.
- **FACT — r1 Records & activity browser gap CLOSED:** I inspected `activity-error-1280.png`, `activity-recovered-1280.png`, `activity-export-390.png` and `staff-session-ended-390.png`. The activity view has a readable first-load error and Retry action, then renders recorded staff changes; the phone export state shows legible records, the private-data warning and download feedback without clipping. The harness intercepted a single audit 503, clicked Retry, downloaded the JSON through the visible form, parsed it, and asserted its business-export format. This is an actual rendered action/feedback path for synthetic data.
- **FACT — r1 session-expiry recovery gap CLOSED for the tested case:** After the owner disabled the staff account, the existing staff page returned to sign-in with a clear session-ended message. The API denied the session, and a later login with the disabled account failed.
- **FACT:** The earlier account creation, forced first password change, role denial, password reset/session revocation, disable and delayed-dashboard navigation checks remain in the 15-state run. The tested journey supports those actions for disposable identities.

## What Is Wrong / Unproven

1. **P2 — full keyboard and visual variants remain open. FACT:** The harness submits the required password change by keyboard and checks mobile overflow, but it does not traverse the whole account and operations forms by Tab, verify focus after error/retry/export, or capture dark mode. These are required by the goal-wide C11 experience contract. No failure is observed, but the evidence is insufficient for C11 PASS.
2. **P2 — C10 scope remains broader than this role journey. FACT:** The Records & activity UI and export work for synthetic data, but this run does not prove complete hosting backup/recovery, worker monitoring or live operational failure handling. Those require separate evidence.
3. **P2 — production access remains unverified. FACT:** The test uses `owner-roles@example.test` and `staff-roles@example.test` in a disposable database. It does not prove the live client's Super Admin and staff accounts have these outcomes. The source/build binding is current locally, but the code is not thereby proven deployed.
4. **INFERENCE:** Phone navigation still occupies a tall wrapped block before the main heading. It is readable in the inspected mobile capture, so this is a composition review item for final C11 rather than a defect in this scoped access path.

## Directive

Retain r1 and r2. Add keyboard focus-order and dark-mode captures for the affected account and operations states, then verify actual production identities and deployed revision through authorized checks. Carry the existing local recovery evidence into a separate full C10 audit; do not claim complete backup/recovery from the export download alone. If `src/admin.js` or the built artifact changes again, rebuild and rerun the affected browser journey before final acceptance.

## Skills / Thinking Required

Use the project experience acceptance method for entry → action → feedback → destination → recovery and keep source, build and screenshot hashes bound to one revision. Use master review judgment to distinguish a successful isolated journey from production acceptance.

## Evidence Required

Observed keyboard Tab/focus and dark-mode states at 390/1280; production Super Admin/Staff sign-in and denial checks when authorized; deployed source/build hash; separate operational recovery and mail-worker evidence; fresh final independent C1/C10/C11 verdict.

## Stop Conditions

Do not mark C1/C10/C11 or the CMS goal complete from this synthetic increment. Keep remaining visual, operational and production gates explicit.
