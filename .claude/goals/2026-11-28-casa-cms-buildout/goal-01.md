# Goal 01 - Client-operable Casa CMS

Packaging state: EXECUTABLE BUNDLE. Read `goal-conditions.md`, `progress.json`, then `MASTER-PLAN.md`.

## 1. Primary Objective
Casa staff can configure and run bookings, enquiries, products, orders, website content, notifications and team accounts in one secure CMS, and see the correct public result without developer intervention. Visitors can book or enquire and see an accurate confirmation and next step. Superadmin can control access and recover from mistakes.

## 2. Starting Condition
The app has admin navigation and database tables for several domains; these prove structure only. The existing booking review has an outstanding inbox receipt. Live booking hours were intentionally left for the client to configure. Baseline functionality, permission boundaries, checkout design and content editing breadth remain to be verified. Preserve the implemented public journeys and prior evidence; do not re-derive facts already proven unless a changed dependency invalidates them.

## 3. Scope and Non-goals
In scope: capability audit; role/access control and audit; dashboard; booking setup/availability/appointments; customer messaging/WhatsApp/check-ins; catalogue/media/stock/orders/payment decision; public content/media/preview/publish; migration/export/backup; operational monitoring; final acceptance. Out of scope: paid WordPress/Shopify dependency, purchase of services without an owner decision, medical diagnosis, or replacing the visual brand as a side effect.

## 4. Inputs and Methodology
See `methodology-receipts.md`, `phase1-worksheet.md`, `.experience/experience-acceptance.md`, current source and `.experience/casa-booking-setup/reviews/implementation-r6.md`. Re-read only the relevant source and skill before each domain implementation.

## 5. Skill Orchestration
| Stage | Skill/tool | Purpose and invocation |
|---|---|---|
| All | `outcome-based-thinking`, `source-code-context` | Define actor verbs and trace real code before changing it |
| Foundation | `build-custom-cms`, `defense-in-depth`, `database-verification` | Model content/permissions, protect data, prove persistence |
| Booking | `browser-testing-with-devtools`, `database-verification` | Verify time selection, conflicts and admin edits end to end |
| Commerce/content | `build-custom-cms`, `design-loop` | Operational catalogue/editor and composed public result |
| Release | `master-review-agent`, mandatory experience acceptance | Fresh blind judgement, repair, regression and release proof |

## 6. Phase / Step / Action Contract
| Phase | Actions | Outcome and evidence | Failure action |
|---|---|---|---|
| 0 Baseline | Inventory every admin control, route, role, data flow, empty/error state; freeze C1+ acceptance contract | Verified capability/gap matrix and browser traces | Trace missing route/data and revise tasks |
| 1 Foundation | Repair auth, staff roles, first sign-in/change password and sessions | Allowed/denied role journeys | Investigate permission failure, repair, rerun |
| 1b Operations | Complete access logs, dashboard, backup and safe migrations | Durable records and recovery exercise | Trace persistence/recovery failure, repair, rerun |
| 2 Booking | Complete editable treatments, durations, gaps, hours, off days, date closures, day-specific slots, therapist/room capacity, request/reschedule/cancel/conflict states | Client edit changes public slots; correct session span and confirmation | Trace availability calculation and transaction |
| 3 Communications | Complete enquiry/check-in inbox, WhatsApp handoff, transactional request/confirmation/reminder templates, retries and admin controls | Visitor/staff see results, persisted data and authorized inbox receipt | Inspect outbox/provider/inbox, repair, rerun |
| 4 Commerce | Complete product/media/category/variant/price/stock lifecycle, cart/order management, fulfilment and owner-selected payment route; specify shipping/pickup, cancellation, refunds and tax as applicable | Customer and staff complete a real isolated paid checkout journey, or owner formally changes the objective to order requests | Reconcile totals/stock/payment state; repair |
| 5 Content/ops | Edit home/service/shop copy and media, preview/publish/version/rollback; exports, monitoring and recoverability | Public site matches saved preview and rollback restores prior state | Inspect publication cache/versioning and repair |
| 6 Acceptance/release | Cross-role desktop/mobile/keyboard/error/regression and independent blind review; stage, deploy, production smoke | All C criteria pass with final evidence and no unresolved high findings | Repair and rerun affected plus regressions |

