# Independent content conditional review — r2

Reviewer: `/root/content_conditional_blind`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: `.experience/casa-content-conditional/contract-and-section-map.md` C1–C6 and closure of `.experience/casa-content-conditional/reviews/independent-r1.md`. This is read-only source and rendered-evidence judgment; I did not rerun the builder's tests. The reviewer shares the builder's filesystem/runtime, which limits procedural blinding.

## PM Filter

The client needs to manage page images without a developer while preserving every published and historical reference. A quota recovery action is useful only if staff can safely identify an unused image, remove it, and continue uploading.

## Outcome Anchor

Staff can delete an unused uploaded image from the editor, see space reclaimed, and upload its replacement; attempts to delete an image used by saved content are refused without breaking the public page.

## Verdict

**PARTIAL** for the scoped C1–C6 increment. The tested unused-image deletion and replacement path is supported by browser, database and source evidence. The original r1 quota capture inconsistency and absence of any client deletion control are closed for that path. Full C9/C11/C12 and the all-images-referenced quota case remain open.

## What You Got Right

- **FACT:** `server/tests/media-deletion.mjs` covers references from a saved draft, historical version, site setting and product, then checks that an unused image is deleted with `MEDIA_DELETED` audit evidence. `deleteUnusedMedia` also locks the library quota and relevant content rows, refuses unreadable saved JSON, and returns explicit 404/409 errors.
- **FACT:** `server/admin-api.mjs` places the DELETE route behind session and CSRF checks. `scripts/verify-content-conditional.mjs` additionally observes anonymous 401 and authenticated missing-CSRF 403, then confirms the removed URL returns 404.
- **FACT:** I inspected `unused-deleted-1280.png`, `referenced-delete-denied-1280.png`, `upload-quota-1280.png` and `quota-recovered-1280.png`. The editor now has visible Delete actions; the deletion and refusal messages are legible beside the library, unsaved text remains in the editor, and the replacement image appears after the quota failure. The quota screenshot now shows many fixture cards rather than the previous three-image list.
- **FACT:** The browser harness reloads the editor after filling the isolated library, asserts `250 saved images` before rejection, `249` after deleting an unused fixture, and `250` after uploading a replacement. It checks the original search text and unsaved title survive an earlier deletion. These checks correct the stale-editor fixture behind r1's contradictory capture.
- **FACT:** At this review the current `dist/index.html` hash is `3cc56247aea85c29ab8545fc83d1228fc18b29406f372f294c49055b82151c41`, matching the new browser log. The `src/content-editor.js` source hash also matches. This closes r1's changed-build mismatch for this local state.

## What Is Wrong / Unproven

1. **P2 — all-referenced library has no client-operable recovery. FACT:** The server deliberately refuses deletion if an image appears in any saved historical version. With 250 historically referenced images, no image can be removed using this control. **INFERENCE:** the client would need an explicit retention/capacity decision or technical intervention, so the broad “without developer help” CMS goal is not fully met at that boundary. Do not weaken historical safety to hide the cap.
2. **P2 — 250 count is browser-asserted but not in the quota screenshot crop. FACT:** `upload-quota-1280.png` shows the full-library message and repeated fixture cards, while the saved-image count is below the 850px capture. The test checks `250` after reload; the screenshot alone cannot prove the exact count. This no longer contradicts the UI as in r1, but a capture with count and error together would strengthen visual provenance.
3. **P2 — deletion accessibility and phone recovery are not yet exercised. FACT:** The new Delete control has a specific accessible name and focus styling in source. The browser test clicks it by pointer and records only 1280px deletion/quota states; it does not test keyboard focus after the removed button disappears or the 390px editor recovery layout. Parent C11 remains open.
4. **P2 — final committed/production revision is unverified. FACT:** The evidence matches the current local build, but the implementation is uncommitted at review time (`HEAD 3b993d3`). The browser fixture uses disposable MySQL and no production data. A later build, merge or deployment requires new revision-bound checks.
5. **P2 — remaining r1 scope gaps persist. FACT:** The live Home title was not directly compared with its unsaved draft, and broad Home/Shop content, API loading/failure, dark-mode, and end-to-end keyboard journeys are outside these captures. These are parent C9/C11/C12 gaps, not an observed regression in the image path.

## Directive

Keep the guarded deletion and explicit library feedback. Record a retention/capacity policy for the all-referenced case, capture the count with the quota message if claiming visual proof of exactly 250, and verify keyboard/phone deletion recovery on the final integrated build. Preserve both r1 and r2 reports.

## Skills / Thinking Required

Use the active content contract and mandatory experience acceptance method. Keep the distinction between safe server reference protection, the tested unused-image path, and the wider client-operated content outcome.

## Evidence Required

For full C9/C11 acceptance: a final revision-bound 390/1280 editor journey, keyboard deletion and focus recovery, meaningful quota state with count and next action, a documented all-referenced storage decision, and the parent page/content/failure-state checks. Production proof remains separate.

## Stop Conditions

Do not claim the full CMS goal complete from this increment. The safe unused-image deletion path is demonstrated; all-referenced quota, parent experience gates and production verification are still unresolved.
