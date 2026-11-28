# Casa Hijama CMS acceptance contract

The active objective is `.claude/goals/2026-11-28-casa-cms-buildout/goal-01.md`. This contract covers staff and Super Admin on `/admin`, visitors on Home, Treatments, More information, Products, booking and enquiry dialogs, and the handoff from each public action to the CMS. It preserves the existing Casa identity, public routes, private health data, WhatsApp flow and interactive body. Supported acceptance viewports are narrow phone (390 CSS px) and desktop (1280 CSS px), in the site's current English locale; keyboard, reduced motion, loading and failure states are required. This contract is an implementation target, not a claim that any criterion currently passes.

## Numbered acceptance criteria

C1 A Super Admin can sign in, create or disable staff, reset a staff password, and see the staff member forced to change a temporary password at first sign-in; staff cannot access account controls or private export.

C2 Staff can save treatment duration and configurable gap, therapist availability, weekly open and off days, and one-off closures. Persisted values reappear after reload and change public day-specific slots. Conflicting future bookings or closures are rejected with the affected references.

C3 A visitor chooses a treatment before a day, sees that day's exact available treatment spans, then submits a request. The chosen time visibly covers the treatment duration, explains the separate studio gap, and unavailable slots cannot be submitted or double booked. The request has a saved reference and clear pending-confirmation state.

C4 Staff can review, reschedule, confirm and cancel an appointment. Each transition preserves occupied-slot integrity, updates the visible status, invalidates stale notices, and communicates the correct next action to staff and visitor.

C5 Booking enquiries, general WhatsApp enquiries and private body check-ins persist before optional external handoff; staff can find and process them in the CMS. Personal and health details do not leak to public responses or unauthorized roles.

C6 Customer and staff booking request, confirmation and reminder notices are queued and delivered with current appointment details, visible failure and safe retry states. A real controlled staff and customer inbox receipt proves live delivery; gateway acceptance alone does not pass.

C7 Authorized staff can create and edit products and their media, category, price and stock. Public catalogue, cart, quote and submitted order reflect saved changes, enforce stock, and show a clear customer next step. Staff can fulfil or cancel orders with traceable states.

C8 Paid checkout, settlement, stock reconciliation and relevant pickup or shipping, cancellation, refund and tax states work through an owner-selected authorized payment route. Order requests and a manually entered PAID label do not satisfy this criterion.

C9 Authorized staff can edit the Home, Treatments, More information and Shop copy and approved media; private preview, publish, live render, version history and rollback show the correct version without requiring a developer. Empty, failure and stale-preview states are understandable.

C10 Super Admin can inspect access and business activity, export private business data, and recover it safely into an isolated environment with retained permissions, audit history and documented credentials. Operations show worker health and actionable failures.

C11 Every affected journey works from entry to action, feedback, destination and recovery at phone and desktop sizes, by keyboard, with reduced motion and loading or failure fallbacks. The page composition remains coherent across adjacent sections and conditional states.

C12 Final evidence binds route, state, observed viewport, revision and timestamp. A fresh independent reviewer evaluates all criteria and gates from rendered evidence and source wiring, reports no unresolved meaningful defects, and the deployed production revision passes read-only smoke and authorized end-to-end checks.

## Section and control map

| Surface | Purpose and narrative position | Neighbours and treatment |
|---|---|---|
| Admin overview | Orient the team, show booking state and queues | Immediately after sign-in; static counts and explicit links to the relevant work area |
| Orders | Triage and fulfil customer product requests | Product catalogue and stock; chronological record cards, statuses and explicit actions |
| Enquiries and body check-ins | Find contact requests and sensitive private context | Booking and WhatsApp handoffs; private lists, clear empty/error states, no decorative motion |
| Appointments and notifications | Confirm live requests and identify delivery failures | Booking setup; dated records and state controls, no animation that obscures state |
| Products and Booking setup | Change public catalogue and actual availability | Public Shop and booking picker; forms with persisted feedback and conflict recovery |
| Website content and Site settings | Compose copy, choose media, preview and publish | Public pages; version state and review destination visible before publish |
| Team accounts and Records & activity | Control access and recover mistakes | Super Admin only; restrained forms and durable record view |
| Public Home, Treatments, More information, Products | Explain care, show real products and route to booking or enquiry | Preserve existing scroll/3D and brand motion, with reduced-motion fallback and accurate media captions |
| Booking, WhatsApp and check-in dialogs | Gather minimum details and make next step explicit | Entered from relevant public sections; focused steps, inline errors, saved reference and recovery after interruption |

## Change and evidence checklist

1. Verify current role and control inventory in an authenticated isolated browser.
2. Complete access, booking, messaging, commerce, content and recovery behavior against C1–C10.
3. Capture all changed public and admin states at 390 and 1280 CSS px, including keyboard and failure journeys.
4. Reconcile database, mail inbox and payment sandbox evidence with the visible states.
5. Obtain independent raw judgment, repair failures, recapture, then verify the production revision.

No criterion is waived by an existing feature, passing build, database row, preview URL or provider acknowledgement. Owner-selected real hours, payment route and recipient inbox evidence remain explicit dependencies.
