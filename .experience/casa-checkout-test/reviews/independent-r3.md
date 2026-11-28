# C8 test checkout independent review — r3

Reviewer: `/root/checkout_blind_review` (read-only, independent of builder). Date: 2026-11-29. Frozen criteria: `../contract-and-section-map.md`. Prior raw verdicts: `independent-r1.md`, `independent-r2.md`. Scope is only the local disabled-by-default synthetic Yoco test adapter; no live payment acceptance is inferred.

## PM Filter

A customer must be able to read payment failure and recovery instructions in every supported theme. A complete log cannot compensate for an unreadable rendered page.

## Outcome Anchor

A customer follows a private order link through test checkout, returns to a truthful status, and can understand a signed failure, verified payment or expiry and contact the team.

## Verdict

**FAIL for scoped C5 visual acceptance; PARTIAL for overall synthetic test integration.** R1/r2 server and evidence-record defects were repaired, but the final dark-mode capture exposes a major readability failure. Parent CMS C8 remains open for independent merchant and live gates.

## What You Got Right

- **FACT:** The r1 signed-failure defect remains repaired: a signed `payment.failed` sets `PAYMENT_FAILED`; the page renders a distinct failure heading, same-checkout resume and contact choice.
- **FACT:** The r2 missing `expired-recovery` states are now present at 390 and 1280 CSS px. Invalid-link, contact form scrolled to action, saved enquiry with WhatsApp handoff, paid verified and dark/reduced-motion states are also present.
- **FACT:** `evidence/browser-log.json` contains 24 entries with route, timestamp, measured viewport, action, expected outcome, actual observed heading/control state, screenshot ID and source/bundle digests. All 24 referenced PNGs exist. I independently recomputed the source aggregate and dist aggregate as `fcdedb5283ca49bbb0b32fa33b0f6259929890f591cbbabf7ebe4fede75ccf13` and `c5127f198d5893125223c01fa35df3278bf65032c718cf2715f4820800cd9011`; both match the log.
- **FACT:** The mobile contact form can be scrolled to its button and the saved enquiry state shows a WhatsApp handoff. The fake checkout page is visibly fake and does not claim a real merchant transaction.

## What Is Wrong / Unproven

1. **P1 — dark payment page text is nearly unreadable (C5, composition/behavior).** I inspected `evidence/dark-reduced-390.png`, `dark-reduced-1280.png`, and `invalid-link-390.png`. The header/footer switch dark, but the payment main and status card remain light cream while their text and borders turn near-white. The failure instructions, amount, invalid-link message, refresh and contact controls are barely visible. `src/order-payment.css` sets `.payment-page` background to `var(--cream,#f7f5ed)` and `.payment-status` to a cream/white mix, while global `src/styles.css` changes `--ink` to `#edf5ee` under `data-theme=dark`; `--cream` has no dark override. This is visually observed, not merely inferred from CSS.
2. **P2 — synthetic evidence does not prove provider compatibility or production readiness.** The local fake gateway and hand-crafted signed webhooks cover the adapter's designed path. Actual Yoco sandbox response/webhook, merchant eligibility, inventory baseline, refunds/settlement, live customer/staff messaging and exact-host rollback remain unverified. The scope contract explicitly excludes production acceptance; preserve this boundary.

## Directive

Repair the payment surface colors in dark mode using the global theme surface/background/ink tokens or explicit dark overrides; ensure the status card, text, borders and secondary controls remain readable. Rebuild, rerun the disposable full browser journey, recapture both dark and invalid-link widths with final source/bundle hashes, inspect the screenshots, then seek fresh independent r4 review. Keep prior raw reports and keep test Pay disabled in production.

## Skills / Thinking Required

`master-review-agent` evidence-over-proxy protocol; mandatory experience acceptance method; actual rendered contrast review in light and dark modes.

## Evidence Required

Final 390/1280 dark failure and invalid-link screenshots with readable text and controls, measured viewport/action/result record, current hashes and no new regression in light checkout, failure, paid, expiry and contact states. Production merchant/provider evidence is a separate parent gate.

## Stop Conditions

Do not claim scoped C5 acceptance while a supported theme hides the customer status or recovery controls. Do not claim a real checkout from the fake provider path.
