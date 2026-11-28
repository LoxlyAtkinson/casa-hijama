# Independent content conditional review — r1

Reviewer: `/root/content_conditional_blind`
Date: 2026-11-28 (Africa/Johannesburg)
Scope: `.experience/casa-content-conditional/contract-and-section-map.md` C1–C5, in the context of the parent CMS C9/C11/C12 contract. This is a source and captured-render review, not an independent rerun of the browser harness. The reviewer shares the builder's filesystem and runtime; this limits procedural blinding.

## PM Filter

The user outcome is a client-operable editor: staff should find media, save and publish the intended page version, and recover from upload or image failures without confusing public content. The visible missing-image and full-library states affect that outcome.

## Outcome Anchor

The client can choose an uploaded Treatment image, see it in a private preview, publish it to desktop and phone, and receive clear feedback when searching or uploading fails.

## Verdict

**PARTIAL** for this scoped increment. C1, C3 and the tested C5 phone fallback have strong supporting evidence. C2 and C4 have narrower evidence. The parent C9/C11/C12 goal is not accepted by this report.

## What You Got Right

- **FACT:** `scripts/verify-content-conditional.mjs` records ten isolated browser states at actual 1280×850 and 390×844 CSS viewports, with disposable MySQL, reduced motion, per-state screenshots and source/build hashes. The log reports zero page errors and a clean exit.
- **FACT:** I inspected `search-empty-1280.png` and `search-one-1280.png`. Search visibly narrows the library and the no-match text appears in context beside the page editor. `src/content-editor.js` filters again after a new upload, preventing a stale search display.
- **FACT:** I inspected `treatment-preview-1280.png`, `treatment-live-1280.png`, and `treatment-live-390.png`. The private-preview banner distinguishes the draft from live; the image, title, copy and booking action align, remain readable, and fit the phone viewport. The hero image source/alt checks in the harness match the uploaded media path and description.
- **FACT:** `upload-rejected-1280.png` shows a clear accepted-format message, and `treatment-fallback-390.png` shows the built-in studio image with relevant alt text and a usable booking action after an uploaded image body was corrupted. The harness uses a fresh browser context, so immutable image caching does not hide the failure.

## What Is Wrong / Unproven

1. **P2 — quota-state visual proof is internally inconsistent. FACT:** `upload-quota-1280.png` says the media library is full while its list/count visibly contains only three images. The harness filled the disposable `site_media` table directly to 250 rows after the editor loaded and did not reload it. The server's quota rejection is supported, but this capture cannot establish that a real staff member sees a coherent full-library state after ordinary uploads. **INFERENCE:** the mismatch comes from the fixture, not from an observed production bug. Reproduce the full state through a refreshed editor or explicitly bind the test to server quota only.
2. **P2 — no client-operable recovery at the cap. FACT:** The full-library message directs staff to ask a site administrator to increase capacity. The current editor has no archive, delete, or capacity control. **INFERENCE:** once the 250-item/80 MB cap is reached in ordinary use, the client cannot add another image without developer/hosting intervention. This matters to the goal's “without developer help” promise. Define a safe archival/storage workflow or an explicit supported operator path before broad C9 acceptance.
3. **P2 — final-revision evidence is stale. FACT:** The captured log binds `dist/index.html` SHA-256 `f9802c2f2f89568d06cc40e21d96650f15513a64cd60cb8ea17e0e5ec78cb8bc`; at review time the current combined build is `074130d79caaa2847a8bde5040220f5a0ffaca73abb41bb57aec0d7e23eebe91`. The reviewed `content-editor.js` and `expanded-content.js` hashes still match the log, but the parent changed `src/admin.js` afterward. A final combined-revision browser run is needed for the full CMS claim.
4. **P2 — coverage remains narrower than parent C11. FACT:** Error and search captures are desktop only; fallback is phone only. The harness types in a focused search field but does not traverse save/preview/publish/rollback or recovery by keyboard. It does not exercise dark mode, loading/error API paths, or the wider Home/Shop information sections. These are open parent gates, not failures of the tested image path.
5. **P2 — unpublished Home text is not directly compared to live Home. FACT:** `unsaved-upload-1280.png` proves the edited title remains in the form and Publish is disabled after upload. The harness later saves the draft but does not capture/read the live Home title before publication. Source version separation supports the intended behavior; browser evidence for that exact title is still indirect.

## Directive

Keep the successful search, Treatment image, and fallback implementation. Make the full-library capture coherent, give staff a clear supported path when storage is full, and rerun the affected admin journey on the final combined revision. Broader C9/C11/C12 acceptance needs the other page and accessibility states in the parent contract.

## Skills / Thinking Required

Use the existing content CMS contract and experience acceptance method. Judge the actual staff outcome and rendered captures; do not promote a passing database assertion to a complete visual pass.

## Evidence Required

For closure: refreshed 390/1280 editor captures after quota is reached by the supported workflow, an observed recovery action or documented capacity operation, keyboard journey through the relevant controls, and a revision-bound browser log from the final source/build. Preserve this r1 raw report when repaired.

## Stop Conditions

Do not claim complete C9 or overall CMS acceptance from this report. Keep the goal open while full-library recovery, final-revision evidence, and parent C11/C12 gates remain unresolved.
