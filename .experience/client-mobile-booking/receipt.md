# Client mobile booking evidence, 2026-12-29

Outcome: a client can select a treatment, browse dates at 320px and 390px, select a date, and see an exact available session span without horizontal page clipping. This patch does not change booking availability or submission logic.

Sources: GitHub `live` at `53fe292`; reused `src/booking.js` calendar and slot rendering. Archify workflow mapped, validated and rendered from `journey.workflow.json` before edits. IFP, OBT, Better Layout, Better Interface, source-code-context and EdenFM lessons 27, 37, 49, 62, 72, 74 and 77 were consulted. Official sequential-thinking MCP call succeeded in this worker's turn. Local engineering review brief ran before write.

Before: the narrow-phone override gave calendar dates 37px minimum height and seven columns inside a cramped dialog. After: dates are 44px minimum, the calendar scrolls horizontally within the dialog, and a visible swipe cue is supplied. Grid tracks use `minmax(0,1fr)` so their intrinsic width cannot expand the dialog. A first browser pass caught clipping; this was repaired and retested.

Browser proof: Playwright Chromium, local Vite, public read-only Casa API responses, reduced motion, 320px and 390px. At 320px, the dialog is x=12–308, calendar viewport 218px with 314px scroll width, and a date target is 44×45px. At 390px, the dialog is x=12–378, calendar viewport 288px with 314px scroll width. Document scroll width equals viewport width in both. Selecting Wet Cupping / Hijama, 13 January 2027 shows the exact 08:00–09:15 available slot. Screenshots and machine proof are in this directory. No booking was submitted.

Performance comparison: `check-perf.mjs` measured baseline and final on 127.0.0.1 with matching local Vite servers, Chromium, public read-only API proxy, reduced motion. At 320px LCP was 1140→408ms and Home CTA to usable booking was 1125→1004ms. At 390px LCP was 408→408ms and CTA to usable booking was 271→288ms. Initial transfer increased about 1.9KB. One pass and dev servers cannot establish a speed gain. `/src/skeleton-scene.js` was requested before booking in both versions. Mobile speed remains a separate open finding.

Unverified: live submit and receipt, keyboard traversal of the horizontally scrolling calendar, screen reader narration, production network speed, staff CMS, public Shop. Preview and production were not written.
