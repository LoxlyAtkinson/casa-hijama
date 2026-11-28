# WhatsApp enquiry acceptance contract

Date: 2026-11-28. The Casa site already has WhatsApp links; this addendum adds a separate intake button and saved enquiries.

## Outcome

The existing contact number is +27 83 873 8292, stored as `27838738292` in site settings. A visible separate WhatsApp icon opens a short contact form. The visitor gives name, email and enquiry category, may add phone/context, and agrees to be contacted. The server saves the enquiry before the visitor can continue to WhatsApp with a tailored prefilled message. Staff can see and mark enquiries in the CMS. No automatic outgoing message is sent.

## Frozen criteria

C1 A separate, recognisable WhatsApp button is accessible on public pages and opens an accessible form without disrupting booking. Form categories cover consultation, appointment availability, bookings, products and other questions. Name, email, category and consent are required; optional phone/message are clear.
C2 `POST /api/enquiries` validates and stores the record before returning the WhatsApp URL. The URL includes the visitor's details, category and message, using the CMS-managed number. A failed save keeps the form editable and does not claim success. Retry idempotency avoids duplicate enquiries.
C3 After save, the UI shows a distinct saved state with reference and a visitor-clicked Continue in WhatsApp link. The site never claims to have sent a message or confirmed availability. Link generation and record storage are server-side; no browser-supplied destination number is trusted.
C4 Staff and Super Admin can see enquiry contact details and update NEW/CONTACTED/RESOLVED state in authenticated CMS. Unauthenticated visitors cannot list or update enquiries; mutations require CSRF and origin checks.
C5 Browser evidence covers desktop and 390px, light/dark, keyboard, success/failure/recovery, CMS list/status and no interference with booking. Fresh independent review and checker pass before completion. Live PREVIEW verification is read-only.

## Section and control map

| Surface | Purpose | Relationship and treatment |
| --- | --- | --- |
| Floating WhatsApp button | Start a concise enquiry | Separate from booking CTAs; static recognisable icon and label |
| Enquiry dialog/form | Collect context for staff | Short sequence, no decorative motion required for accessible reading |
| Consent and errors | Clarify contact/storage and recover | Beside submit action, visible and announced |
| Saved state | Show reference and continue | Replaces form only on persisted success; explicit visitor click opens WhatsApp |
| CMS enquiries list | Follow up and track status | Near booking/order work, clear contact and status controls |

## Boundaries

Use existing Node/MySQL CMS and configured WhatsApp number. Local isolated DB may be mutated for tests. GoDaddy PREVIEW/production share a database and must not receive test enquiries.
