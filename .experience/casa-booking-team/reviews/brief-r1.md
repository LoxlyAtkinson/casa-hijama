# Independent brief review — round 1

**Verdict: FAIL**

## Biggest actionable gap

At 390px in the static reduced-motion state, the central circle covers the captions of the upper and right portrait cards. “01 First question” and “02 Find your fit” are cut off in `.experience/casa-booking-team/evidence/team-390-reduced.png`. C3 requires all five cards to remain readable and usable without motion; C4 requires no clipped primary content at 390px. Reposition the cards/circle or reserve caption space so all five captions are fully visible, then recapture the reduced-motion mobile state.

## Observed checks

- C1: The live `/#book` page showed a seven-column November 2026 grid, disabled past dates, working next-month navigation, December 1 selection, 13 available times, and a pending-confirmation summary after selecting 10:30.
- C2: A local test request saved as `CHB-000007` and showed a separate visitor-initiated WhatsApp link. November 28 showed no online times and offered a preferred time window. Collision prevention and all failure paths were not independently exercised in this brief pass.
- C3: Five illustrative cards and the disclosure were visible. The orbit was running when in view and paused when the pointer was over a card. The mobile reduced-motion caption occlusion fails this criterion.
- C4: The inspected desktop and mobile screenshots showed the intended adjacent sections in light/dark states, but the reduced-motion mobile card captions are clipped.

Evidence inspected: `.experience/casa-commerce-cms/evidence/booking-month-viewport-1440-light.png`, `booking-month-viewport-390-dark.png`, `.experience/casa-booking-team/evidence/team-1440-light.png`, and `team-390-reduced.png`; live local app at `http://127.0.0.1:4180/#book`. This judgment used rendered UI and screenshots only, without source code or builder notes. Browser execution and shared filesystem are procedural blinding limits.
