# Casa CMS roles progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 after the owner requested a standard client login and a separate Super Admin login.

Implementation in progress. Backend schema/API, responsive role-aware UI, local isolated DB tests, browser evidence, fresh independent review and GoDaddy preview import remain open.

Exact resume step: finish the backend scheduling agent's commit, implement role migration and authorization, integrate the role UI, then exercise both roles locally and record evidence.

## 2026-11-28 integration update

Role migration, separate `/admin` and `/super-admin` portals, server-enforced account controls, password change/reset and session revocation are implemented. `server/tests/admin-roles.mjs` passed against an isolated local MySQL database. Independent browser and API review is in `reviews/judge-r1.json` and `reviews/judge-r1.md`; its raw verdict is BLOCKED only on signed-in GoDaddy PREVIEW rendering. The user explicitly authorized deployment after this preview-control limitation was stated; GoDaddy deployment `2Q4MYbST_0` of `ebb49d4` completed. Live `/api/admin/bootstrap-status` reports first Super Admin setup available. A 64-character one-time setup code is configured as a GoDaddy secret and encrypted locally in ignored `release/cms-setup-token.dpapi`; `release/Copy-Casa-Setup-Code.cmd` was tested to copy it to clipboard without printing it. Exact next step: owner uses the code to create their Super Admin identity at `/super-admin`, then creates the client's STAFF account. Remove the setup secret from GoDaddy after first account creation. Do not claim full acceptance until the blocked preview observation is independently resolved.
