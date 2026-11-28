# WhatsApp enquiry progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 after owner requested a separate WhatsApp button, short intake and backend persistence. Existing number confirmed from `server/db.mjs`: `27838738292`.

Implementation and independent acceptance are in progress. Exact next step: integrate lead API, public dialog and CMS list; exercise local isolated DB/browser; capture evidence and independent review; import preview read-only.

## 2026-11-28 integration update

Public dialog, POST persistence, idempotency and CMS Enquiries view/status are implemented and published in GoDaddy deployment `2Q4MYbST_0` after the user's explicit deploy instruction. Live `/api/site-content` confirms `27838738292`. Independent local browser/API report is `reviews/judge-r1.json`; it is BLOCKED solely by signed-in GoDaddy PREVIEW rendered verification, which browser control timed out. The production `/api/health` endpoint returned database ready. Exact remaining step: obtain read-only live/preview rendering and fresh independent review before claiming complete acceptance; do not submit test enquiries into the production database.
