# Evidence ledger

| ID | Claim | Evidence | Status |
|---|---|---|---|
| E0 | CMS foundation exists | `src/admin.js` nav lines 4-13 and `server/migrations/001-init.mjs` tables | SUPPORTING ONLY; no journey PASS |
| E1 | Booking setup isolated checks | `.experience/casa-booking-setup/reviews/implementation-r6.md` | Historical; recheck affected paths |
| E2 | Staff can manage live booking | Browser capture/log, DB before/after and conflict test | OWED |
| E3 | Messages reach intended inboxes | Controlled recipient inbox timestamps and outbox state | OWED |
| E4 | Products can be bought or requested with coherent lifecycle | Browser/customer/admin journey, database and fulfilment receipt | OWED |
| E5 | CMS content edits appear in preview/published site | Editor and public browser captures, version/rollback | OWED |
| E6 | Access and privacy hold across roles | Denied/allowed browser and API checks, audit log | OWED |
| E7 | Final release meets experience standard | Final evidence manifest and fresh independent raw review | OWED |
| E8 | Staff temporary passwords require change | Isolated MySQL `server/tests/admin-roles.mjs` on 2026-11-28: created and reset staff were denied dashboard until password change; role/CSRF/session checks passed | SUPPORTING; authenticated browser still owed |
| E9 | Manual booking enquiry reaches server before WhatsApp | `scripts/verify-booking-manual-enquiry.mjs` passed at 390/1280 including interrupted-response retry; isolated MySQL `server/tests/admin-roles.mjs` confirms CHE booking enquiry persistence and original saved details on key replay | SUPPORTING; final rendered/staff-inbox acceptance owed |
| E10 | CMS additions and stock appear in shop | Commerce agent's isolated browser fixture in `.experience/casa-shop-new-products/`; build passed | SUPPORTING; final rendered/independent proof owed |
| E11 | Public contact email persists | Isolated MySQL admin PATCH, public `/api/site-content` read and invalid-email rejection in `server/tests/admin-roles.mjs`; build passed | SUPPORTING; browser footer/booking links owed |
| E12 | Independent incremental source review | `reviews/2026-11-28-incremental-source-review.md` | Open manual-enquiry staff email and final experience gates |
| E13 | Preferred-time booking enquiry creates one durable staff notice | Isolated MySQL/fake-gateway `server/tests/notifications.mjs`: atomic enquiry plus ENQUIRY outbox, idempotent replay, gateway acceptance, failed send and audited reissue | SUPPORTING; actual Casa inbox receipt owed |
| E14 | Content draft/preview/publish/rollback works | Isolated MySQL `server/tests/content-cms.mjs`; browser evidence `.experience/casa-content-cms/evidence/` for Home/Shop, mobile, publish and rollback | SUPPORTING; broader content/media and final independent acceptance owed |
| E15 | Super Admin can review activity and export records | Isolated MySQL `server/tests/operations.mjs`; inspected desktop/mobile/browser evidence `.experience/casa-cms-operations/evidence/`; staff denied audit/export | SUPPORTING; restore-ready backup and final independent acceptance owed |
| E16 | Incremental adversarial review | `reviews/2026-11-28-cms-increment-r2.md`; reviewer closed preview, export-history, audit and visual evidence findings after repair | INCREMENT PASS for checked paths; full goal remains open |

Code, compilation, HTTP 200, database rows, screenshots without interaction logs, and an agent's assertion are support evidence, never sole proof of a user-facing claim.
