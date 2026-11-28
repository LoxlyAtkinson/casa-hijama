# Casa booking calendar and people section acceptance contract

Date: 2026-11-28. Active directory: `.experience/casa-booking-team/`. Addendum to the frozen commerce CMS contract; earlier criteria and raw verdicts remain unchanged.

## Outcome and scope

Refine the Home booking interface around the user-supplied month-calendar card reference, with actual Casa availability and pending approval. Add a “People you talk to” Home section inspired by the supplied fanned portraits, with a slow orbit that pauses on hover. Keep Casa’s light/dark palette, existing Home/body journey, shop, WhatsApp and admin features. Use the current Vite/JavaScript stack. The pasted React setup text is reference material, not a request to migrate technologies.

Entry route: `/#book` and the adjacent Home section. Roles: visitor and keyboard user. Viewports: desktop 1440px and mobile 390px. Locale: English, time `Africa/Johannesburg`. States: live booking enabled/disabled, available/unavailable dates and slots, group/manual WhatsApp, loading/failure, selected/saved, light/dark, reduced motion, hover/focus.

## Frozen criteria

C1 The booking interface presents a functional seven-column month calendar with month navigation, honest disabled dates outside the server’s booking window, visible selected date and time controls, and a clear pending-confirmation summary. It must use real API availability, never random highlight states.
C2 The existing request flow still persists a pending slot server-side, prevents collisions, uses visitor-initiated WhatsApp continuation, and provides a truthful manual path for groups, disabled calendars, no slots, and API failures.
C3 The Home “People you talk to” section uses five illustrative portrait cards in Casa styling, revolves slowly, pauses on pointer hover and focus within, and remains readable and usable in a static reduced-motion state. It does not invent staff names or claim the portraits show real staff.
C4 The new sections fit the adjacent Home narrative at 1440px and 390px in light/dark mode, with no clipped primary content or page overflow; keyboard controls and focus states work.
C5 Final rendered screenshots and browser interactions are recorded against a source revision, followed by fresh independent brief, system and craft judgments and the project experience acceptance checker. Any failing criterion remains open until repaired and re-reviewed.

## Section and control map

| Surface | Purpose and narrative position | Neighbours | Motion/static treatment |
| --- | --- | --- | --- |
| People intro | Explain personal contact without false identity | Leads toward appointment request | Static copy for reading; orbit draws attention only |
| Portrait orbit/cards | Show the human contact journey | Bridges Home care story and booking | Slow rotation; pause on hover/focus; static for reduced motion |
| Booking introduction | Explain request and team approval | Leads to treatment choice | Static for comprehension |
| Treatment and therapist controls | Scope availability | Above calendar | Static form controls |
| Month grid and navigation | Pick a date from server-supported range | Between treatment and time slots | Direct state transition, no decorative movement |
| Time choices and summary | Pick a real slot and see pending status | Leads to contact details | Static buttons and persistent summary |
| Contact/consent/submit | Save request and continue on WhatsApp | Final booking step | Static feedback; pending and recovery links |

## Dependencies and hard limits

The local MySQL test database may be mutated for verification. Do not send WhatsApp messages or alter production data. The generated portraits are illustrative placeholders and need client staff images for real identification. GoDaddy preview is still unverified for the broader CMS release; do not publish this branch as production before its required gate.
