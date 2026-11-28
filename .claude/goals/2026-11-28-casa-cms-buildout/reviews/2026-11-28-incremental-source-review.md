# Incremental adversarial source review — 2026-11-28

Scope: this turn's working-tree changes. Reviewer: fresh read-only `cms_acceptance_inventory` agent. This is not final experience acceptance and did not verify real inbox delivery.

| Finding | Initial severity | Repair / residual |
|---|---|---|
| Bag quantity `+` exceeded finite stock even though Add was capped | P1 | Both paths now use `maxQuantity`; source recheck passed. Final rendered shop check owed. |
| CMS contact email updated only first public link | P1 | `querySelectorAll` updates all matching links; source recheck passed. Browser check owed. |
| Quote form could reload before quote readiness | P2 | Native submit prevented first; source recheck passed. |
| Ambiguous manual booking retry could show edited details never saved | P1 | Server returns persisted message/contact; confirmation uses those and warns on edited contact. Isolated MySQL replay and Playwright retry checks passed; final rendered acceptance owed. |
| Preferred-time enquiries do not enqueue staff booking email | P1 OPEN | `createEnquiry` persists to CMS only; staff sees it there, and WhatsApp is optional. Add durable staff notification path and verify actual inbox before CMS-04 PASS. |
| Public contact email is separate from booking-notice recipient | P2 | CMS label now explicitly says booking notices still go to Casa Gmail. Independent browser clarity check owed. |

No final reviewer PASS is claimed. The mandatory `.experience/experience-acceptance.md` gates, including rendered evidence and a blind final judge, remain open.
