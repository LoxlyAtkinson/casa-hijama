# Independent brief review — round 4

**Verdict: PASS** for the frozen booking and People brief at the local revision `317518e6ae73057aac97d9c293946c386ed5b873`. No meaningful achievable defect remains in this scoped Home experience. The broader commerce CMS production gate C8 remains separate and unverified.

## Basis

I judged C1–C5 in `../contract-and-section-map.md` against the final rendered evidence: `../evidence/r3-booking-visual-browser-log.json` (24 light, dark and reduced-motion observations at 1440×900 and 390×844), `r3-booking-journey-browser-log.json` (saved request, collision, admin pending, offline manual), `r4-booking-controls-browser-log.json` (eight keyboard and fallback observations), their PNGs, and the `team-r2-*` People captures. I directly inspected representative calendar, transition, focus, no-slot and reduced-motion captures. The r3/r4 logs name the current HEAD. Current booking, People and main source hashes match the r3 visual log; the r4 controls log binds its three changed booking/main files. The fresh `system-r3.md` and `craft-r3.md` raw judgments both pass.

| Criterion | Verdict | Evidence-led judgment |
| --- | --- | --- |
| C1 | **PASS** | Seven-column December month grid, disabled out-of-window days, month navigation, pressed date/time, 13 live API times for the observed date, and truthful pending summary appear at both widths. |
| C2 | **PASS** | The local browser journey saved CHB-000008 as REQUESTED, showed it in admin, rejected a competing same-slot submission, and exposed a visitor-initiated WhatsApp link. Offline, group, disabled-calendar and no-slot branches gave explicit manual paths with zero booking POSTs and no held-slot claim. No WhatsApp message was sent. |
| C3 | **PASS** | Five illustrative portraits, explicit illustration disclosure, slow orbit, hover/focus pause and a readable static reduced-motion state are evidenced. Mobile captions use a separate legible five-step list. No staff identity is invented. |
| C4 | **PASS** | Desktop/mobile light, dark and reduced captures show the People-to-booking transition and complete primary controls without reported document overflow. Round 4 keyboard checks focused and activated month navigation, day and time at both widths, with visible focus and an updated summary. Native treatment and submit controls were used in the browser request journeys; the round 4 key test did not itself submit with a keystroke. |
| C5 | **PASS for the reviewed final evidence and judgments** | Current rendered captures, interaction logs, independent system/craft reviews and this fresh brief judgment cover the scoped criteria. The judge-authored machine packet and checker are the final record step following this review; this verdict alone does not substitute for their result. |

## Limits

The execution scripts were project-authored; their assertions were checked against logs, screenshots and source provenance, but I did not independently rerun every action. The 390px reduced People section capture has a sticky header crossing its heading at its scroll position; other intro captures show the heading clearly, and the five-card static composition and legend remain readable. The shared checkout and local browser/database prevent full procedural or runtime blinding. This review establishes local Home behavior, not GoDaddy preview, real WhatsApp delivery or production concurrency.
