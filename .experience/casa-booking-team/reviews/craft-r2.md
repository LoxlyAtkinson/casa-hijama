# Independent craft review — round 2

**Verdict: PASS** for the visual craft of the People and booking sections at the requested widths and states. Reviewed the live `http://127.0.0.1:4180/` page at source HEAD `317518e` on 2026-11-28, with the frozen booking team contract and booking design bar. This is a pixel and visual-behaviour judgment, not a source, API, persistence, or complete accessibility verdict.

## 1440 px

- **Light and dark: PASS.** The People heading, supporting copy, action, disclosure, orbit, and five cards form a clear two-column composition. The center message remains legible over the ring; portraits and captions have consistent sizing and a deliberate order. The shift from the adjacent product story into People is calm, and the background change into booking makes the next task clear without a disconnected decorative insertion.
- **Booking: PASS.** The treatment, seven-column calendar, direct time choices, selected state, timezone, pending status, and contact step have an understandable downward hierarchy. In the inspected selected dark state, turquoise selection and focus outlines remain distinguishable against the dark card. The calendar's broad card and generous spacing fit the desktop form.
- **Reduced motion: PASS.** The live dark 1440 px capture retains the complete composition and readable captions with the orbit static; computed animation name was `none` and there was no document-width overflow.

## 390 px

- **Light and dark: PASS.** The heading and explanation wrap cleanly, the action and illustrative-portrait disclosure remain readable, and the five portraits fit within the viewport. A separate two-column numbered legend makes the card sequence legible without forcing text into the smaller mobile cards. The following booking introduction is visibly part of the same Home journey. No horizontal document overflow was observed.
- **Booking: PASS.** The month grid and selected time buttons fit the narrow card, with selected states clear in both palettes. The selected dark capture shows usable month navigation and direct time choices; the full booking captures show the pending-request summary and contact step below. Primary fields and action are not clipped.
- **Reduced motion: PASS.** The live dark 390 px capture and supplied light reduced-motion section capture retain the same content and hierarchy in a static arrangement; computed orbit animation name was `none` and there was no document-width overflow.

## Evidence and limits

Inspected `team-r2-1440-{light,dark}{,-intro}.png`, `team-r2-390-{light,dark,reduced}{,-intro,-section}.png`, `booking-selected-dark-{1440,390}.png`, and `booking-month-{1440,390}-{light,dark}.png`, plus live viewport captures at the People boundaries and booking entry. The supplied Cal.diy reference image is a small schematic and does not provide detailed typography to compare. The live reduced-motion dark captures were inspected locally at 1440 and 390 px. Motion pause, keyboard focus, real availability, saving, and WhatsApp continuation need their separate behaviour/system reviews; pixels alone do not establish those outcomes. The supplied booking captures predate this review, so exact screenshot-to-source byte provenance was not independently established here.

No meaningful visual-craft defect remains in the inspected scope. The small desktop orbit captions are secondary labels and remain readable at native capture size; the mobile legend carries the sequence at a larger size.
