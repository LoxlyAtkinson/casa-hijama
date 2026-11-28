# Casa commerce and booking CMS progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 on branch `codex/commerce-cms` from `bb5f007`.

Current state: source audits complete. Casa has a static 30-product catalog, browser-local enquiry bag, and WhatsApp appointment request. Smart AI's reusable booking pattern is server-generated slots, pending reservation, collision guard, and staff approval. GoDaddy's published Node app includes managed MySQL and injects `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` per its official hosting skill. No new production feature has been deployed.

Chosen no-new-monthly-fee direction: retain the Casa front end and GoDaddy plan; add MySQL-backed CMS/order/booking to the existing Node app. Orders use staff-confirmed payment links, not immediate card capture. Shopify requires a paid plan; WooCommerce core is free but would require a PHP/WordPress stack and alter the hosting architecture.

Open work: implement API/schema, admin UI, public flows, local MySQL tests, browser evidence, independent review, preview deploy and production activation. Exact resume step: read `api-contract.md` and finish implementation while preserving existing public routes.
