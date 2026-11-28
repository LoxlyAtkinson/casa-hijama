# Read-only production baseline

Observed 2026-11-28 through unauthenticated HTTPS GET requests to `https://casahijema.com/api/health` and `/api/booking/options`. The web browsing tool could not open these API URLs, so the local `Invoke-RestMethod` client was used. No production write or login was performed.

- Health returned `status: ok`, `database: ready`.
- Booking options returned `enabled: false`, `emailNotificationsReady: true`, timezone `Africa/Johannesburg`, no closed dates, and four active services with 60-minute buffers. The API did not return configured weekly off days because weekly hours have not been saved. This does not establish actual client hours or inbox receipt.
- The public site is serving an older production revision than the current feature branch; this read is only a baseline and cannot validate the new CMS work.

Next verification after release: compare the deployed revision and test the configured owner schedule, actual dated slots and controlled mail delivery. Keep live booking closed until those checks pass.