## 7. Evidence and Anti-Proxy Contract
| Claim | Insufficient proxy | Required evidence |
|---|---|---|
| Staff changes availability | Admin form saved/HTTP 200 | Browser save, persisted schedule, public slot update and conflict rule |
| Booking communication works | Outbox `sent` row | Authorized recipient inbox receipt and accurate content |
| Shop sells products | Product cards, WhatsApp request or cart mock | Controlled paid checkout and staff fulfilment journey with correct money/stock, plus applicable delivery, cancellation/refund and tax states |
| CMS is secure | Login page or unit test alone | Role allow/deny, private-record access denial, audit record |
| Content is published | DB row | Preview and live public render, cache/version/rollback |

False PASS attacks: counting menu items as capabilities, treating a preview as production, a provider API accept as inbox delivery, or a build as UX verification. Each is closed only by observed actor actions and destination state.

## 8. Post-action States
Every save shows persisted value and success or actionable error. Every booking selection shows treatment duration and exact occupied span; conflicts remove or reject the slot. Every order shows status and next staff/customer action. Every message shows dispatch state and retry path. Every publish shows the public version and rollback route. Every permission denial explains access without leaking data.

## 9. Regression / Do-Not-Break
Preserve current Casa identity, public routes, booking privacy, 3D body interaction, WhatsApp number configuration, existing orders and historical records. Test focused domain change, impacted public/admin journeys, desktop and narrow layouts, keyboard/reduced-motion where relevant, and production read-only smoke before release. Run migrations on isolated data first; retain rollback/backup evidence.

## 10. Owner Gates and Safety
| Gate | Criticality | Why | Blocks | Resume condition |
|---|---|---|---|---|
| Business hours and staff capacity | PASS-blocking outcome gate for live booking | Owner must choose real operations | Opening live slots | Client-configured values observed in CMS |
| Payment provider/fees | PASS-blocking outcome gate | Financial provider choice | Commerce PASS | Recorded choice and authorized sandbox; order requests alone require an explicitly revised objective |
| Sender/domain and recipient access | PASS-blocking outcome gate for live email delivery | External account/control | Delivery PASS | Verified authorized inbox receipts |
| Production publish | Release-only gate | Must satisfy acceptance | Release | Final independent review and deployment permission already given |

Do useful independent work while a gate waits. No invented hours, secret exposure, customer message or paid purchase to shortcut a blocker.

## 11. Progress, Evidence and Recovery
`progress.json` is authoritative; update it with `MASTER-PLAN.md` and evidence in the same step. For any stuck item, investigate the root cause from code/logs/data, repair, rerun the failed check, and repeat. Before owner questions use the actual Sequential Thinking MCP, then EdenFM OBT documents 27, 37, 49, 62, 72; ask only through the official user-input tool. Record blocker WHAT, WHY, EVIDENCE, ATTEMPTS, OWNER, EXACT ACTION and RESUME CONDITION. Never mark PARTIAL/BLOCKED as PASSED.

## 12. Validation
Use isolated DB plus real browser for functionality; database verification for persistence; actual inbox for email; provider sandbox/controlled payment for settlement; independent visual and source critics; a deliberately broken fixture to show validation catches an unavailable/conflicting slot or wrong role. Final acceptance follows `.experience/experience-acceptance.md` with captured route/state/viewport/revision.

## 13. Completion Conditions
Every in-scope task and explicit gate task in `progress.json` PASSED; owner gates closed for the chosen release; source and browser evidence aligns; all original outcome verbs proven; no unresolved high/critical independent findings; production smoke observed. A WhatsApp/order-request path is an interim state and cannot satisfy the selling outcome; excluding paid checkout requires an explicitly revised owner objective with changed acceptance, and the current goal remains PARTIAL.

## 14. Handoff
Begin at task `CMS-01`. Carry the evidence ledger and unresolved findings across context changes. Read `MASTER-PLAN.md` and `progress.json` before resuming. Do not silently replace the objective or self-certify the final UI.
