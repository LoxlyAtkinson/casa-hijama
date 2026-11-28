# First Super Admin login acceptance contract

Date: 2026-11-28. Addendum to `.experience/casa-admin-roles/` after the owner asked for an account to be created for them and a required password change at first login.

## Outcome

Create the named Super Admin on the live Casa CMS with the supplied email and temporary password. The first successful sign-in must land on a mandatory password-change screen. Daily CMS and user management are blocked until the password changes. The old temporary password stops working afterward. No password is echoed in logs, screenshots or chat.

## Frozen criteria

C1 First-account creation assigns SUPER_ADMIN and marks `must_change_password=1`. The owner-provided email is used exactly; display name is Loxly Atkinson unless updated by the owner.
C2 Login at `/super-admin` shows a focused password-change form when the flag is set. It requires current password, new password of at least 12 characters and confirmation, with accessible error handling and mobile layout. The CMS does not render before completion.
C3 The API rejects dashboard, accounts, booking and other CMS calls with `PASSWORD_CHANGE_REQUIRED` while the flag is set, even if called directly. `/api/admin/me`, logout and own password change remain available with normal session/CSRF checks.
C4 Successful change clears the flag, revokes every existing session and returns the visitor to login. The old password fails; the new password signs into the normal Super Admin portal. Browser evidence and isolated MySQL tests cover the full journey. Production setup and login verification must not display the credential in evidence.

## Section and control map

| Surface | Purpose | Treatment |
| --- | --- | --- |
| Super Admin login | Establish owner identity | Existing separate route and Casa visual language |
| Mandatory change screen | Replace temporary password | Focused static form, no CMS navigation until complete |
| Error and success state | Recover from wrong current/weak new password | Inline feedback and focus, no secret echo |
| Return login | Establish fresh session | Explain why sign-in again is required |

## Boundary

The user explicitly authorized production account creation using details they supplied. Create only the specified owner account. Do not place the password in source, scripts, screenshots, or notes. A first-login change is required because the temporary credential was supplied through chat.
