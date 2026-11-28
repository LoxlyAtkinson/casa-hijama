# Independent Shop content CMS review — R3

Reviewer: `/root/shop_content_blind_review`. Date: 2026-11-29. Active frozen contract: `../contract-and-section-map.md`; active progress: `../progress.md`. Prior raw findings remain in `independent-r1.md` and `independent-r2.md`. Machine record: `independent-r3.json`. This is a focused, independent recheck after the shared checkout dark-mode stylesheet rebuild. The reviewer inspected the captured browser evidence and source binding, but did not personally run the builder's browser harness. The filesystem is shared, so later edits invalidate this result.

## Outcome and verdict

Staff can edit, save, privately preview, publish and restore the Shop opening content and approved image; unsigned visitors see the published copy; the page displays a usable built-in fallback for public content and uploaded-media failures. **PASS for the bounded Shop opening CMS slice C1–C5 at the current local build.** This does not complete parent C9, C11 or C12 or prove production deployment.

## Recheck facts

- The 14 R3 browser observations all report PASS and cover 390/1280 px, reduced motion, Staff editor, private draft, ordered journey, spotlight transition, catalogue safety note, cookie-free public publish, keyboard rollback, unsigned-preview denial, content API 503 and uploaded image 404. The harness asserts empty public-context cookies and source/build stability at its end. This closes the prior authenticated-public defect.
- The logged and current 10-file source aggregate are both `42294e71da6cf12a95d6d2d5d251b8add9ebc0f0925de12b1e2a68da02572e7b`. The logged and current `dist/index.html` SHA256 are both `a536878eb550c222ba97650381342ff2af67369970a968cd3b2a3efd9fcbc393`. Git HEAD is `fd808e69a97d8a6e252bdc0e24c889c0cd69779b`; the changed source is uncommitted, so the aggregate hash is the operative binding.
- The nine key screenshots compared with R2 are byte-identical, consistent with a dark-mode stylesheet repair leaving the captured light Shop states unchanged. I re-inspected the 390 px private hero and journey-to-spotlight and 1280 px unsigned published hero, and retained R2's inspection of the remaining same-byte captures. The Shop image and headlines are visible, the private banner is clear, and the ordered transition remains coherent. The fixed WhatsApp and bag controls overlap some lower viewport copy while scrolling, but do not block the reviewed heading, step or catalogue actions.
- The source still applies CMS fields through closed selectors and approved media references. Product facts, stock and checkout remain outside this content slice. The 503 and 404 capture assertions establish source-copy and approved-image recovery at the current build.

## Frozen criteria and gates

| Item | R3 verdict |
|---|---|
| C1 Draft hero words, approved media/alt, link and preview | PASS |
| C2 Ordered three-step journey and catalogue heading | PASS |
| C3 Cookie-free public publish and rollback | PASS |
| C4 Private draft and unsigned-preview recovery | PASS |
| C5 Phone/desktop layout, keyboard, reduced motion and failure fallback | PASS |

Coverage, composition, behaviour, evidence, independence, repair loop and scoped completion are PASS at this bound local build. `python scripts/check-experience-acceptance.py .experience/casa-cms-shop-content/reviews/independent-r3.json` returned `Acceptance record validated.` The checker validates record integrity; the visual/source judgment above is independent of that mechanical result.

## Remaining parent work

The parent C9 still needs Home, Treatments, More information, footer and Shop spotlight editorial fields. Parent C11/C12 need whole-journey review and final production smoke. The R3 pass is invalidated if Shop-relevant source or the build changes again; recapture and re-review at the eventual release revision.
