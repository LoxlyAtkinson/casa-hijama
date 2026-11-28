# Casa commerce and booking CMS progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 on branch `codex/commerce-cms` from `bb5f007`.

Current state: MySQL schema, safe product seed, order requests with server pricing, one-time admin setup, protected staff CMS, and live pending appointment requests are implemented on `codex/commerce-cms`. Backend commits `c41f52b` and `1ac3889`; frontend commits `1e1d185` and `45a3d9d`. The branch is public on GitHub, but production `main` is unchanged. Local build and 25 API integration checks pass. Direct browser checks verify 30 products, server quote, 16 available times, order and booking persistence, dark/reduced motion, keyboard, and offline fallback/recovery at 1440/390.

Chosen no-new-monthly-fee direction: retain the Casa front end and GoDaddy plan; add MySQL-backed CMS/order/booking to the existing Node app. Orders use staff-confirmed payment links, not immediate card capture. Shopify requires a paid plan; WooCommerce core is free but would require a PHP/WordPress stack and alter the hosting architecture.

Independent raw reviews: `reviews/commerce-r1-raw.json` failed for missing pre-submit server quote and booking label, both repaired; `reviews/commerce-r2-raw.json` browser verified the repaired journeys and found terminal rejected appointments expose invalid status controls. Parent is repairing the admin control in `src/admin.js` and `src/admin.css`. Blank CMS thumbnails were screenshot timing; recapture after image decode shows images. A GoDaddy preview remains unverified and production stays untouched.

User has prioritized booking design. `booking-bar.md` records the Cal.diy-inspired interaction bar; booking UI refinement is in progress. Cal.diy v6.2.0 is in its local folder with the damaged old checkout preserved as a sibling backup. Medusa is cloned at `D:/Projects/Loxly - Resources/Git-repos/Self-Hosted Business Apps/medusa` for later shop evaluation. Archify workflow passed validation, delivery, and browser checks in `.archify/workflow-casa-commerce-20261128-054939/`.

Exact resume step: finish booking UI and terminal-status repair, rebuild, recapture all affected browser states, obtain a fresh independent raw verdict, run `python scripts/check-experience-acceptance.py <verdict>`, regenerate release ZIP, and verify a read-only GoDaddy preview before production publish. GoDaddy preview and production share database settings; never run mutation tests there.
