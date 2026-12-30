# Independent mobile candidate recheck — 30 Dec 2026

**Verdict: PARTIAL. Bounded booking experience: 92/100 for observed and mocked 320/390 px journeys; full release acceptance remains unverified.** I did not build this candidate. This score does not assert real booking delivery, staff persistence, two-room collision handling or measured LCP improvement.

## Fresh direct evidence

- Read the prior R2 and final raw findings and frozen C1–C5 criteria before this review. The live final review scored 90/100 at release `0e348cb`; the current image repair is local and not yet published at this review.
- Inspected `src/main.js` diff: compact/reduced-motion entry now waits for actual page scroll before observing the intro image, using a 300 px margin; standard motion retains the prior 800 px observer margin.
- Independently reran `.experience/casa-mobile-2026-12-29/check-booking-entry-image.mjs` against the candidate preview on port 4197. At 320 and 390 CSS px with reduced motion, on plain Home and `/?booking=open`, initial `scrollY=0`, `src=null`, `naturalWidth=0`, and no `treatment-wet.webp` resource entry. Following actual scroll to About, all four cases loaded the image with `naturalWidth=1122`. This closes the specific earlier concern that the compact entry assigned `src` before scroll. The test process printed all eight expected records; its browser shutdown was slow, so the process exit code was not used as evidence here.
- Parent's candidate screenshot `intro-after-scroll-390.png` shows the image rendered with visible heading and no evident clipping; I inspected source and browser trace rather than treating that screenshot as independent proof of the booking path.

## Frozen criteria disposition

| Criterion | Disposition |
| --- | --- |
| C1 Staff appointments/products at 320/390 | PARTIAL: earlier independent mocked interaction passed; hosted persistence remains unverified. |
| C2 Client booking at 320/390 | PARTIAL: earlier independent live read-only path showed four treatments, exact 08:00–09:15 slot, no horizontal overflow; synthetic pending receipt and error recovery passed locally. No new real booking submitted. |
| C3 mobile speed | PARTIAL: initial compact-entry image request now independently deferred locally, with eventual reveal. Earlier matched transfer reduction was 86 KB. LCP and settled booking click-to-usable gains remain unverified. |
| C4 booking rules and notifications | PARTIAL: earlier live options read verified durations, gaps, therapists and Sunday closure; two-room collision and inbox receipt unverified. |
| C5 rendered/review proof | PARTIAL: previous raw findings retained and one questioned image behavior directly rechecked on the current candidate. Published bundle identity and hosted replay must be repeated after deployment. |

## Remaining checks and stop conditions

Publish only after build, preview and runtime verification. Then verify live bundle hash and replay compact-entry image trace and exact slot at 320/390. Do not raise a full release acceptance score from transfer bytes alone. Use a safe approved environment to verify appointment persistence, room collision, inbox receipt and Shop propagation before claiming end-to-end completion.

Method receipt: own official `mcp__sequential_thinking__sequentialthinking` call succeeded; local `C:/Users/loxly/.codex/config.toml:36` identifies `@modelcontextprotocol/server-sequential-thinking`. IFP mapped the review instruction and C1–C5 to evidence/gaps. OBT outcome: a mobile visitor can open booking and see exact slots, and the compact-entry image waits for page scroll while later revealing; unverified outcomes are explicit. Source-code-context checked current candidate diff and prior release review. No production data, booking, notification or deployment was changed by this review.
