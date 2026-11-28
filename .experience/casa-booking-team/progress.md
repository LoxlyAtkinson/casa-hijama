# Casa booking and people section progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 from Casa branch `codex/commerce-cms`.

Current state: month calendar, illustrative portrait orbit and CMS team copy are implemented on `codex/commerce-cms`. Source references: user-supplied `calendar.tsx` and `team-section.tsx` pasted attachments. Booking design bar and Casa design system are in `.experience/casa-commerce-cms/`.

Round 1 raw verdicts in `reviews/*-r1.md` failed for mobile orbit caption occlusion and dark booking selection contrast. Repairs landed in `317518e` and `7513dd3`; browser checks passed. Round 2 raw verdicts: `reviews/craft-r2.md` PASS, `reviews/system-r2.md` FAIL solely because booking screenshots predate the CSS repair, and `reviews/brief-r2.md` FAIL because booking request persistence, collision and recovery were not reverified on the current revision. These reports are retained without editing.

Current-revision evidence: `evidence/r3-booking-visual-browser-log.json` records 24/24 PASS at 1440/390 in light/dark/reduced across intro, calendar, summary and adjacent transition. `evidence/r3-booking-journey-browser-log.json` records 4/4 PASS for saved REQUESTED booking CHB-000008 in local MySQL, 409 competing-slot response, admin visibility and offline manual fallback with zero POSTs. Both logs identify source revision `317518e`; their PNGs remain in `evidence/`. A browser check of the team CMS editor found all seven editable fields. The production build passed and `release/casa-hijama-godaddy-cms-317518e.zip` has package.json/server.mjs/dist/server at the ZIP root.

R3 fresh reviews: `reviews/system-r3.md` PASS and `reviews/craft-r3.md` PASS. `reviews/brief-r3.md` failed only for missing recorded keyboard booking control actions and final checker. R4 evidence `evidence/r4-booking-controls-browser-log.json` records eight PASS observations for 1440/390 keyboard traversal and visible focus, and truthful group/disabled/no-slot manual paths with zero booking POSTs; eight matching PNGs are retained. No source changes followed revision `317518e`.

Final local review: `reviews/brief-r4.md`, `reviews/system-r3.md` and `reviews/craft-r3.md` all PASS. Fresh independent judge authored `reviews/acceptance-final.json` with 36 source-bound browser observations and C1–C5 PASS. `python scripts/check-experience-acceptance.py .experience/casa-booking-team/reviews/acceptance-final.json` returned exit 0. This is scoped to local Home booking/People; shared workspace and browser runtime limit blinding.

The reviewed branch was pushed to `origin/codex/commerce-cms` at `1c4e9fc`; remote `main` remains `bb5f007`. GoDaddy preview/production remains pending the commerce contract C8 gate.

Exact resume step: upload `release/casa-hijama-godaddy-cms-317518e.zip` as a GoDaddy preview, inspect the public routes and CMS load read-only, and record C8 verdict before production cutover. Do not mark production complete while C8 is unverified.
