# Casa CMS operations acceptance contract

Scope: new Super Admin Records and activity view and its audit/export API. Preserve existing Casa admin styling, login, booking, product and notification flows. Routes: `/super-admin` and `/api/admin/audit`, `/api/admin/export`. Roles: Super Admin allowed; Staff and anonymous denied. Viewports: 390×844 and 1280×800, English, light/dark, keyboard access. This is implementation work; source checks alone cannot pass.

C1 A Super Admin can open Records and activity from the admin navigation, see a meaningful empty/loading/error state, and load older audit events in newest-first order without losing prior entries.

C2 A Staff member and an anonymous visitor cannot read the audit log or download the private export; denied responses do not expose customer data.

C3 Mutating CMS actions record actor, action, subject and time durably without storing passwords, session tokens or customer medical details in the audit entry.

C4 A Super Admin can explicitly acknowledge the sensitive download and receive a complete data export including records beyond the first batch. It excludes admin password hashes and sign-in sessions, and the UI explains that it is not a restorable backup.

C5 At both viewports the page remains readable and keyboard operable in light/dark modes. Errors permit retry, focus and status messages remain clear, and no horizontal clipping hides controls.

C6 Final evidence includes real browser entry/action/feedback/destination/recovery with route, viewport, source revision and inspected screenshots; isolated MySQL proof of persistence/export; and a fresh independent critic after repairs. No criterion is passed solely by build output.

Sections: heading orients the owner; activity panel answers who changed what; export panel offers a deliberate sensitive download; caveat distinguishes portability export from restorable backup. These are static reading surfaces, so no decorative motion is required.
