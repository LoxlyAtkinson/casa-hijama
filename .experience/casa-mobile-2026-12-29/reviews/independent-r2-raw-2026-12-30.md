# Independent R2 mobile booking recheck — 30 Dec 2026

**PARTIAL, 89/100**, bounded to frozen C1–C5. I did not build this candidate. Shared filesystem, local Vite and mocked writes limit the verdict. Recheck began at `3f1a274` plus `a162fbd`; HEAD became `c8ef181` during review. No production booking, CMS write, email or deploy occurred.

## Own browser observations

- **C1 PARTIAL:** At 320×700 and 390×700 CSS px, reduced motion, I replayed Staff Appointments with a mocked API: open record, confirm, reschedule to 10:00, cancel. Record and changed status remained visible; heading focus returned; document width equalled viewport and page errors were empty. I also selected a product, changed name/price/description, received mocked PATCH 422, saw “Please review the price.” focused with all draft fields intact and retry enabled, then retried successfully. The revised product selection, saved message and focused Edit product heading (top 152 px) remained visible. Inspected `r2-booking-confirm-320-verified.png` and `r2-product-saved-390.png`. Hosted persistence is unverified.
- **C2 PARTIAL:** At both widths the first mocked options request returned 503, retry succeeded; first availability request returned 503, then another day yielded an exact 08:00–09:15 slot. Keyboard Tab to offscreen 2 January scrolled it fully into view (scrollLeft 96/26). Error text said a preferred arrival window holds no slot. One intercepted POST per width produced synthetic reference `LOCAL-MOCK-001`, correct 14 January date/time and pending confirmation receipt. Inspected `r2-client-recovery-320.png`; lower receipt content was not captured. No real booking or notification was sent.
- **C3 PARTIAL for transfer only:** New `c8ef181` Home image deferral is supported by source and builder's matched local throttle runs: initial Home transfer 315,941→229,456 B (−86,485 B), three cold runs per width. I inspected the settled intro image screenshot. LCP medians varied (320: 1,424→1,476 ms; 390: 1,548→1,496 ms), and click timing did not measure settled usability. I did not independently rerun performance or scroll reveal on integrated HEAD; general speed improvement remains unverified. Archify CLI browser-check receipt exists, but its `visualReview` says `not-requested` and is not independent visual proof.
- **C4 PARTIAL:** Prior live read-only options evidence supports four services, therapist choices, weekday hours and Sunday closure. R2 isolated recovery with a synthetic one-service fixture. Two-room collision, inbox delivery, hosted saves and public Shop/editorial propagation remain unverified.
- **C5 PARTIAL:** Browser actions, own captures and source review support this bounded verdict. No final acceptance JSON or full release acceptance is claimed.

## Earlier raw findings

| Finding | R2 disposition |
| --- | --- |
| Calendar clipping/cue | Previously fixed in R1; R2 offscreen keyboard focus stayed inside scroller. |
| Staff record collapse | Fixed in local R1/R2 mock; hosted state unverified. |
| Offscreen date keyboard traversal | Fixed locally at 320/390. |
| Options and availability error/recovery | Fixed locally at 320/390 with synthetic 503. |
| Pending request receipt | Fixed locally with synthetic POST; delivery unverified. |
| Product selection, 422 draft, retry/save focus | Fixed locally at 320/390; hosted and public propagation unverified. |
| Home LCP/click usability, long frame, native 200% zoom | Open/unverified. Transfer improvement is supported by matched local builder measurements only. |
| Inbox receipt, two-room collision, Shop/editorial sync | Unverified. |

**Next checks:** Independently rerun integrated Home scroll reveal and matched performance, including settled booking click-to-usable; capture lower receipt and native 200% zoom; check hosted Staff persistence, safe two-room collision, public Shop/editorial result and actual inbox receipt in an approved environment.

Evidence scripts and captures: `r2-client-check.mjs`, `r2-client-recovery-proof.json`, `r2-client-recovery-{320,390}.png`, `r2-product-check.mjs`, `r2-product-{failed,saved}-{320,390}.png`, `r2-booking-check.mjs`, and `r2-booking-*.png` in this directory. They copy inspected local harnesses with evidence paths and Staff port adjusted. The first attempt failed on copied Windows screenshot paths; I corrected those evidence paths and reran. Source basis: `src/booking.js`, `src/admin.js`, `src/admin.css`, `src/main.js`, `src/expanded-content.js`, current revision and `git diff 471465b..HEAD`.

IFP/OBT mapped each C1–C5 verb to reachable action, visible state, next step and recovery. EdenFM lessons 27/37/49/62/72/74/77 were consulted. My own official `mcp__sequential_thinking__sequentialthinking` call succeeded with public criteria; local MCP config identifies `@modelcontextprotocol/server-sequential-thinking`. No tool item ID was exposed.
