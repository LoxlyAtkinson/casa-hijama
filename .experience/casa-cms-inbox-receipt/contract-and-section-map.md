# Controlled inbox receipt acceptance contract

Parent: `.experience/casa-cms-buildout/contract-and-section-map.md` C6 and C11. This scoped check covers `/super-admin` and `/admin` Notifications at 1280×800 and 390×844 CSS px, English. It uses a disposable local database and fake loopback email gateway; no real messages or production data. It does not claim real Casa or customer inbox delivery.

C1 The Super Admin can submit an allowlisted test address with explicit consent and see a pending test in Notifications. The same test ID appears in the fake email subject/body and CMS code form. A second active test to the same address is rejected with a recovery message and sends no email. Six attempted sends can be persisted within an hour; a seventh is refused with inline retry guidance and no gateway handoff. The one-time code appears only in the mail delivered to the fake gateway, not in CMS markup or the status API before the user types it.

C2 A wrong code is rejected with inline recovery and no verified record; a correct code records verified time and an audit event without storing the code; an expired code is rejected with a new-test next step.

C3 Staff sees notification history but no controlled-test or proof controls and cannot call the verification endpoint directly.

C4 The affected Notifications form, pending, error and verified states remain readable and operable by keyboard at 390 and 1280 CSS px without horizontal overflow or page errors.

## Section map

| Surface | Purpose | Neighbour and treatment |
|---|---|---|
| Notification heading and worker state | Orient staff to gateway health; explicitly distinguish acceptance from receipt | Static above job list for accurate status reading |
| Job list | Review booking mail outcomes and retries | Precedes Super Admin test panel; restrained status cards |
| Controlled test panel | Send only to an allowlisted inbox with consent | Super Admin only; after job list |
| Inbox receipt panel | Verify possession of the received code or recover from wrong/expired code | Adjacent to test history; static form and inline feedback |

This scoped contract is an implementation and evidence target. Its local fake-gateway proof cannot satisfy the parent contract's real controlled staff and customer inbox receipts.
