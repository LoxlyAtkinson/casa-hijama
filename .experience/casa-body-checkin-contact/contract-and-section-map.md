# Body check-in contact acceptance contract

Date: 2026-11-28. Addendum to the existing 3D body journey and its four-question private check-in.

## Outcome

After choosing a body area and answering the existing questions, the visitor can enter first name, surname, email and WhatsApp number, then press **Send to Casa Hijama**. The answers and contact details are saved privately in the CMS as a check-in for staff to follow up. The body animation, educational guidance, health caution and ability to edit answers remain. The form does not diagnose, promise a treatment, or send health details to WhatsApp automatically.

## Frozen criteria

C1 The three body regions still rotate/focus and open the correct four-question dialog. Review notes retain each answer; the next step clearly requests first name, surname, email and WhatsApp number, all required, with an explicit unchecked consent to store the health context and contact the visitor.
C2 **Send to Casa Hijama** posts validated region, answers and contact details to `/api/body-checkins`. A saved reference is shown only after a persisted 201 response. Failure leaves answers/contact editable and supports a safe retry without duplicate records. The copy accurately says a team member will review, without diagnosis, treatment or automatic-message promises.
C3 The database stores each submission with time, consent and NEW/CONTACTED/RESOLVED status. Only authenticated staff/Super Admin may list or update check-ins; mutations enforce origin and CSRF. The CMS displays all four answers and contact details, with a click-to-contact action that does not include health answers in the WhatsApp URL.
C4 Browser evidence covers the 3D entry, questionnaire, contact, success and error recovery at 1440px/390px, keyboard/focus, reduced motion and dark mode. Real local isolated-DB persistence and CMS visibility/status are checked. Independent review and the experience checker pass before completion; production smoke is read-only.

## Section and control map

| Surface | Purpose | Relationship and motion treatment |
| --- | --- | --- |
| 3D region controls | Choose area of concern | Existing scroll/orbit interaction remains; reduced-motion fallback stays available |
| Four-question dialog | Capture non-diagnostic context | Sequential choices in a focused modal, with clear labels |
| Review notes | Let visitor verify answers | Static summary before sharing; edit returns to questions |
| Contact and consent | Identify visitor and authorize contact | Follows review in same modal; clear privacy purpose and required fields |
| Saved reference/error | Give truthful feedback and recovery | Replaces entry only after persistence; errors remain near send button |
| CMS body check-ins | Let team follow up securely | Dedicated list beside Enquiries and Appointments; sensitive details only after login |

## Boundaries

Use the existing Node/MySQL backend. The answers may be health information, so obtain specific consent and restrict access. Do not put answers in third-party messaging links or send automatic messages. Local isolated DB tests may create and delete test records. Production health and UI checks are read-only.
