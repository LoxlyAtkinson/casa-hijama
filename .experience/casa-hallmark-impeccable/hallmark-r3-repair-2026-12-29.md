# Hallmark / Impeccable live audit repair, 2026-12-29

## Outcome and scope

User can read the Home second hero and Shop opening at phone widths without decorative all-caps prefixes, and Staff can still edit each supporting sentence and body independently in Website content. User can inspect a new original Hijama + massage image before any site placement. Existing live release remains `a1149bd`; this repair is local pending a separately authorized release.

## Source and journey

- Source: `index.html` is the pre-rendered first Home frame, reused by `src/main.js`; `src/shop.js` builds the Shop opening. `src/expanded-content.js` hydrates CMS values from `shared/content-fields.mjs`. We changed both Home copies after a browser test exposed the pre-rendered mismatch.
- Archify: `.archify/workflow-hallmark-hero-copy-20261229/candidate.json` delivered and validated 9/9, receipt `451dad36-09d9-4046-9c2e-1ccf5e021ad3`.
- Better Layout: heading precedes supporting prose, shared alignment unchanged, no new row. Better Interface: CMS fields remain reachable and separately visible, original content field keys retained.

## Prior raw findings

- Hallmark live R3: `.experience/casa-hallmark-impeccable/reviews/hallmark-live-r3-2026-12-29.md`, one minor decorative-label finding. Keep this raw finding intact.
- Impeccable live R3: `.experience/casa-hallmark-impeccable/reviews/impeccable-live-r3-2026-12-29.md`, score 15/20, no new confirmed P0–P3 in public sample. Authenticated CMS and physical phone remain outside that audit's verified scope.
- Secondary live Hallmark/Impeccable R3: root project `.experience/casa-hallmark-impeccable/reviews/secondary-hallmark-impeccable-r3-2026-12-29.md`, confirmed P3 inactive booking calendar and form shown beneath the unavailable state. The separate R4/R5/R6 reviews preserved the original finding and verified the repair locally in `.experience/casa-hallmark-impeccable/reviews/secondary-booking-recheck-r6-2026-12-29.md` (root project). Missing treatment/therapist configuration is a business setup gap, not a calendar styling defect.

## Repair and proof

- Moved `home_hero_second_eyebrow` and `shop_hero_eyebrow` under their headings as first sentences within supporting paragraphs. Changed CMS labels and defaults but preserved persisted keys. Exact legacy all-caps defaults normalize at render; custom Staff copy is preserved.
- Built via `npm run build` (passed). Changed-file Impeccable detector returned `[]` using the project-installed command. Browser harness on local built preview checked Home and Shop at 320, 390 and 1440 widths: published legacy copy and private draft copy resolved to expected separate spans; headings precede supporting prose and no horizontal overflow in all 12 cases. It used mocked content endpoints and is not proof of authenticated live CMS save/publish.
- The older `npm run verify:experience` harness expects a running server with product API data at port 4173. It initially failed connection without that server; with Vite preview it passed desktop Home and Treatments, then stopped at `Catalog missing products` because static Vite preview has no product API. This is an environment/fixture limit for that test, not a passed catalogue check. The separate live audit observed 30 products.
- Images reviewed at `.experience/casa-hallmark-impeccable/hero-copy-home-320.png` and `hero-copy-shop-320.png`. The 320 Shop CTA is below the first fold but remains reachable by scrolling.
- Generated original Hijama + massage editorial WebP at `public/assets/hijama-massage-editorial.webp` (107,248 bytes). The selected second variation visibly shows both cupping and massage. It is used by the dynamically inserted combined treatment card only when reviewed service facts include that service; no service was invented or published.
- Combined-service card crop was independently checked at 320/390 in light/dark; image shows cups and therapist hands, card link resolves, no overflow. Impeccable R5 found the first alt text called the image an illustration; it now describes the pictured therapist, client and two glass vessels. Separate R6 render check confirmed the corrected alt. Reports: `.experience/casa-hallmark-impeccable/reviews/impeccable-combined-card-local-r5-2026-12-29.md` and `impeccable-combined-card-alt-r6-2026-12-29.md` in this worktree.
- Booking unavailable state now hides the inert form/calendar, provides WhatsApp contact and a retry only on failed loading; configured booking retains treatment-first form. The first compact layout exposed excess blank space and then a detached mobile close button; each was separately repaired and independently rechecked. R6 rendered 320/390 states show a compact dialog, attached 44×44 close target, keyboard and Escape access, and no overflow. Browser harness passed four mocked cases including configured booking and retry. Real booking remains untested because production services are not configured.
- Final `npm run build` and `git diff --check` passed. Changed-file Impeccable detector still reports two warning snippets from the old decorative `.cup-illustration i` shape in `src/styles.css`; these are vessel drawing borders, not a rounded card accent, and that motif is hidden when treatment photos render. The booking status side-border warning was removed.

## Next action and remaining limits

The confirmed public audit findings are fixed and independently rechecked locally. Commit only reviewed source, Archify source, this report and selected image; do not stage local tool installation or evidence captures. Any GitHub/GoDaddy push, preview import and production publish of this new repair needs an exact new owner approval. Authenticated CMS, real booking with configured services, and physical-device performance remain unverified. No business hours or services were invented.
