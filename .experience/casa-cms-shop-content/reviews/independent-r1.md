# Independent Shop content CMS review — R1

Reviewer: `/root/shop_content_blind_review`, separate from the Shop slice builder. Review date: 2026-11-29. Active contract: `../contract-and-section-map.md`; progress: `../progress.md`. Source review was read only. This reviewer did not operate the original browser run, and shared filesystem changes during review limit runtime blinding.

## Outcome anchor and verdict

The staff member can save Shop opening copy and an approved image, inspect a private draft, publish it, and restore the prior version; a visitor should then see the intended public version. **PARTIAL** for this Shop opening slice. Full parent C9/C11/C12 remain open. This is not a final machine acceptance record and no completion checker was invoked.

## Raw findings

1. **[P1, FACT] Published visitor evidence is authenticated.** In `scripts/verify-cms-shop-content.mjs`, `admin`, `live`, and `preview` are created from the same `context`; the Staff sign-in occurs before `live = await context.newPage()`. Playwright shares cookies within a context. Therefore `shop-published-1280.png` and its log entry do not prove the stated *unsigned* visitor outcome. The `/api/site-content` fetch independently verifies the public API value, and source wiring loads that API on `/products`, but an unauthenticated browser render of the edited version remains unobserved. The separate `publicContext` is created only after rollback and tests unsigned preview fallback. **C3 unverified at browser level.** Recapture published Shop in a new unauthenticated context before rollback, assert no admin session, inspect hero and image, and log/capture it.
2. **[P1, FACT] Captured build is no longer current.** All 11 browser observations bind `buildSha256 = 444b1afb4d58da27c41e84ac2c264300a0e232e708622b70a35ce952bc95426a`, calculated from `dist/index.html`. During this review, current `dist/index.html` hashed to `2a7fd3841864446ebb840a0abdf3120ccea18edf09d06040bd91729427ec4257`. The aggregate source hash still matched `a86262d4663f1a4e5a2d96d943d6f8f19914fedc69b516454c918417c65880eb`, and HEAD matched `fd808e69a97d8a6e252bdc0e24c889c0cd69779b`, but the deployed bundle could differ because concurrent checkout work changed it. **Final-build evidence gate unverified.** Rebuild after shared source freezes and rerun the complete Shop browser journey with new hashes.
3. **[P2, FACT] A current-bundle failure path is not exercised.** The script checks an unsigned preview denial, but does not simulate `/api/site-content` failure or a missing uploaded image. `src/main.js` retains source copy on rejected content load, and `src/expanded-content.js` falls back for failed uploaded images, which is plausible source-level recovery. The affected visible recovery states and current bundle have no captured browser observation. **C5 failure fallback unverified.** Add bounded read-only browser checks for content API failure and missing uploaded media after the final rebuild.
4. **[P2, FACT] Screenshot coverage of the phone journey is incomplete.** `shop-journey-draft-390.png` shows the heading and three step titles/descriptions, but not its transition into the next spotlight section. The script's phone observation says the next Shop section remains coherent without a capture of it. `shop-catalogue-draft-390.png` shows the spotlight-to-catalogue transition and the safety note, which partially closes this. **Composition is provisionally acceptable, not fully proved for journey-to-spotlight.** Capture that transition in the final run if claiming C11 composition.

## Verified within the captured revision

- **[FACT]** The 17 Shop fields are registered in `shared/content-fields.mjs`, included in the Shop fieldset, and applied via closed selectors to hero, three ordered journey steps, and catalogue heading. The original product search, category controls, safety note, and product data path remain outside this copy patch.
- **[FACT]** The script checks draft isolation against the public API before publish, private preview banner, approved built-in image path and alt, edited link text, ordered journey text, keyboard save/publish/restore, rollback to prior words/image/alt, unsigned preview denial, 390/1280 width fit, reduced-motion context, and zero page errors. These assertions and 11 screenshots are in the retained evidence. The public API check is stronger than the authenticated published screenshot for content state, while still not a full visitor render.
- **[FACT]** I inspected `shop-fields-1280.png`, both hero captures, phone journey/catalogue captures, published/restored desktop captures, and unsigned-preview phone capture. They are nonblank, readable, use Casa colours, show coherent styled headlines, and the unsigned preview clearly labels published content. The built-in approved Studio image is visibly different from the original Shop image; restored capture returns to the original image.

## Criterion and gate status

| Item | R1 status | Reason |
|---|---|---|
| C1 | PASS at captured revision | Draft editor, private banner, image/alt and link are source wired and observed. |
| C2 | PASS at captured revision | Three ordered steps and catalogue headline are observed at phone and desktop. |
| C3 | PARTIAL | Public API and rollback are checked; published browser page used Staff cookies. |
| C4 | PASS at captured revision | Separate unauthenticated context shows published words and denial banner. |
| C5 | PARTIAL | 390/1280 and keyboard/reduced motion checked; API/media failure and current bundle unverified. |
| Coverage/composition | PARTIAL | Scoped sections mapped; journey-to-spotlight phone transition not captured. |
| Behaviour/evidence | PARTIAL | Auth-context mistake and stale build bind prevent final acceptance. |
| Independence/repair/completion | PARTIAL | Independent raw R1 retained; builder must repair and obtain fresh review. |

## Directive and stop conditions

Fix the unsigned-public test context, finish concurrent source/build changes, rerun the complete affected Shop journey, inspect fresh phone/desktop captures including relevant recovery states, then request a fresh independent review. Do not call this slice final while the logged build hash differs from the candidate bundle or the unsigned published render remains unobserved. Preserve this R1 unchanged as the raw finding record.
