# Casa Hallmark + Impeccable repair plan — 2026-12-29

## Observable outcomes and scope

1. A visitor can open Home at 320–1440 CSS px and read the intended first headline and introduction after `/api/site-content` loads. A Staff-approved published edit still wins; a content API failure keeps the initial static copy.
2. A visitor can scan Home and Shop without a generic all-caps label preceding nearly every section, while location cues, safety context and numbered collection chapters remain.
3. Staff and Super Admin can open their sign-in page on a 320 × 700 phone viewport and see the email field and submit action without first scrolling. Desktop composition and all existing form behavior remain.

The active CMS goal is paused; this user-requested design audit and repair is a bounded workstream. No Staff booking, live content edit, secret change or customer submission is part of this patch.

## Source and audit inventory

- Production `dcc9262742dc66bae08760c4d28973196f805ce3`, deployment `nAL2wap2q_`: public Home, Shop, More Information, Admin and health returned 200 after the owner-approved recovery. Only dependency files changed relative to the visual source audited at `73ecaed`. The initial 503 report and its MySQL authentication root cause are preserved in the 2026-12-29 raw audits.
- `src/main.js:62` already contains `Feel at home.` and its introduction. `server/db.mjs:184-185` seeds the same text. `server/content-cms.mjs:25` substitutes a generic safe default for unreviewed published content at `:220-228`; `src/main.js:108-109` then replaces the authored hero with it. Reuse the existing safe-content resolver; change its two fallback strings to the existing seeded/authored strings, leaving reviewed Staff content and CMS APIs alone.
- `src/main.js:58-75` and `src/shop.js:87-90` contain repeated decorative eyebrows. Keep brand/location, safety context and ordinal labels; remove only decorative repetitions. Existing section headings and transitions remain.
- `src/admin.js:108` supplies the role-aware sign-in card. `src/admin.css:4` has a tall narrative block before the form. At 320 × 700, live Staff email begins at y760 and submit at y948; Super Admin email at y610 and submit at y798. Reuse the same card and fields; move the card to the first visual position at phone widths and tune spacing using existing tokens. Do not alter auth logic.

Raw audit inputs: `.experience/casa-hallmark-impeccable/reviews/hallmark-audit-r2-live-2026-12-29.md`, `impeccable-raw-2026-12-29.md`, `cms-hallmark-impeccable-2026-12-29.md` in the main project. Findings are bounded; authenticated CMS, native zoom, full screen-reader behavior and physical-device timing remain unverified.

## Numbered changes and gates

1. Align the two `safeRootDefaults` hero fields with the existing `server/db.mjs` and initial Home markup. Verify unreviewed fallback, reviewed Staff copy, and API failure separately.
2. Remove selected ornamental eyebrows from Home/Shop markup without changing semantic headings or numbered catalogue labels. Verify full page rhythm, section-to-section transition, dark mode, reduced motion and Shop navigation at 390/1440.
3. At phone width, visually place the existing sign-in card before the long brand narrative for both roles; retain card labels, validation and desktop placement. Verify 320 × 700, 390 × 844 and 1280 with keyboard and error recovery.
4. Build, run focused tests, inspect exact rendered screenshots, run the Impeccable detector once after edits, and obtain a fresh independent source/visual review. Report unresolved coverage as unverified, not passed.
5. Live mobile Home revealed a 2.1 MB PNG selected by the legacy CMS field after the 86 KB authored WebP had loaded. Reuse the existing WebP assets as field options/defaults, map old saved PNG choices to their WebP equivalents during normalization, and verify API hydration requests no legacy PNG. Preserve the same photographs and Staff editability.

## Layout and interface direction

Better Layout: make the task control the first mobile group, use existing margins and card width, keep descriptive brand copy as the next group, and preserve useful section boundaries while reducing repeated metadata. Better Interface: maintain native form controls, visible labels/focus/errors and existing theme tokens; removing eyebrows must not remove the only description of a section. Archify workflow diagrams in `.archify/workflow-audit-fixes-20261229/` map the affected public and Staff paths before edits.

## Release boundary

The local source fix is authorized. GoDaddy import/publish remains a distinct write under project guards; do not run it without the owner's clear approval for that exact candidate. PREVIEW shares production data. No production database migration is planned.
