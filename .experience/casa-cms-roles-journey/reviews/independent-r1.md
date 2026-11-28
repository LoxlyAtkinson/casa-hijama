# Independent role and account review — r1

Reviewer: `/root/roles_blind_review`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: `.experience/casa-cms-roles-journey/contract-and-section-map.md` R1–R5 and goal contract C1/C10/C11. Source and rendered evidence were inspected read-only. The reviewer did not build the feature or run the builder harness. The shared filesystem and existing synthetic test runtime limit procedural blinding.

## PM Filter

Relevant. The outcome is secure, understandable staff access, with a Super Admin able to create and revoke access without a developer.

## Outcome Anchor

The owner can create, reset and disable a staff sign-in and see the result; the staff member must replace a temporary password, cannot use owner-only controls, and loses sessions after reset or disable.

## Verdict

**PARTIAL for the scoped journey.** The captured build supports the core account outcome, including the formerly failing fast-navigation case. No concrete role/authorization defect was found in this read-only review. The current source and rendered evidence have diverged, and the Records & activity browser destination is not captured. Full C1/C10/C11 and production identity checks remain open.

## What You Got Right

- **FACT:** `scripts/verify-cms-roles.mjs` creates a disposable loopback MySQL database and synthetic Super Admin/Staff accounts, then drops the database. It asserts role denial, CSRF-protected export, password-change enforcement, reset session revocation, disable denial and audit records in addition to browser feedback.
- **FACT:** The held `/api/admin/dashboard` response in the harness reproduces the earlier navigation race. `accounts-empty-1280.png` visibly shows Team accounts after the delayed dashboard completes. Current `src/admin.js` uses a load sequence guard to discard older view responses.
- **FACT:** I inspected `accounts-empty-1280.png`, `accounts-created-390.png`, and `staff-first-password-390.png`. The empty and populated account states are readable; the phone first-login screen contains the required change form and no workspace navigation. The mobile account capture includes the staff card and saved feedback without horizontal clipping.
- **FACT:** `server/admin-api.mjs` ties sessions to active users, gates account/audit/export endpoints to `SUPER_ADMIN`, requires a password change before workspace endpoints, and deletes sessions on staff password reset or disable. The browser harness confirms the principal allowed and denied actions for its synthetic identities.

## What Is Wrong / Unproven

1. **P2 — final-revision evidence drift. FACT:** `evidence/browser-log.json` records `src/admin.js` SHA-256 `8dc95e9168de89690f6bbf2540af2b674691b46a8255499cffe8e9fb693ff315` and build SHA-256 `074130d79caaa2847a8bde5040220f5a0ffaca73abb41bb57aec0d7e23eebe91`. At review, current `src/admin.js` hashes to `5b631b6a53a5b863f91b4c24a04ea7e2d8e5235670b1d653119ace5bc0fb33c`; the build still matches the logged hash. Later inbox UI edits changed this source after the role capture. The role capture is historical proof for that build, not final-revision proof.
2. **P2 — Records & activity browser path incomplete. FACT:** The harness directly calls `/api/admin/audit` and `/api/admin/export` and validates the export JSON, but its ten observations contain no screenshot or interaction through the Super Admin Records & activity screen. C10 also includes recovery, worker state and actionable operational failures, which this role journey does not cover.
3. **P2 — conditional experience scope incomplete. FACT:** The scoped progress file itself leaves loading/error recovery, dark mode, keyboard tab order and production identities open. The harness uses keyboard submission for first password change and checks phone overflow, but does not traverse the whole account form by keyboard or capture the login error/session-expiry states. A transient 503 appeared in an earlier run and is recorded as historical, not final passing evidence.
4. **INFERENCE:** The phone navigation occupies a tall wrapped block above the header in `accounts-created-390.png`; it remains usable and no clipping is visible, so I am not marking this as a functional defect. It warrants composition review in final C11 acceptance.

## Directive

After the parent completes its current admin source edits, rebuild once and rerun the focused role harness so `sourceSha256` and build hash describe the same final revision. Add a rendered Super Admin Records & activity visit with an export action/feedback capture, and check at least one session-expiry or transient-error recovery path. Preserve this r1 report and obtain a fresh independent review of changed evidence.

## Skills / Thinking Required

Use the project experience acceptance method for route → action → feedback → destination → recovery, and the master review skill to separate source correctness from rendered proof.

## Evidence Required

Current-revision browser log and inspected 1280/390 captures; actual measured viewport; current admin source/build hashes; Records & activity action, export feedback and denied Staff counterpart; error recovery; final production identity checks before full C1/C10/C11 PASS.

## Stop Conditions

Do not claim full role/CMS acceptance from the synthetic journey or from the current stale hash. Keep C1/C10/C11 and the goal active until the required current-revision, operational and production evidence passes.
