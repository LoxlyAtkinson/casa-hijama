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

Code, compilation, HTTP 200, database rows, screenshots without interaction logs, and an agent's assertion are support evidence, never sole proof of a user-facing claim.
