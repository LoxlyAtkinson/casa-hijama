# Independent craft review — round 3

**Verdict: PASS** for the rendered visual craft of the booking and adjacent People section at the frozen 1440px and 390px light, dark, and reduced-motion states. I found no remaining meaningful visual defect in the supplied current captures.

## Evidence and judgment

- The seven-column calendar is legible and clearly selected in both themes. Month controls, day cells, time buttons, and the pending-request summary form an ordered path. The compact month card recalls the supplied Cal.diy month-grid reference while using Casa's type, teal states, surfaces, and restrained borders.
- Desktop hierarchy leads from the People conversation story into “Let's begin with you,” then treatment, date and time, selected slot, and contact details. The People illustration has a clear qualification that the portraits are illustrative. The pale sage/dark teal section change is intentional and the generous gap gives the two sections breathing room.
- At 390px, the calendar and three-column time choices remain inside the card, the selected summary wraps cleanly, and primary content is not horizontally clipped. The mobile People composition, five supporting labels, booking introduction, and form opening remain readable. Light and dark captures maintain readable foreground and selected states.
- Reduced-motion screenshots preserve the same static layout and information hierarchy. They do not by themselves prove animation suppression or hover/focus pause; those are behavior checks outside this pixel verdict.

## Captures inspected

`evidence/r3-booking-{transition,intro,calendar,summary}-{1440,390}-{light,dark,reduced}.png` (representative frames directly inspected across both widths and themes, including reduced calendar), `evidence/team-r2-{1440,390}-{light,dark}-intro.png`, `evidence/team-r2-390-reduced-section.png`, and `../casa-commerce-cms/evidence/cal-diy-month-reference.png`. The supplied SVG-derived reference image is a small, low-detail thumbnail, so comparison is limited to the month-grid/card composition rather than fine styling. The visual log identifies route `/#book`, 1440×900 and 390×844 CSS viewports, and revision `317518e6ae73057aac97d9c293946c386ed5b873`.

## Provenance and limits

The visual log's five source hashes for `src/booking.js`, `src/booking.css`, `src/main.js`, `src/team.js`, and `src/team.css` match the current working files, and its revision matches current `HEAD`. This is a screenshot-based independent craft judgment on the shared working tree; I did not author the implementation or rely on builder explanations or prior verdicts. Shared filesystem and local runtime prevent blind provenance. Still images cannot establish actual motion timing, hover/focus pause, keyboard behavior, server availability, contrast ratios, or the request journey; those require the separate system and brief checks. The visual log reports no page overflow or page errors, but I did not independently rerun its browser actions.
