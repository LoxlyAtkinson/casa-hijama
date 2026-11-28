# Independent recovery review — raw report

Reviewer: `/root/cms_recovery_critic` applying `master-review-agent`. Captured before the booking-off repair. This verdict is retained and is not superseded by editing its text.

## PM Filter

The recovery path matters because a restored CMS must remain safe until the team verifies its configuration.

## Outcome Anchor

The Super Admin can restore business records into an isolated database, sign in with a new credential, and review the recovered data before operations resume.

## Verdict

**PARTIAL.** The isolated restore works for the tested records, but one operational safety guard is missing and full recovery remains unverified.

## What You Got Right

- **FACT:** Export and restore cover the same 18 business tables.
- **FACT:** The launcher refuses remote hosts, populated targets, unexpected database names, and enabled email delivery.
- **FACT:** The isolated test proves key record links, a new forced-change Super Admin password, disabled old accounts, held pending mail, and rollback after a failed import.
- **FACT:** The guide clearly excludes passwords, sessions, media, hosting configuration, and provider credentials.

## What Is Wrong / Unproven

- **FACT — high priority:** Restore copies `site_settings.booking_enabled` unchanged. The test exports it as `true` and never checks that it becomes false. If the recovered database is later attached to an app with a healthy email worker, public booking can reopen before staff verify hours, accounts, and configuration. `server/business-restore.mjs:87`, `server/tests/business-restore.mjs:37`.
- **FACT:** The test populates only a small subset of the 18 tables. Its pass does not prove a full production-sized export, all relationships, a browser sign-in, or a complete hosting recovery.
- **INFERENCE:** The guard against an accidentally reopened calendar should be part of the restore transaction, then documented as requiring deliberate reactivation.

## Directive

Force `booking_enabled=false` during restore; assert it in the isolated test and explain the review and re-enable step in the guide. Then rehearse recovery with representative records across the exported domains and verify the restored CMS in a browser.

## Skills / Thinking Required

Database verification and the project’s experience acceptance method.

## Evidence Required

A fresh isolated test showing the calendar disabled after import, browser sign-in and record inspection at the recovered revision, and a separate plan for media and hosting configuration. A local restore test cannot establish live disaster recovery.

## Stop Conditions

Do not mark CMS recovery or the full CMS goal complete until the missing guard is fixed and the required recovery evidence is collected.
