# Casa booking email receipts

The Notifications screen distinguishes a healthy background worker, a gateway acknowledgement, and an actual inbox receipt. Only the last one demonstrates that a controlled message reached the approved inbox. It does not prove every appointment email was delivered.

## Controlled test

1. A Super Admin selects `casahijama.cpt@gmail.com` or an address in the server's `CASA_EMAIL_TEST_RECIPIENTS` allowlist and confirms the external send.
2. The server sends a test email through the local GoDaddy gateway. Its subject and body include a nonsecret test ID so the recipient can match the email to the CMS form. Its 12-character one-time code expires after 30 minutes. The code is not returned by the CMS API; the inbox owner enters it into the browser.
3. The inbox owner reads the email and enters the code in Notifications. Five wrong attempts close that code. A successful verification records the address, time, and an audit event. It does not create an appointment or send a customer message.

An `ACCEPTED` gateway status is not an inbox receipt. A timed-out gateway response is `UNKNOWN`; if the email still arrived, the valid code can verify receipt. If the code expired or attempts ran out, send a new controlled test. The server allows one unexpired test per address and no more than six test-send attempts in a rolling hour across the Casa site. It limits wrong attempts per code and rate-limits verification requests.

## Booking readiness

The existing booking worker health gate remains separate. Before opening live booking, the client must save real hours and therapist availability. Staff and customer request, confirmation, and reminder templates also need authorized end-to-end checks in actual recipient inboxes. A controlled test code is a first delivery proof, not full C6 acceptance.

Business-data restore clears old code hashes and verified receipt flags, since an inbox receipt from a former installation does not prove the recovered installation can send mail.
