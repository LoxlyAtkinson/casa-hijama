# Casa business facts and live catalogue acceptance contract

Parent: `../casa-cms-buildout/contract-and-section-map.md` C7, C9, C11 and C12. This is the first implementation slice from `../casa-cms-buildout/content-field-inventory-next.md`. It is a frozen target for implementation, not a current pass claim.

Actors: authenticated Staff and Super Admin on `/admin`; unsigned visitors on `/`, `/cupping-therapy`, `/more-information`, `/products`, booking entry and the shared header/footer. Current locale is English. Verify 390 × 844 and 1280 × 850 CSS px, keyboard, light/dark, reduced motion, loading and failure states. Preserve Casa colours, scroll/3D/film behavior, all page routes, booking and WhatsApp journeys, the passed Shop opening CMS slice, product/cart/checkout controls, and fixed medical, consent, payment and policy safety wording.

## Numbered acceptance criteria

C1 Staff can edit and save one structured public business profile: address components, a public call/WhatsApp number with validated display and dial targets, and a derived map destination. The CMS shows the pending and saved values, validation errors, and an audit/history path. The phone link and map target are generated from validated values; staff cannot publish arbitrary URL schemes, markup or malformed numbers. An intentionally separate WhatsApp number is allowed only as an explicitly labelled setting so its relationship to the public call number is clear.

C2 A saved business-profile change appears consistently in the shared header contact action, footer, Home visit section and map fallback/iframe, booking contact action, and More information location/booking answers after reload. No route displays an old address or phone beside a new link. A failed save leaves the last valid public profile intact; a correction or rollback restores one consistent profile across all occurrences. Editorial content version rollback must not silently revert newer operational contact facts.

C3 Home's featured-product teaser uses current active CMS catalogue records, including approved image/name/price and availability, rather than `products.json` seeds. A product edit, deactivation, stock change or image change in the CMS is reflected after public reload. Links open the corresponding current product or Shop context; the teaser never advertises an inactive, unavailable or stale product as available. If the catalogue is empty or temporarily unavailable, Home keeps a truthful, usable Shop/WhatsApp next step without a stale product claim.

C4 Shop hero product and collection counts are calculated from the current active public catalogue and its nonempty categories; they update after product create/edit/deactivation and never remain fixed at `30`/`07` when facts differ. In a loading/error state, the page does not present stale numeric claims as live facts.

C5 The Shop spotlight's image, name, price, availability, details action and any product-specific sentence all refer to the same current active catalogue product. A staff-controlled featured choice is permitted only when eligible; if it becomes inactive, unavailable or absent, a deterministic eligible fallback is selected or the spotlight is hidden with a coherent journey-to-catalogue transition. Updating the product cannot leave a mismatched static sentence, caption or destination. Product and checkout state remain owned by C7/C8, not by a free-form content field.

C6 A complete Staff edit → save feedback → unsigned page reload journey and visitor recovery from empty/catalogue failure are observed at phone and desktop widths. Phone/header/footer/visit/FAQ links work by keyboard; map fallback and Shop spotlight controls retain accessible names and focus. Reduced-motion and dark-mode states remain readable. The independently judged evidence records route, state, measured viewport, timestamp, source/build hash, action, expected/actual result and screenshot; any repair invalidates affected evidence and requires recapture.

## Section and control map

| Surface/control | Purpose and narrative position | Neighbour, state and motion treatment |
|---|---|---|
| Admin business profile | Save one contact/location truth | A bounded form in Site settings with phone/address validation, explicit saved/error feedback and audit/history; static form so state is readable. |
| Shared header | Entry to booking and contact | Primary navigation/booking stay intact; contact action uses the saved number and remains usable in desktop/mobile menu without crowding or unexpected motion. |
| Shared footer | Final contact and appointment action | Address, call/email and map action agree with the profile after all page sections; static and keyboard readable. |
| Home visit and map | Locate the Athlone studio after booking/team sections | Address, external directions link, embedded map query and map fallback derive from the same profile; retain an accessible fallback if the iframe fails or is blocked. |
| Booking contact | Offer a direct conversation beside the request form/dialog | Call/WhatsApp target uses the same saved contact setting; booking options, consent and confirmation language stay under booking ownership. |
| More information FAQ | Answer where to visit and how to contact Casa | Location and booking answers use current business facts without turning all FAQ prose into uncontrolled facts; accordion order and keyboard behavior remain. |
| Home product teaser | Bridge treatment story to Shop | After pricing and before team, feature current eligible products or a neutral Shop action; images/names/price follow catalogue truth with quiet static fallback. |
| Shop hero counters | Give scale before the collection journey | Show derived active product/category counts only when known; retain hero composition and scroll cue. |
| Shop spotlight | Move from three-step journey into catalogue | Feature one eligible live product or remove the section cleanly; CTA, caption, image, price and body agree, with image failure and unavailable-product recovery. |
| Product detail, bag, checkout, safety note | Carry visitor toward a request/payment review | Existing C7/C8 controls and fixed health/payment safety language remain semantically intact; no independent editorial value may override stock or payment truth. |

## Change and evidence checklist

1. Inspect current settings, public catalogue, product selection and every hardcoded contact/location occurrence; capture a baseline on an isolated database.
2. Implement validated business profile and wire every mapped surface to that single saved record; preserve an audit/rollback route and prevent a content version from restoring stale operational facts.
3. Replace Home seed teaser and Shop static counts/spotlight facts with active catalogue data, including absent/failed/changed-product states.
4. Run isolated DB/API tests for validation, synchronization, product eligibility and fallback, then browser journeys at both viewports including keyboard, dark/reduced-motion and error recovery. Capture adjacent Home/Shop section transitions, not isolated cards.
5. Freeze the final source/build, obtain a fresh independent raw review and judge-authored record, then retain all failed attempts and exact next work in `progress.md`. Production acceptance remains a separate parent C12 gate.

Current facts that motivate this slice: `src/main.js:39,59,63,72` repeats address/phone/map literals; `src/main.js:56` builds Home teaser from imported `products.json`; `src/shop.js:52` prints fixed `30`/`07` counters, and `src/shop.js:54,310-318` mixes a seeded hero product with later catalogue-driven text. `server/public-api.mjs:98-107` already exposes active product records and reserved-stock-adjusted availability, while `server/admin-api.mjs` owns product updates. These source observations define the baseline; they are not proof of a passing future implementation.
