# Independent media CMS review — r1

Reviewer: `/root/media_blind_review`. Scope: the five criteria in `../contract-and-section-map.md`, current source, `../evidence/browser-log.json`, and the five PNG captures present at review. This is advisory only. The builder and reviewer share a filesystem, so the review is procedurally independent but cannot prove a separate runtime or immutable evidence.

## PM Filter

The media library matters because Casa staff must publish suitable images and recover the website without developer help. A browser test pass is insufficient if the captured result is still in an unreadable reveal state.

## Outcome Anchor

Staff can upload and choose an image, preview it privately, publish it, and restore an older page. Visitors see the intended image with accurate alt text; a backup restores the same bytes and content references.

## Verdict

**PARTIAL.** The tested functional path and source wiring are sound. The visual evidence for the public draft/published/rollback states is incomplete, and several required negative/conditional states and the restore runner's clean exit are unverified.

## What You Got Right

- **FACT:** `server/admin-api.mjs` authenticates the session and checks CSRF before reading the upload body. The browser test asserts 401 unauthenticated and 403 signed in without CSRF.
- **FACT:** The browser redraws JPG/PNG/WebP through a canvas to WebP; the server accepts only constrained RIFF/WebP chunks, dimensions and bytes. Public media uses a fixed `image/webp` MIME, `nosniff`, content security header, SHA-addressed path and immutable cache header. `serveMedia` checks stored byte length and SHA before returning the body.
- **FACT:** The editor escapes uploaded filenames and labels. An upload appends image choices without rerendering the draft form, so unsaved field edits are preserved in that path.
- **FACT:** Published content validates media references, and the browser journey checks private preview, unchanged public page before publish, published Home URL/alt, a narrow Home viewport and rollback. The editor screenshot shows a loaded library thumbnail.
- **FACT:** Business restore validates the encoded image dimensions, byte length and SHA before import, inserts media rows before versioned content, and accepts older exports without `site_media`.

## What Is Wrong / Unproven

1. **P1 evidence failure — final rendered public states.** `draft-image-1280.png` and `published-image-1280.png` show the image and surrounding content at near-white opacity. `rolled-back-image-390.png` is similarly caught mid reveal. `img.complete`, `naturalWidth` and matching `src` establish image load, not that a visitor can actually see the settled page. The test captures immediately after scroll/reload. These captures cannot pass the visual/composition/evidence gates. Wait for the reveal to settle or use a documented reduced-motion state, then recapture and inspect those states.
2. **P2 coverage gap.** The browser test exercises one Home image and one uploaded item. It does not capture a Treatment image selection/public render, search across saved images, unsaved form fields retained across upload, keyboard use, unsupported/oversized/malformed file feedback, quota state, or image-load failure. Source supports much of this, but C1, C2, C3 and C5 cannot be marked complete from the current browser evidence.
3. **P2 recovery gap.** `progress.md` says the restore test printed a passing image-row report but its cleanup lingered. A report before process exit does not establish a clean repeatable recovery check. Capture a zero exit with no lingering process, and show restored media URL remains usable in the isolated environment. Full hosting recovery is outside this media increment and remains open in the parent goal.
4. **P2 source hardening inference.** The server checks WebP container structure and headers, but does not independently decode pixel data. An authenticated malicious client could submit a structurally plausible corrupt VP8 payload; `image/webp` plus `nosniff` prevents script execution, but the published image may fail to render. Verify actual browser decode after upload or add a trusted decoder before accepting. This is not demonstrated as an exploitable security issue; it is an image reliability gap.

## Directive

Recapture settled draft, published and rollback pages at the recorded viewports. Add a compact browser check for Treatment media, search, unsaved edits, keyboard and at least one failed upload. Rerun the media recovery test to a clean exit and verify the recovered URL. Then request a new independent review; keep this r1 unchanged.

## Skills / Thinking Required

Use the project's experience acceptance method and outcome-based checks: entry, action, visible feedback, destination and recovery. Keep the media validation bounded to the uploaded image path rather than broadening to the full CMS in this review.

## Evidence Required

Revision-bound screenshots with settled visibility, observed viewport and route; browser log with actual assertions, not `expected` repeated as `actual`; local restore command exit code and recovered image response; final source hashes for the changed media files.

## Stop Conditions

Do not claim C1–C5 PASS or media increment complete while final-state captures, required conditional paths or clean recovery exit remain unverified. Do not use this scoped verdict to claim the overall Casa CMS goal complete or deploy production.
