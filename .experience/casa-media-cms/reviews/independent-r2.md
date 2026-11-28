# Independent media CMS review — r2

Reviewer: `/root/media_blind_review`. Re-review of the r1 visibility failure using the recaptured `../evidence/browser-log.json` and `editor-upload-1280.png`, `editor-upload-390.png`, `draft-image-1280.png`, `published-image-1280.png`, `published-image-390.png`, `rolled-back-image-390.png`. The builder and reviewer share a filesystem; the review is independent in task and judgment, not in infrastructure. This report does not replace r1.

## PM Filter

The visitor outcome requires a visibly settled image in the correct page composition. Loaded image bytes alone do not establish that outcome.

## Outcome Anchor

Staff can upload an image, see it in the library, preview privately, publish it, and restore the prior page. The visitor can see the published image and descriptive page beside it on desktop and phone.

## Verdict

**PARTIAL. The r1 P1 final-rendered-state finding is CLOSED.** Remaining C1–C5 browser coverage and clean recovery exit gaps are still open. This is a scoped media verdict, not approval of the overall Casa CMS goal.

## What You Got Right

- **FACT:** The latest desktop draft and published captures show an opaque, fully loaded image beside readable heading, copy and next action. The published phone capture shows the image and adjacent welcome content without horizontal overflow. The rollback phone capture shows the prior studio image visibly restored. Both editor captures show the uploaded thumbnail, upload feedback and saved image list at measured 1280×850 and 390×844 viewports.
- **FACT:** The browser log binds those captures to a 2026-11-28 timestamp, observed routes/viewports, content editor source SHA-256 `23534b285d9cdb5fc1e1bfd30b592089f89c63d3452b953f875af348c203b4d6` and built index SHA-256 `2319bce7faf483734ef8ef7d4b13f2959cff3fcd1a52c09b5efe421b3fa613bc`. The builder used reduced-motion emulation before navigation, which is a valid supported state for these captures.
- **FACT:** Source review still supports authenticated/CSRF-checked upload, bounded WebP serving with hash checks, private preview, publish and rollback reference handling, and restore image integrity validation as recorded in r1.

## What Is Wrong / Unproven

1. **P2 coverage:** Treatment image selection/render, library search with multiple images, unsaved content retention across upload, keyboard use, rejected file feedback, quota response and image failure state have no equivalent browser captures/assertions. The Home path alone does not satisfy every C1, C2, C3 and C5 branch.
2. **P2 recovery:** The business restore test reported image-row equality but the observed runner lingered at cleanup. A clean zero exit and recovered media URL response remain to be recorded.
3. **P2 reliability inference:** The server validates WebP structure/hash but does not decode image pixels. A crafted authenticated upload might be stored yet fail browser decoding. This is unproven as an exploit; verify decode or acknowledge the limitation.
4. **P2 evidence precision:** The browser log's `actual` fields repeat state labels rather than describing observed values. Script assertions and screenshots support the principal path, but a final acceptance record should retain concrete observed URL, alt, dimensions, visible opacity and error messages for conditional paths.

## Directive

Keep the settled captures. Add bounded browser coverage for the missing editor/Treatment and failure paths, ensure restore exits cleanly with a retrieved restored image, then request another independent review against the final committed revision.

## Skills / Thinking Required

Use `.experience/experience-acceptance.md` for route → action → feedback → destination → recovery and final evidence integrity. Keep the distinction between functional assertions and visible results.

## Evidence Required

Final-revision browser log and screenshots for remaining states, direct restored media response, zero-exit restore transcript, and a judge-authored acceptance record if claiming C1–C5 complete.

## Stop Conditions

Do not mark media C1–C5 or parent CMS C9/C10 complete while those required states and restore evidence remain unverified. Do not deploy based on this PARTIAL scoped review.
