# Independent system review — round 2

**Verdict: FAIL** for final Casa-system acceptance. The people section itself passes the system check; the current booking presentation lacks valid final visual evidence.

## Basis and blinding

I judged the frozen `.experience/casa-booking-team/design-system.md` and `contract-and-section-map.md`, the new `team-r2-*` captures, the booking month captures in `.experience/casa-commerce-cms/evidence/`, and the rendered Home page at `http://127.0.0.1:4180/`. I did not use builder rationale or previous verdicts. I was a separate critic from the implementation agents, but shared the same checkout and local preview. Authorship and capture provenance cannot be blinded in that shared environment. The in-app browser exposed current DOM and computed styles; its screenshots of the current page were blank, so I did not count them as visual proof. This is a design-system review, not a source or booking-persistence verdict.

## System checks

| Check | Result | Observation |
| --- | --- | --- |
| Casa typography and palette | PASS | `team-r2-1440-light.png`, `team-r2-1440-dark-intro.png`, and the mobile captures use the existing Manrope display/DM Sans body hierarchy, teal eyebrows and accents, soft sage light surface, and Casa dark tokens. The month captures use the same teal selected state and rounded surface language. |
| People composition and truthful imagery | PASS | Five illustrated portraits sit around a central Casa message. Copy, CTA, and the explicit illustrative-portrait note are readable. No person is named as staff. The CTA leads to the following booking section. |
| Mobile and adjacent flow | PASS for the people section | At 390px, copy, CTA, portrait orbit, and the numbered five-step legend stack without visible horizontal clipping in `team-r2-390-light-section.png` and `team-r2-390-dark-section.png`. The next DOM section is `#book`; the introduction points toward a request pending team confirmation. The clipped heading at the top of some scrolled/section captures is a capture-position artifact: `team-r2-390-light-intro.png` shows the complete heading and reading order. |
| Motion, focus, reduced motion | PASS | The orbit is slow (78s), stops on hover and focus within, and has `animation:none` under reduced motion. `team-r2-390-reduced-section.png` is legible with a static ring. The cards have a visible focus treatment in the current styles. |
| Current booking visuals at 1440px and 390px, light and dark | **FAIL — unverified final state** | The supplied `booking-month-viewport-*` images show a coherent seven-column month card and teal date/time states, but they were written around 07:21 on 2026-11-28; current `src/booking.css` was written at 07:37. Its later rules affect the month card, mobile cell sizes, and selected-state colors. Those images cannot prove the current CSS at the required viewports. The live browser confirmed the current booking DOM and no page overflow at its measured 1422px desktop and 433px overridden mobile CSS widths, but did not yield usable current visual screenshots, nor an exact 390px observation. |

## Required next step

Capture the current booking month and its adjacent introduction/summary at measured 1440px and 390px in light and dark mode, plus a reduced-motion mobile state, after the final `booking.css` edit. Inspect those captures for legibility, selected/focus contrast, complete primary content, and transition from the people section. Then request a fresh independent system review. This verdict remains FAIL until that evidence exists; no implementation change is prescribed from the older images alone.
