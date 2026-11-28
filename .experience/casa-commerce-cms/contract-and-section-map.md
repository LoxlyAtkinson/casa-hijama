# Commerce CMS increment — contract

C1 The public shop remains an honest order request until a verified provider checkout is connected. Preserve Casa's catalog, cart, WhatsApp handoff and visual identity.

C2 Admin orders move in a clear sequence: requested, confirmed, awaiting payment, paid, fulfilled; cancellation is possible before payment. A staff member may record a payment only with method, amount and reference, after all items are priced and a collection payment exactly matches its recorded item subtotal. Delivery remains pending until a final total can be recorded.

C3 The interface distinguishes a staff payment entry from automatic provider verification, displays its method, amount, reference and time after saving, and rejects invalid transitions on the server even if a client bypasses the UI.

C4 The implementation must not contact a payment provider, create a merchant account, take money, or change production data. Verify locally with isolated tests and browser evidence before acceptance.

## Affected surface and section map

Entry: `/admin` → Orders, as STAFF or SUPER_ADMIN, desktop and narrow mobile widths, English. Existing navigation, order summary, status badge, contact action and empty state remain. The status control now presents only permitted next states. Selecting Paid reveals method, amount and reference inputs adjacent to Save; they are static to support careful entry. Existing paid/fulfilled rows carry a staff-managed status warning. Errors stay on the admin form; recovery is to select the next step or correct the evidence. Motion is unnecessary for financial data entry and reduced-motion users.

Change list: (1) server transition validation, (2) structured manual payment evidence in the private append-only admin audit trail and order card, (3) admin field and status guidance, (4) provider decision record and tests.
