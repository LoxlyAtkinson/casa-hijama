# Casa test checkout increment contract

This implements a disabled-by-default Yoco **test-mode** path for the existing Casa order request. It preserves the current public Shop, WhatsApp handoff, staff order states, brand, and disabled production Pay state. It does not authorize or simulate a real sale, and cannot satisfy parent CMS C8 until merchant, inventory, policy, settlement, refund, and live proof exist.

C1 A priced collection request can become eligible only after staff confirms it and moves it to Awaiting payment. The customer must hold an unguessable order access token. Delivery, unknown prices, zero/under-R2 totals, old requests without a token, and orders past access expiry cannot start checkout.

C2 The server freezes an exact item/quantity/price/total snapshot, starts at most one active test checkout, validates provider ID, amount, currency, test mode and redirect host, and reuses the active attempt on a repeated click. The browser never sees the secret key.

C3 A bounded raw-body webhook rejects invalid signatures or old timestamps, records signed event IDs once, compares checkout ID, amount, currency and mode, and marks PAID only after a verified `payment.succeeded`. A browser return, `checkout.completed` lookup, duplicate, wrong payment or status race cannot mark paid.

C4 A signed expiry puts the attempt into an expiry-review state; stock remains held while a late in-progress payment is possible. A provider-confirmed expiry after a conservative grace can release the hold. A later success after release is a private payment exception requiring staff resolution, never silent fulfilment.

C5 The customer status page explains test-only payment, exact collection subtotal, pending verification, expiry, failure and contact recovery at 390 and 1280 CSS px, by keyboard and with reduced motion. The order access token is removed from the address bar before any hosted redirect; no customer personal data appears in status responses.

C6 Disabled/missing test configuration leaves the existing Shop request journey intact. Disposable MySQL and fake loopback gateway verify the server flow; source/browser evidence is bound to the tested revision. Independent judgment is required before any scoped completion claim.

## Surface and section map

| Surface | Entry and purpose | Neighbour and treatment |
|---|---|---|
| Shop bag success | Existing saved request and WhatsApp handoff | Adds a conditional test-status link only for a new eligible request; static, no sales claim |
| Order payment page | Bearer link from saved request, later revisited after staff review | Shows reference, frozen total and current state; static payment status and explicit refresh/contact recovery |
| Hosted Yoco test checkout | Server-created redirect after eligible order and consent | External test page; return goes to pending verification, never paid from URL |
| Staff Orders | Existing review and manual evidence | Active provider attempt blocks competing manual paid/cancel actions; exceptions must be visible before release |
| API/webhook | Private stock/payment transition | No decorative motion; bounded signed input, idempotent database state |

No live payment, merchant signup, real inbox send, production deployment or public DNS change is part of this increment.
