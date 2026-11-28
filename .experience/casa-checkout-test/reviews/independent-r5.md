# C8 test checkout independent review — r5

Reviewer: `/root/checkout_blind_review`, independent read-only judgment. Date: 2026-11-29. Frozen scope: `../contract-and-section-map.md`. Prior raw reports `independent-r1.md` through `independent-r4.md` remain preserved. The shared worktree and synthetic provider are disclosed limits; this is **not** a live payment approval.

## PM Filter

The local test checkout must tell the customer what happened and preserve the ordinary order request whenever test payment is off. Provider and merchant launch gates remain separate.

## Outcome Anchor

A customer can request an order without payment settings, or use a private test checkout after staff approval, and see truthful pending, failed, verified and expired states with a recovery route.

## Verdict

**PASS for the frozen, disabled-by-default local synthetic test checkout increment C1–C6.** Parent CMS C8 remains incomplete: no real merchant/provider, live settlement/refund, stock reconciliation, public messaging or exact-host rollback evidence exists.

## What You Got Right

- **FACT:** The final enabled browser log has 24 source/bundle-bound 390/1280 states covering private-link entry, fake hosted click/redirect, return pending, signed failure/retry, keyboard contact and saved enquiry with WhatsApp handoff, invalid link, dark/reduced-motion, verified paid, expiry review and expired recovery. I inspected dark, invalid, failure, paid, expired and contact screenshots. The r3 dark unreadability is gone and the recovery actions are visible.
- **FACT:** The disabled-config log has eight 390/1280 states. I inspected Shop entry, bag, saved request and intercepted WhatsApp screenshots. The saved request visibly contains a reference and visitor-initiated WhatsApp action with no test checkout link. The test asserts that the API omitted an access token, the order persisted in disposable MySQL, and payment attempt count stayed zero. No real WhatsApp message was sent.
- **FACT:** Both logs identify exact same source digest `f1c2d2eda94455e61a6df6bb91edfc542a010dd3fcae2aa24fda7227c75d6f86` and bundle digest `6d1f0329acdf574c525af406e34f8d9e95941a3a4c1b8948722ea9ed99494be5`. I independently recomputed those digests from current files; they match. All 32 referenced PNGs exist; browser logs report no page errors or horizontal overflow.
- **FACT:** Source guards enforce priced collection after staff Awaiting payment, token access/age, snapshot and provider field matching, signed bounded raw webhook, idempotent event handling, expiry-review hold and late-success exception. The disposable fake-gateway/MySQL integration exercises the main positive and adverse transitions. Enabled and disabled browser evidence covers the changed public journeys.

## What Is Wrong / Unproven

- **Open parent C8 gate, outside this frozen increment:** Casa has not selected and verified a real merchant account or product eligibility; no actual Yoco sandbox transaction/webhook, fee/tax/refund and settlement policy, real stock baseline, production email, deployment artifact or full rollback rehearsal is proven. The app must keep live Pay off. The synthetic pass cannot be described as a working live store.
- **Known procedural limit:** Shared files and generated fake gateway were available to the reviewer; independence is an adversarial judgment over frozen criteria and rendered evidence, not a blind production user study.

## Directive

Retain this local synthetic PASS as a development milestone. Advance parent C8 only through merchant/provider selection, real sandbox verification, inventory/policy decisions, staging rollback and live customer/staff proof. Keep the test adapter disabled on shared/production infrastructure until those gates pass.

## Skills / Thinking Required

`master-review-agent` evidence-over-proxy protocol and mandatory experience acceptance. Production verification must use real provider and business evidence.

## Evidence Required

Scoped evidence: `../evidence/browser-log.json`, `../evidence/disabled/browser-log.json`, their 32 PNG captures, the two disposable integration tests, current source/bundle hashes and this independent raw review. Parent live evidence is separate.

## Stop Conditions

Invalidate this scoped verdict if changed source or bundle hashes no longer match the captures. Never interpret the fake gateway, intercepted WhatsApp or disposable database as a live payment, delivered message or inventory reconciliation.
