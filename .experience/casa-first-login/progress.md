# First Super Admin login progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 after user explicitly requested creation of `loxly@smartaisolutions.co.za` and first-login password change. The supplied temporary password is intentionally absent from this record.

Backend schema, guard, password change and isolated test are implemented locally; `server/tests/first-login.mjs` passed. Frontend mandatory change screen, deployment, live account creation and login verification remain. Exact next step: integrate role UI, publish build, use one-time setup API to create only the owner's account, verify first-login flag and gated CMS without exposing credentials.

## Live setup, 2026-11-28

First-login UI committed in `5ff34bd`; API guard and migration committed in `9e94ea8`. GoDaddy production deployment `WT46Nl6KsS` completed with git hash `be08306`. The live database reported ready before account creation. With the owner's express authorization and supplied email/temporary password, the one-time setup API created `loxly@smartaisolutions.co.za` as SUPER_ADMIN, display name Loxly Atkinson. A live login using that temporary credential returned `mustChangePassword: true`; direct dashboard request returned HTTP 403; logout succeeded; bootstrap status then returned `available: false`. The GoDaddy `CMS_SETUP_TOKEN` secret was removed from PREVIEW and PUBLISH. Automatic approval review rejected deletion of the obsolete local ignored setup-code files with only `blocked by policy`, so they remain, but the server-side one-time route is closed.

Exact remaining step: the owner signs in at `/super-admin` and sets a new password on the mandatory screen. Do not record that new password or claim the owner completed the change until observed. Independent rendered review remains in progress.
