# Independent brief review — round 3

**Verdict: FAIL (acceptance remains open).** The core booking and people experience meets C1–C3 in the evidence reviewed. C4 has an unverified keyboard journey, and C5 cannot pass before the remaining fresh judgments and acceptance checker exist. This is a binary review of the frozen brief, not a score for the visual craft.

**Basis.** Frozen `contract-and-section-map.md`; current HEAD `317518e6ae73057aac97d9c293946c386ed5b873`; `r3-booking-visual-browser-log.json` and its 24 PNGs; `r3-booking-journey-browser-log.json` and its four PNGs; `team-r2-*` PNGs; current `src/booking.js`, `src/booking.css`, `src/main.js`, `src/team.js`, `src/team.css`; and the live local site at `http://127.0.0.1:4180/`. I inspected rendered desktop/mobile light and dark booking, team, saved, collision, admin and offline screenshots. The five implementation SHA256 values in the r3 visual log matched the current files exactly. The local site returned HTTP 200. I reran `team-smoke-r2.cjs` on this revision: five cards, running orbit, hover/focus pause, reduced-motion animation `none`, no page overflow or page errors at 1440/390 in light/dark; CMS copy and mobile legend synchronized. It refreshed the `team-r2-*` captures, without changing implementation.

## C1 — PASS

The rendered card has seven weekday columns, prev/next month buttons, a pressed selected day and pressed time, 13 API choices for 2026-12-01, and a summary that calls the selection a pending request. `renderDays()` derives cells from the month and disables dates outside API `minDate`/`maxDate`; navigation disables at those month bounds. `loadSlots()` requests `/api/booking/availability` and uses only slots marked `available`. The light/dark desktop/mobile calendar and summary captures show readable controls with no page overflow in the r3 log. The date-specific slot count is live test data, not a promise of future availability.

## C2 — PASS, with evidence limit

The r3 journey records CHB-000008 saved after submission, the same reference in admin with `REQUESTED` status, and a competing request for the same slot rejected with the 409 recovery message. It also records a 503 options response causing a manual WhatsApp result with **zero** `/api/booking/request` POSTs and explicit “No slot has been reserved” copy. The generated WhatsApp destination was blocked/closed during the test, so no message was sent. Source inspection shows group requests, disabled options, empty slots and availability failures switching to preferred-time/manual paths; those specific branches were not separately exercised in the r3 browser log. The saved/admin/collision sequence is stronger evidence for persistence and collision than form screenshots alone, but this review does not independently query the database.

## C3 — PASS

The section displays five illustrative portrait cards, Casa colours, a meaningful five-step legend on mobile, and copy that says the portraits are illustrative. No staff names or authentic-staff claim appear. Current browser checks observed the 78-second orbit running, paused on pointer hover and card focus, and static under reduced motion. The team screenshots show the full desktop and mobile compositions in both themes; the mobile legend remains outside the orbit and readable.

## C4 — FAIL: required keyboard journey unverified

The r3 captures show the adjacent People-to-booking transition, booking introduction, calendar and summary at 1440×900 and 390×844 in light, dark and reduced-motion modes, without reported document overflow. The mobile team section also has a readable static legend. Source CSS supplies `:focus-visible` states, and the orbit check programmatically focused a card. The supplied browser logs do **not** record keyboard traversal/activation of month navigation, day, time, treatment and submit, nor capture the resulting focus states. A programmatic `.focus()` check does not establish that the full booking journey works by keyboard. Record that interaction against the current revision before passing this criterion.

## C5 — FAIL: final gate incomplete

The r3 screenshots and interaction logs are linked to the current HEAD and exact changed-source hashes. However, at this review there is no fresh round-3 system/craft judgment, judge-authored final machine verdict, or passing `check-experience-acceptance.py` receipt in this task directory. The r3 journey log records HEAD but lacks its own source hash map; it is corroborated by the same-revision visual log and current files, not independently byte-bound. Finish the remaining independent reviews, keyboard record and acceptance checker after any repairs; recapture affected evidence if source changes.

**Blinding limits.** I did not read earlier critic verdicts or builder rationale for this judgment. I share the project filesystem with the implementer and saw file names, scripts, and Git state; the browser test scripts are project-authored, and their recorded assertions are not a substitute for independent observation. I did inspect the PNGs and reran the orbit check. This review was local-only; GoDaddy preview and production were outside this brief and remain unverified.
