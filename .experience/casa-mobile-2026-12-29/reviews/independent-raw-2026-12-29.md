# Independent mobile booking review — 29 Dec 2026

Verdict: **PARTIAL, 82/100**, bounded to criteria C1–C5 and release HEAD `471465b7`. This is read-only review. I did not build the candidate. Shared filesystem, mocked Staff API and no live submission limit the verdict.

## Observations

- **C1 PARTIAL:** My local Vite replay at observed 320, 390 and 1280 CSS px opened Staff Appointments and a requested record, then confirmed, rescheduled and cancelled it. Each changed status remained visible in the expanded record with heading focus. Document width equalled viewport width and there were no page errors. I inspected `judge-booking-detail-390-before.png` and `judge-booking-confirm-320-verified.png`. Treatment, therapist, time, status and action controls were readable. This was a mock API; hosted Staff saves are unverified. Builder product captures show the focused mobile edit heading and fields, but I did not replay selection or save independently.
- **C2 PARTIAL:** My local public replay at 320/390 CSS px with reduced motion and read-only live API responses selected Wet Cupping / Hijama, 13 January 2027 and saw exact slot 08:00–09:15. `judge-client-proof.json` records dialog bounds x=12–308 / x=12–378, viewport-matching document width, 44×45 px day target and visible swipe cue. I inspected `judge-client-390.png`: 75-minute treatment and 60-minute studio gap are distinct. Keyboard navigation to offscreen dates, failure recovery and pending receipt were not replayed. No booking was submitted.
- **C3 UNVERIFIED:** Supplied one-pass local timings show 320 LCP 1140→408 ms, click-to-usable 1125→1004 ms; 390 LCP 408→408 ms, click-to-usable 271→288 ms; transfer rose about 1.9 KB. No general speed gain is established. Prior controlled-throttle and long-frame findings remain open.
- **C4 PARTIAL:** My read-only live options query returned enabled true, revision 20, four treatments, durations 75/60/60/90, 60-minute gaps, Female/Male preferences and Sunday off. Wednesday 13 January 2027 returned 14 slots; Sunday 17 January returned none. Endpoint data does not independently prove saved Staff shifts or two-room collision handling. Gateway readiness and accepted jobs are not received inbox messages. Product/editorial propagation remains unverified.
- **C5 PARTIAL:** Own rendered replay and source inspection support a bounded verdict, but required end-to-end receipt, keyboard, recovery and operational checks remain absent. No final acceptance JSON is claimed.

## Prior raw findings

| Finding | Disposition |
| --- | --- |
| Calendar clipping; cue below fold | Fixed locally in own 320/390 replay and inspected capture. |
| Staff save collapses record | Fixed in own mocked 320/390/1280 replay; hosted state unverified. |
| Settled Staff Overview gap | Earlier local addendum says fixed; not independently rechecked here. |
| Home speed, long frame, native 200% zoom | Open / unverified. |
| Inbox receipt, live two-room collision, Shop/editorial sync | Unverified. |

## Next checks

1. Replay keyboard traversal to an offscreen date, availability failure/retry and pending receipt in an approved safe environment. Do not create a production booking solely for review.
2. Replay product selection and save at 320/390 with error recovery and draft preservation.
3. Measure matched same-host/network/browser/route performance, including transferred bytes, LCP element and click-to-usable distribution.
4. Check approved inbox receipt, safe two-room concurrency and product/editorial public propagation as distinct outcomes.

IFP mapped C1–C5 to observed results. OBT checked reachable action, result, next step and recovery, leaving unperformed verbs unverified. EdenFM lessons 27/37/49/62/72/74/77 were consulted. Official `mcp__sequential_thinking__sequentialthinking` succeeded in this worker turn with public requirements; local MCP config identifies `@modelcontextprotocol/server-sequential-thinking`, with no item ID exposed. Source review: `git diff 53fe292..HEAD` for `src/booking.js`, `src/booking.css`, `src/admin.js`, `src/admin.css`. Replay scripts here are copies of inspected scripts with port 4196 and output paths changed. No implementation, live CMS, booking data, deployment or notification was changed.
