# Casa Hijama CMS roles acceptance contract

Date: 2026-11-28. Addendum to `.experience/casa-booking-dialog/`; earlier raw reviews remain intact.

## Outcome and scope

The client has a normal staff sign-in at `/admin` for day-to-day bookings, products, availability and site content. The owner has a distinct Super Admin sign-in at `/super-admin` with the same work tools plus account administration. Both use the current Node/MySQL CMS and preserve the Casa light/dark visual language. First setup creates the Super Admin; the owner can then create the client's account. No credentials are embedded in source or sent through chat.

## Frozen criteria

C1 `/admin` clearly identifies a client/team login and `/super-admin` clearly identifies a Super Admin login. Each login admits only the intended role, with useful feedback, password visibility control, keyboard use, responsive layouts and a stable loading/error state.
C2 A signed-in client account can operate daily CMS functions but cannot read or mutate user accounts even by direct API request. Super Admin can list and create staff accounts, update their name/email/active state, and reset their password. Server authorization is the boundary; hidden navigation alone is insufficient.
C3 First setup creates exactly one Super Admin using `CMS_SETUP_TOKEN`, closes after an account exists and never exposes the token. Existing installs receive a safe, repeatable role migration: the oldest legacy admin becomes Super Admin; other legacy admins become staff. New accounts default to staff.
C4 Both roles can change their own password after verifying the current password; a Super Admin password reset for another account revokes that account's sessions. A staff account cannot deactivate itself or the last active Super Admin. Logout and expired sessions return to the correct login. All account changes require valid session, origin and CSRF checks; password hashes are never returned.
C5 Browser evidence covers desktop and 390px mobile login, successful and rejected role entry, staff daily work, denied staff Accounts request, Super Admin account actions, password change and logout/recovery states. Fresh independent review and the experience checker must pass before completion. GoDaddy PREVIEW remains read-only during verification.

## Section and control map

| Surface | Purpose | Narrative position, relation and treatment |
| --- | --- | --- |
| Staff login | Enter daily workspace | Focused two-column introduction and form, static for quick reading and accessibility |
| Super Admin login | Enter owner workspace | Same Casa visual system with explicit owner role and first setup route |
| Loading/error states | Show session check or failure | Replace form only while loading; inline error beside action; no motion required |
| CMS sidebar/account identity | Show role and allowed destinations | Accounts only for Super Admin; own password controls for both |
| Accounts list | Understand access at a glance | Adjacent to create/reset forms; status and role legible at mobile width |
| Create/edit/reset account | Give client access and recover it | Confirm result inline, never display stored passwords; no automatic external message |
| Security settings | Rotate own password | Current/new password form with clear success/error and session treatment |

## Boundaries

Local isolated test DB can be mutated. Production/GoDaddy PREVIEW will not be used for account-creation or password tests. Account recovery without verified email delivery is done by Super Admin reset, not a fake forgot-password email. The first live Super Admin identity and client identity must be entered by the owner in the live CMS setup and account form.
