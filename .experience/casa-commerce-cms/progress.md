# Commerce CMS progress

Active contract: `contract-and-section-map.md`. Decision evidence: `decision.md`.

Implemented locally: server order transition guard, method/amount/reference required for a staff-paid entry, refusal for unknown-priced items, exact-subtotal collection reconciliation, and delivery payment hold until a final total exists. Structured staff payment evidence and its time are retained in the private audit event and displayed on the order card alongside an explicit no-gateway-verification disclosure. Admin options show only valid next states. No production deploy or payment-provider integration.

Checks: `node --test server/tests/order-lifecycle.test.mjs` passes (2 tests, including low/high mismatch and delivery refusal). An earlier isolated browser run passed the state journey and showed the saved structured record, but a fresh build/recapture is required after the exact-subtotal repair. The first browser assertion failed because Playwright's `isDisabled()` did not reflect a native disabled `<option>`; checking the DOM property resolved the harness error. Retain reviewer reports in `reviews/` and browser captures/logs in `evidence/`.

Open requirements: owner gateway/fees and policy decisions; final priced delivery/discount quote, stock reservation, provider webhook validation, refunds, settlement reconciliation and end-to-end purchase verification. Exact next step is isolated browser/DB recapture of the repaired admin payment path, then fresh independent review. The current manual entry cannot satisfy paid checkout.
