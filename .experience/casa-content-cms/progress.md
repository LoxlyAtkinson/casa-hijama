# Content studio progress

- 2026-11-28: Added isolated modules for versioned draft/save/publish/reset/rollback, authenticated preview helper, editor UI and CSS.
- Isolated MySQL `server/tests/content-cms.mjs` passed draft isolation, revision conflicts, publish, immediate legacy edit history, reset and rollback.
- Shared app integration was completed by the parent agent in `db.mjs`, `admin-api.mjs`, `admin.js` and `main.js`.
- `scripts/verify-content-cms.mjs` passed in an isolated MySQL database and real Chromium at 1280×850 and 390×844: superadmin and staff entry, saved draft isolation, private Home and Shop preview, publish, rollback, unsigned preview fallback, and mobile no-overflow. `evidence/browser-log.json` records actions; inspected viewport screenshots include `staff-editor-desktop.png`, `draft-desktop.png`, `draft-shop-desktop.png`, `draft-shop-intro-desktop.png`, `published-desktop.png`, `published-shop-intro-desktop.png`, `rolled-back-desktop.png`, `rolled-back-shop-intro-desktop.png`, `editor-mobile.png` and `unsigned-preview-mobile.png`. The earlier sticky-nav full-page artifact was replaced by viewport capture.
- Publish and rollback now write durable `admin_audit_events` in the same transaction; isolated MySQL test verified both audit actions.
- C1-C6 have strong isolated evidence for the tested paths, but all public content fields, keyboard/dark/reduced-motion and final independent review remain. C7 and CMS-06 remain open; no production pass is claimed.
