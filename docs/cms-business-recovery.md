# Casa CMS business-data recovery

The Super Admin **Export business data** JSON can rebuild Casa business records into a fresh, isolated local MySQL database. It is a sensitive data export, **not** a full hosting backup. Keep it private and delete temporary copies when the rehearsal is complete.

## Scope

The restore imports products, services, therapists, orders and items, bookings and occupied slots, enquiries, body check-ins, site settings and content history, uploaded CMS images, notification history, staff account identities, and admin audit events. It preserves IDs and relationships. Image bytes and hashes are checked before import. Unsent or retryable email jobs become `UNKNOWN` with `RESTORED_NEEDS_REVIEW`, so a recovered app cannot automatically send old confirmations or reminders. Old inbox receipt codes and verified receipt flags are cleared; email delivery must be verified again. A new Super Admin credential is required; all other staff accounts are disabled until their passwords are reset. The recovery account must change its password on first sign-in.

The restored `booking_enabled` setting is forced off even if it was on in the export. The owner must review business hours, therapists, future bookings, email delivery and client notices before intentionally reopening live slots.

The export does **not** contain admin password hashes, login sessions, built-in site assets or video files, hosting configuration, database users, email gateway credentials, or a full database snapshot. Those require separate backups or fresh setup. If the export itself is missing, this tool cannot reconstruct those records.

The separate [full encrypted MySQL rehearsal](cms-full-mysql-recovery.md) preserves schema and rows in an owner-controlled encrypted artifact, then quarantines a disposable restore copy. It is not yet a verified GoDaddy snapshot or production rollback.

## Local rehearsal only

The script [restore-business-export.mjs](../scripts/restore-business-export.mjs) refuses a remote MySQL host, any database whose name does not begin `casa_restore_`, a populated database, a missing exact database-name confirmation, and an environment with email delivery enabled. Create a fresh local database with a unique `casa_restore_*` name, then run the script with `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `CONFIRM_RESTORE_DB`, `RESTORE_ADMIN_EMAIL`, and a **new** `RESTORE_ADMIN_PASSWORD` in the environment. Pass the private export JSON file path as the single script argument. Do not put passwords in command history, checked-in files, or support tickets. Use a local hidden-input launcher or a secure secret manager when performing a real recovery rehearsal.

The operator should review the JSON success summary, compare row counts to the export, sign in with the recovery account in the isolated app, inspect the booking calendar and shop records, and review `UNKNOWN` mail jobs before considering any live migration. The script itself never connects to production or publishes a site. Moving a recovered local database to hosting is a separate, controlled migration that needs a hosting backup, credential setup, media restoration, and a maintenance window.

## Automated proof

`server/tests/business-restore.mjs` creates two uniquely named local databases, exports from one, restores into the other, verifies booking relationships, password reset behavior and mail hold, rejects a remote host and repeat import, then opens the restored app in a local headless browser. The browser verifies that the former admin cannot enter, the recovery Super Admin must change the temporary password, the dashboard shows live booking off, and a recovered appointment and product appear. The test removes both databases. It requires `TEST_DB_PASSWORD` for the isolated local MySQL test container and writes no export fixture to the repository. Browser screenshots with fictional test data are under `.experience/casa-cms-recovery/evidence/`.

The local browser run writes `browser-log.json` beside its screenshots with route, state, viewport, timestamp, source revision and build hash. It does not prove a complete hosting recovery or restoration of built-in site assets and videos.
