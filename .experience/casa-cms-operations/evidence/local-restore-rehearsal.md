# Local business restore rehearsal

Date: 2026-11-28. Source branch: `codex/commerce-cms` before final integration commit. Environment: isolated local Docker MySQL (`casa-cms-test`, loopback port 3307), two uniquely named temporary `casa_restore_*` databases. No production database or customer inbox was touched.

Command: `node server/tests/business-restore.mjs`, with `TEST_DB_PASSWORD` supplied only in process environment from the local test container and removed immediately afterward.

Observed result: exit code 0; `Business recovery: local blank-target guard, export import, relationship, admin reset and mail hold passed.` The test covers imported booking/service/slot relationships, fresh recovery Super Admin and forced password change, disabled prior accounts, pending mail held as UNKNOWN, remote/populated target refusal and failed-import rollback. After adversarial review, a second run at the guarded source revision also asserted that an exported `booking_enabled=true` becomes `false` in the restored database; exit code 0. This is source/database evidence only, not a full browser or live recovery acceptance.
