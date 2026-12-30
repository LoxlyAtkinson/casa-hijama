# Independent final mobile review — 30 Dec 2026

**Verdict: PARTIAL, 90/100** against frozen C1–C5 at release `0e348cb`. I did not implement the release. Shared filesystem and the lack of a live Staff session or safe production booking submission limit this review. This is my own score, not an acceptance JSON.

## Direct final observations

- **C1 PARTIAL.** R2 independently replayed 320/390 Staff appointment confirm, reschedule and cancel and product selection, 422 recovery and save with mocked APIs. I did not obtain an authenticated Staff session for a fresh hosted replay. Live Staff persistence and product propagation remain unverified.
- **C2 PARTIAL.** My fresh headless Chromium read-only run at observed 320×700 and 390×700 CSS px opened live Home booking, selected Wet Cupping / Hijama, advanced to January, selected Wednesday 13 January 2027 and found the exact 08:00–09:15 option. Dialog bounds were x=12–308 at 320 and x=12–378 at 390; document widths equalled viewport widths. The live treatment selector contained all four services. Local R2 synthetic 503/retry, keyboard offscreen date and pending receipt evidence remains valid for that isolated fixture, but I did not repeat it on the published bundle. No live request was submitted.
- **C3 UNVERIFIED for speed gain.** I downloaded live `/assets/index-CL--Yq6U.js` and confirmed SHA-256 `D65C6C80751FF999B95BDE228F43A3163330491E550DB5D03927030F3357C6F3`, identical to local `dist` JS. This proves frontend bundle identity more directly than the differing GoDaddy deployment gitHash. My fresh 320/390 Home browser run found `.intro-visual img` already assigned `/assets/treatment-wet.webp` before my scroll, with `naturalWidth=0`; after scrolling it was fully loaded (`naturalWidth=1122`). Thus I verified eventual image reveal but did **not** verify initial request deferral at these widths. A root margin of 800px in `src/main.js` could cause early load. Earlier matched local transfer evidence suggests about 86 KB less transfer, but LCP did not consistently improve, and network-idle is not LCP. No independent matched before/after LCP and settled booking click-to-usable distribution was obtained. General speed improvement is unverified.
- **C4 PARTIAL.** Fresh live read-only `/api/booking/options` returned enabled, revision 20, four services of 75/60/60/90 minutes with 60-minute studio gaps, Female/Male therapist choices and Sunday off. The live exact Wednesday slot supports weekday availability. I did not test a two-room collision, hosted save propagation, public Shop/editorial sync or actual inbox delivery. `emailNotificationsReady: true` is readiness, not proof of inbox receipt.
- **C5 PARTIAL.** I independently checked the published JS hash and actual live rendered booking states and kept the earlier R1/R2 findings intact. `final-live-check.mjs` and `final-live-{320,390}.png` are my replay artifacts. The script is read-only for production. Its Home observation occurred after the intro element appeared; a network request trace from navigation start is still needed to settle initial deferral.

## Prior findings reconciled

| Finding | Final state |
| --- | --- |
| Calendar clipping and cue | Fixed in prior own local 320/390 replay; live dialog fits at both widths in this run. |
| Staff record collapse; status action focus | Fixed in prior local mocked replay; hosted persistence unverified. |
| Keyboard offscreen date; options/availability 503 recovery; synthetic pending receipt | Fixed in prior local R2 replay; not retested on published bundle. |
| Product 422 draft retention and retry/save focus | Fixed in prior local R2 replay; hosted save and public propagation unverified. |
| Home intro image initial deferral | **Open/questioned:** `src` assigned before scroll in my fresh live run; inspect navigation-start image request timing and initial scroll position. Reveal after scroll works. |
| LCP, settled booking click-to-usable, long frame, native 200% zoom | Unverified; local transfer evidence alone does not settle these. |
| Inbox receipt, two-room collision, Shop/editorial sync | Unverified. |

## Exact remaining checks

1. Capture navigation-start resource timing and initial scroll position at 320/390 to determine whether the intro image request is truly deferred; measure matched before/after transferred bytes, LCP element and settled booking click-to-usable on the same host/network/browser/route.
2. Recheck published Staff appointment and product journeys with an authorized authenticated session, including recovery and persistence, without modifying production data just for this review.
3. Use an approved safe environment for a real pending receipt, two-room collision and inbox receipt; check Shop/editorial propagation separately.

Method: IFP mapped each C1–C5 verb and scope to a visible result or explicit gap. OBT and EdenFM lessons 27, 37, 49, 62, 72, 74 and 77 were consulted for reachable action, dependent state, next step and recovery. My own `mcp__sequential_thinking__sequentialthinking` call succeeded with public requirements; local MCP config identifies `@modelcontextprotocol/server-sequential-thinking`; no tool item ID was exposed. Source basis is release `0e348cb`, `src/main.js`, `src/booking.js`, live assets and read-only public API. No implementation, CMS data, booking request, email or deployment was changed.
