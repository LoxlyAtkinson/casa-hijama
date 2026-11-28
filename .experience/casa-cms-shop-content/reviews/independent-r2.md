# Independent Shop content CMS review — R2

Reviewer: `/root/shop_content_blind_review`, separate from the Shop CMS builder. Date: 2026-11-29. Active contract: `../contract-and-section-map.md`; progress: `../progress.md`. Raw machine record: `independent-r2.json`. The review uses the builder's browser trace and screenshots, independently inspected against current source and the frozen contract. It is procedurally independent, but the reviewer did not personally operate that captured browser and shares the same filesystem.

## Outcome and scoped verdict

Staff can save and privately preview the Shop opening copy and approved image, publish it for unsigned visitors, and restore the prior version; the visible Shop recovers from content and media request failures. **PASS for the Shop opening content slice C1–C5 at the bound local build.** This does **not** complete the parent CMS C9, C11 or C12; the other page fields, full-site journey and production smoke remain open.

## R1 findings and independent checks

1. **[FACT] Unsigned published render fixed.** The R2 harness creates `publicContext` separately from the Staff context before opening `/products`, asserts empty cookies before and after publish, then records `shop-published-1280.png` with the edited headline and approved Studio image. The public `/api/site-content` response is also checked. R1's authenticated-public evidence gap is closed.
2. **[FACT] Build and source bindings match.** All 14 browser observations use source SHA256 `b00362def2fd9c185df163094bd227ce18b15736621690d8e2020ec2314b6109`, matching the current 10-file aggregate in the harness. Their `dist/index.html` SHA256 `c2f35b806f141ec162880842af6ce8bed4d5b00130f69c0b82107bc964f6fac2` matches the current build. The harness also rechecks both at run end. R1's bundle drift is closed for this local build.
3. **[FACT] Failure fallback captured.** While custom content is published, the harness returns 503 for `/api/site-content` and checks that the source Shop hero, link and controls remain visible at 390 px (`shop-api-failure-390.png`). A published CMS-uploaded image is then made to return 404; the page switches to the approved built-in Shop image and its accurate alt (`shop-media-failure-390.png`). Those two screenshots are byte-identical because both final visible fallback states use the same source hero. R1's uncaptured failure paths are closed.
4. **[FACT] Phone section transition captured.** `shop-journey-spotlight-390.png` shows the ordered three steps ending above the next spotlight heading, while `shop-catalogue-draft-390.png` shows the spotlight-to-catalogue transition, safety note and search start. R1's adjacency gap is closed. Fixed WhatsApp and bag actions occupy the lower right in these captures; they do not cover the three step labels or catalogue heading, and the page continues to scroll.

I also inspected the 390 px editor, private hero, catalogue, unsigned-preview and fallback captures, plus the 1280 px edited/public/restored hero captures. The 390 px editor fields, Casa palette, styled headline hierarchy and banner are readable; no blank or clipped required capture was found. The source mapping remains closed to approved built-in or validated uploaded media and uses text content for editable copy. The retained browser trace records keyboard save, publish and restore, 390/1280 fit, reduced-motion context, and no page errors.

## Criterion and gate verdict

| Frozen item | R2 |
|---|---|
| C1 Shop hero draft, image/alt, link and private banner | PASS |
| C2 Ordered journey and catalogue headings | PASS |
| C3 Public publish and rollback | PASS |
| C4 Private draft and unsigned preview recovery | PASS |
| C5 Phone/desktop, keyboard, reduced motion and failure fallback | PASS |

Coverage, composition, behaviour, evidence, independence, repair loop and scoped completion are **PASS** for this Shop opening slice. `python scripts/check-experience-acceptance.py .experience/casa-cms-shop-content/reviews/independent-r2.json` returned **“Acceptance record validated”**. The checker verifies record integrity, not the truth of screenshots or production readiness; this report supplies the independent visual/source judgment.

## Remaining work outside this verdict

Keep R1 and R2 raw records. Complete the parent C9 field inventory across Home, Treatments, More information, footer and Shop spotlight; then obtain whole-site C11/C12 review and the authorized production smoke at its eventual final revision. Any later change to the Shop-relevant source or bundle invalidates this local-build evidence for final acceptance.
