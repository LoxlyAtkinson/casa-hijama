# MASTER PLAN - Casa CMS buildout

## Bigger Goal
Casa staff can run the business from the existing CMS and visitors see correct public results. The contract is `goal-01.md`; the short activation block is `goal-conditions.md`.

## Source Of Truth
Structured progress: `progress.json`. Evidence: `evidence-ledger.md`. Decisions: `decision-register.md`. Methods: `methodology-receipts.md`.

## How To Follow This Document
Read `progress.json`; start the first unfinished task with met dependencies. Load its skills and current source, perform the user-facing action, prove the result with the specified evidence, then update progress, this plan and evidence in the same step. Partial/blocked is never PASSED. Work the next independent task if a prerequisite waits; return when its recorded condition is observed. Final review depends on every material domain and owner gate.

## Stuck And Question Protocol
Owner instruction: “If you get stuck on anything follow 3x steps. 1. Ask than investigate what is the problem and the route cause. 2. Repair it ; 3. Loop Until repaired.” Operationally, investigate root cause using logs/code/data, repair it and rerun until the check passes. Before any question to the owner, use the actual Sequential Thinking MCP (repair access to it if unavailable), then OBT documents 27, 37, 49, 62, 72 under `C:/Users/loxly/Desktop/Projects/Loxly - Personal Projects/Edenfm Referral Platform 1/eden-details-hub-main/Learnings/process-improvements`. Ask only through the official user-input tool. Do not hand routine execution to the owner.

## Status Legend
NOT STARTED, IN PROGRESS, REVIEW, PARTIAL, FAILED, BLOCKED, PASSED.

## Sequence and gates
| Order | Task | Required proof | Status |
|---|---|---|---|
| 1 | CMS-01 Baseline and frozen contract | `baseline-capability-matrix.md`; numbered C1–C12 contract frozen in `.experience/casa-cms-buildout/`; full authenticated browser inventory owed | IN PROGRESS |
| 2 | CMS-02 Access foundation | Isolated role/password test passed; browser proof owed (E8) | IN PROGRESS |
| 2b | CMS-08 Operations | Audit/export (E15), guarded local restore and browser rehearsal (E17–E18); full hosting/media backup owed | IN PROGRESS |
| 3 | CMS-03 Booking | Manual enquiry and slot-selection checks passed; staff/public and DB proof owed (E9) | IN PROGRESS |
| 4 | CMS-04 Communications | Preferred-time notice queued/delivered to fake gateway (E13); real inbox receipt owed | IN PROGRESS |
| 5 | CMS-05 Commerce groundwork | CMS additions/stock (E10), guarded manual payment record (E19); gateway and final commerce proof owed | IN PROGRESS |
| 5b | CMS-09 Paid commerce (after CMS-G3) | Authorized checkout/settlement and fulfilment | NOT STARTED |
| 6 | CMS-06 Content and publishing | Draft/publish/rollback plus Home/Treatments/Information/FAQ and approved assets (E14, E20); upload/library and full-page fields owed | IN PROGRESS |
| 7 | CMS-G1/2/3 Owner gates | Client schedule, verified mail receipt, selected payment path | NOT STARTED |
| 8 | CMS-07 Final independent acceptance | Fresh critics, repaired findings, production smoke | NOT STARTED |

## Owner Gates
| Gate | Criticality | Blocks | Status | Resume condition |
|---|---|---|---|---|
| Real business schedule | PASS-blocking outcome gate for live booking | Live availability | OPEN | Client config saved and observed |
| Online payment selection | PASS-blocking outcome gate for paid checkout | Charging | OPEN | Decision and authorized provider sandbox |
| Sender/inbox access | PASS-blocking outcome gate for email claim | Delivery acceptance | OPEN | Controlled real inbox receipts |
| Production release | Release-only gate | Deploy | OPEN | Acceptance and existing authorization verified |

## Final Dependency Closure
CMS-07 depends on CMS-01 through CMS-06, CMS-08/09 and explicit CMS-G1/2/3 gate tasks. CMS-09 itself depends on CMS-G3, preventing checkout implementation before the provider/policy decision. Record closed gates and final proof in `evidence-ledger.md`; do not infer closure from a source commit.

## Critic / Review Index
Fresh blind review required after implementation, with frozen criteria, final rendered captures and observed interactions. Preserve raw report; repair findings and re-review. Goal-bundle review receipt, if any, belongs in `methodology-receipts.md`.
