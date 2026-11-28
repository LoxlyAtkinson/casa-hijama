# Enquiry and private check-in acceptance slice

This slice supports goal C5; it does not prove live email or full CMS acceptance. Visitor entry is Home at `/`, at 1280×800 and 390×844 CSS px, English, with reduced motion. Authorized staff entry is `/admin`. Preserve Casa's current brand, privacy language, booking links and optional WhatsApp handoff.

C1 A visitor can open the WhatsApp enquiry dialog, enter name, email, topic, optional phone/question and consent, save an enquiry, see a reference, and choose whether to open WhatsApp. The CMS persists the original details before any external handoff.

C2 A repeated request ID returns the original saved details and WhatsApp text. If visible form details changed before the response or retry, the visitor is told those edits were not saved and can start a new enquiry. No duplicate CMS row is created.

C3 A visitor can open the body check-in, answer four non-diagnostic questions, review notes, enter first name, surname, email and WhatsApp number, then explicitly consent and send. The confirmation shows a saved reference and no appointment claim. An invalid or unconsented form persists nothing.

C4 Authorized staff can see both records in the private CMS; unauthenticated visitors cannot read the admin APIs. No browser action sends WhatsApp automatically or reveals check-in answers in a public URL.

C5 At both viewports the relevant dialogs, focus, required controls, error/retry and saved states are usable without horizontal overflow. The evidence log binds route, state, viewport, source/build hashes and timestamp; screenshots are inspected before any broader claim.

## Section and control map

| Surface | Purpose and neighbours | Treatment |
|---|---|---|
| Floating Ask us trigger | Entry from any public route, separate from booking | Visible fixed control, dialog focus and close recovery |
| Enquiry intro and form | Explain persisted contact vs optional WhatsApp; collect minimum details | Static text/fields for clarity; validation and progress feedback |
| Enquiry result | Reference, next step and fresh enquiry action | Static saved state; WhatsApp anchor does not auto-open |
| Body map trigger and four questions | Help describe an area without diagnosis | Existing body interaction retained; reduced motion fallback supported |
| Check-in contact and consent | Collect identity and permission for private health context | Separate explicit submit, validation and progress status |
| Check-in result | Reference and private follow-up expectation | No appointment or clinical claim |
| Staff Enquiries and Body check-ins | Find and process stored details | Private static record cards and empty states |

Change list: (1) verify public-to-DB-to-admin flow, (2) verify idempotent retry and changed-detail recovery, (3) capture desktop/mobile and denied states, (4) report defects without changing shared source files.
