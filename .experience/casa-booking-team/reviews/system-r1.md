# System review, round 1

**Verdict: FAIL**

**Biggest actionable gap:** At 390px, resize or reposition the People orbit so the central disc does not cover the five portrait captions. The captions carry the care journey sequence and must remain readable in both themes and reduced motion.

**Observed evidence:** In `team-390-light.png`, `team-390-dark.png`, and `team-390-reduced.png`, the centre disc overlaps the lower edge of the top portrait card and portions of the side cards, obscuring caption text. The desktop captures show the intended spacing. The booking month captures show teal selected date and time states in light and dark themes, with no visible horizontal overflow at 390px. In the live app, the body and display fonts computed as DM Sans and Manrope; a keyboard focused calendar date had a teal outline; the People ring ran while visible, paused when a portrait received keyboard focus, and gave that portrait a teal focus shadow. Reduced motion was represented by the supplied static capture, but its runtime behavior was not independently observed.

Scope: visual system judgment of the rendered booking and People sections and the specified captures only. This reviewer did not inspect implementation source or builder notes. The review used shared filesystem artifacts and a local app session, so procedural independence does not establish an isolated runtime.
