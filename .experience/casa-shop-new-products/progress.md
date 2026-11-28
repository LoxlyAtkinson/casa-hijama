# Commerce CMS progress

Builder: `/root/commerce_cms`. Source: `src/shop.js`. Frozen criteria: `contract-and-section-map.md`.

- Baseline: existing six fixed bands covered 30 IDs; an active product created in CMS outside those IDs was absent in the default shop view. `stock_quantity=0` still rendered an enabled add control even though quote rejected it.
- Change: render existing bands from current active products, then a New to Casa band for other active products; treat zero quantity as unavailable and cap in-session bag adds to server stock.
- Build: `npm run build` passed twice on 2026-11-28. Local `/products` showed 6 bands, 30 cards and a working existing-product bag journey.
- Isolated browser fixture at `127.0.0.1:4181/products` showed seven bands and 31 cards, including "New to Casa" and "Fixture Wellness Oil". The zero-stock Indian Costus add button was disabled. Clicking the new item three times left bag count at 2 and announced its stock cap. The bag displayed the new item and quantity 2. This is browser interaction evidence for desktop behavior with a mocked catalogue, not a live CMS save or persisted product.
- Visual capture of the fixture returned a blank beige frame despite a populated accessibility tree and computed DOM geometry; narrow viewport and independent review remain unverified.
- Next: use a browser surface that captures the fixture correctly, verify narrow layout and full CMS save-to-shop flow in an isolated database, then seek fresh independent review. Keep status PARTIAL until these gates pass.
