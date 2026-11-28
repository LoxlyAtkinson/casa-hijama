# Booking setup and closed days acceptance contract

Date: 2026-11-28. Addendum after the owner signed into the CMS and found online booking unconfigured, then requested weekly off days and date-specific closures.

## Outcome

The Super Admin and client staff can configure the booking calendar from an obvious Booking setup destination: weekly open/off days with hours, treatment duration and studio gap, therapists, one-off dates the studio is closed, and an explicit switch for live slot requests. Public availability, booking submission and staff rescheduling obey the same weekly and date-specific rules. No existing appointment is silently cancelled or moved. The initial site remains closed to live slot requests until studio hours are deliberately saved.

## Frozen criteria

C1 The CMS dashboard clearly indicates whether live booking is open and links to one Booking setup screen. That screen shows configured treatments/therapists, seven weekly day switches and hours, closed dates with add/remove controls, and the live booking switch. It explains the 60-minute default studio gap separately from treatment time.
C2 Staff can mark a recurring off day such as Sunday and add a specific future closure date. Public month/day controls and `/api/booking/availability` hide/disable those dates; `/api/booking/request` and staff reschedule reject them server-side even with a crafted request. Removing a closure restores eligibility when weekly hours permit.
C3 Adding a closure or disabling a weekday with existing future REQUESTED/CONFIRMED appointments cannot silently discard them. The CMS shows the affected bookings or blocks the change with an actionable conflict response; staff must confirm/reschedule affected clients. Existing booked start times never move automatically.
C4 Initial live booking setup is guided by the CMS, but real hours are not silently assumed from a possibly stale third-party listing. The user can save off days and hours and then explicitly enable live slot requests. Calendar fallback remains truthful while closed.
C5 Browser evidence covers 1440px/390px dashboard/setup, weekly off/day-specific closure add/remove, disabled public day, attempted direct API booking on closed date, and reopened date. Keyboard, light/dark, error recovery and reduced motion are covered. Isolated local MySQL tests and fresh independent review/checker pass before completion; production smoke is read-only.
C6 In the public booking dialog, a visitor must choose a treatment before choosing a day or slot. Selecting an eligible day then displays the open session start and end times for that treatment on that date, with a clear selected slot. Changing treatment or day clears any stale slot and fetches the new availability. Closed days explain why no slots appear.
C7 For saved online appointment requests, the business receives one request email at casahijama.cpt@gmail.com. After a staff confirmation, both the business and the visitor receive a confirmation; both receive one reminder before the appointment. A cancelled/rejected appointment gets no future reminder, and rescheduling uses the new time. Duplicate API requests or worker retries do not create duplicate intended notifications. The CMS shows delivery state and failures. The visitor provides an email for this flow. No paid email plan or branded mailbox is provisioned without an eligible entitlement.

## Section and control map

| Surface | Purpose | Narrative relation and treatment |
| --- | --- | --- |
| Dashboard booking state | Explain why visitors see arrival preferences | Prominent status and direct setup action above daily stats; static |
| Treatments/team | Configure session and capacity | First part of Booking setup; existing edit forms retained |
| Weekly schedule | Choose regular off days and hours | Seven clear rows; off state visible; no decorative motion |
| One-off closures | Prevent slots on exceptional dates | Date picker and removable list adjacent to weekly schedule |
| Open live requests | Deliberate activation | Last step after schedule review, clear pending-confirmation model |
| Public calendar | Reflect closed dates | Disabled days with accessible reason; no false live slots |
| Selected-day times | Let visitors choose one exact treatment slot | Follows mandatory treatment and day selection; no decorative motion |
| Conflict notice | Protect existing appointments | Inline actionable feedback with record references or counts |
| Booking notifications | Keep staff and visitor informed | Saved request, confirmed booking and timed reminder; quiet delivery state in CMS |

## Boundaries

Casa's public Goldie listing was read as context only; it shows hours but is not proof of the current desired schedule. The owner gave Sunday as an off-day example, so the UI must let them choose. Never mutate production booking records for tests; use isolated local MySQL. Only the C7 transactional booking emails are authorized for automatic client messaging; no automatic WhatsApp messages, marketing or other outreach, and no automatic appointment cancellation.
