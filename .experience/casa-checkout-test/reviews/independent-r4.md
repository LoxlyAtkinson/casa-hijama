# C8 test checkout independent review — r4

Reviewer: `/root/checkout_blind_review`, independent and read-only. Date: 2026-11-29. Frozen criteria: `../contract-and-section-map.md`. Prior raw findings remain in `independent-r1.md` through `independent-r3.md`. This is a local synthetic test-mode review only.

## PM Filter

The test order status must be readable and truthful in light and dark modes; the regular Shop request must still work when the test feature is off.

## Outcome Anchor

A visitor can follow a private order link through a test checkout and see verified, failed or expired status with a reachable contact path, while ordinary Shop requests remain usable without test configuration.

## Verdict

**PARTIAL for the scoped test increment.** The r3 dark-mode defect is repaired and the enabled synthetic checkout journey is well evidenced. C6's disabled-configuration Shop fallback is still unverified in a browser, so I cannot issue a full scoped PASS or judge-authored PASS record. The parent C8 live-commerce gate is independently open.

## What You Got Right

- **FACT:** I visually inspected final `dark-reduced-390.png`, `dark-reduced-1280.png`, `invalid-link-390.png` and `invalid-link-1280.png`. The payment main and status card now use dark backgrounds with readable light text, clear amount/status and visible refresh/contact actions. The r3 near-white-on-cream failure is gone. `src/order-payment.css` has an explicit dark page/card palette.
- **FACT:** The existing light screenshots still show readable failure, paid, expiry and contact states. The mobile contact form can scroll to Save enquiry; its saved state offers a WhatsApp handoff. The fake provider redirect and return remain truthful about payment verification.
- **FACT:** `evidence/browser-log.json` has 24 timestamped route/viewport/action/expected/actual/screenshot records. Every referenced image exists. I recomputed the same nine-file source digest and aggregate dist digest, obtaining `f1c2d2eda94455e61a6df6bb91edfc542a010dd3fcae2aa24fda7227c75d6f86` and `6d1f0329acdf574c525af406e34f8d9e95941a3a4c1b8948722ea9ed99494be5`, matching the log. All records report no page errors or horizontal overflow. The recorded 390/1280 dark page/card text contrast values are 15.21:1 and 12.79:1; the screenshots independently support readability.
- **FACT:** Source configuration requires an explicit `CASA_YOCO_TEST_CHECKOUT_ENABLED=true` and valid test credentials. Without them `checkoutAccessToken` returns null and `server/public-api.mjs` omits the test access field. This supports the intended fallback wiring but is not a browser outcome proof.

## What Is Wrong / Unproven

1. **P1 evidence gap — disabled-config Shop request fallback (C6).** The current `server/tests/test-checkout.integration.mjs` forces test checkout on, and all 24 browser records use that enabled server. `progress.md` explicitly says the disabled-config fallback screenshot was not captured. The contract requires the existing Shop request journey to remain intact when test settings are missing. Source wiring makes that likely, but the mandatory experience method requires browser entry → action → feedback → destination for this changed journey. A live/preview database must not be used for this probe; a disposable local database suffices.
2. **Production boundary remains open (parent C8).** No real Yoco sandbox response/webhook, merchant/fee approval, stock baseline, settlement/refund workflow, inbox proof, exact-host rollback or live payment acceptance is present. The fake gateway and local MySQL run do not prove those outcomes. This is outside the scoped test contract and must stay unclaimed.

## Directive

On the same frozen source/build, start a disposable app with test checkout disabled or missing credentials. In a browser at 390 and 1280 CSS px, follow Products → bag → order request → saved confirmation → WhatsApp handoff and verify that no test checkout/status link appears. Record route, timestamp, viewport, actions, expected/actual, screenshots and source/bundle hashes. Recheck the enabled path only if implementation or shared bundle changes. Seek a fresh independent r5 review. Keep live Pay off.

## Skills / Thinking Required

`master-review-agent` evidence-over-proxy review and mandatory experience acceptance gates.

## Evidence Required

Disposable disabled-config Shop browser captures and log, final hash binding, no accidental test status field/link, ordinary order request persisted and WhatsApp URL present. Parent production gates remain separate.

## Stop Conditions

Do not call C6 PASS from source or an enabled-only synthetic run. Do not call parent commerce complete from a test-mode local integration.
