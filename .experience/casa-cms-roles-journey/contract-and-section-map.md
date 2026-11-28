# Casa CMS role and account acceptance

Scope: the existing `/super-admin` and `/admin` English portals at 1280×850 and 390×844 CSS pixels. The goal-wide contract is `.experience/casa-cms-buildout/contract-and-section-map.md` C1, C10 and C11. This is a scoped browser verification, not full CMS acceptance.

R1 Super Admin signs in, sees the account list, creates a staff account and receives saved feedback. Empty and populated lists remain readable at desktop and phone widths.

R2 Staff signs in with a temporary password, sees the required change screen, cannot open the workspace first, changes the password and signs in again.

R3 Staff cannot see account or operations navigation and the server denies account, audit and private export requests.

R4 Super Admin resets the staff password and later disables access. Each action revokes existing sessions and produces clear account status; an in-flight staff workspace action returns to sign-in with session-ended feedback, and old or disabled credentials do not work.

R5 Super Admin can open Records & activity, recover from an activity load error, read the audit and download an export of disposable test data with visible feedback. Staff cannot enter the section or call its private routes. Keyboard submission and phone overflow are checked on the affected screens.

The account section follows the dashboard in the Super Admin navigation and uses static forms to keep permission states readable. The required-change screen replaces the workspace until completion. The staff portal excludes Super Admin-only destinations. Loading, session-expiry and incorrect-credential fallbacks remain required for full acceptance.
