# Mobile Staff and client booking contract — 29 Dec 2026

## Owner outcome and baseline

The owner asked for all achievable mobile UI/UX improvements for Staff and clients, with a stronger bounded booking review than the prior 88/100 partial verdict. The active public site and CMS run at `https://www.casahijema.com/` and `/super-admin`. Live booking is open with four services, Male/Female choices, two rooms, Mon–Sat 08:00–17:00, Sunday off. Preserve the existing Casa identity, desktop experience, treatment-first rule, 60-minute buffer, and pending confirmation semantics.

Previous raw findings remain authoritative: `.experience/casa-mobile-performance/reviews/current-blind-2026-12-27.md`, `.experience/casa-dashboard-ux-audits/2026-12-27-initial-raw.md`, and `.experience/casa-hallmark-impeccable/reviews/live-booking-blind-2026-12-29.md`. Historic scores are scoped and do not prove today's build.

## Numbered acceptance criteria

C1. At a measured 320 and 390 CSS px viewport, a Staff member can sign in, identify current appointment work, open the calendar, inspect a booking, and reach its confirm/reschedule/cancel controls without clipping, horizontal scroll, or a blocked primary action. Confirm a usable loading/empty/error recovery state.

C2. At those widths, a visitor can open booking from Home, select a treatment before a day, see open weekdays and their exact times, select a slot with treatment length and separate studio gap, send a request, and see a pending receipt with a clear next step. Observe keyboard focus, reduced motion, and narrow-width layout. Any live submission must be labelled and cancelled promptly; avoid repeated production test messages.

C3. Both mobile entry routes must avoid unnecessary eager work. Measure real transfer, LCP and booking click-to-usable on comparable conditions before claiming a speed improvement. Preserve slow-network and failure recovery. Source/build or a 200 response alone is supporting evidence.

C4. A CMS-approved treatment change must reach the public Home and booking options. Product and editorial sync require their own safe before/after observation before claiming verification. Email gateway acceptance must not be described as inbox receipt.

C5. A fresh independent reviewer who did not build the changes must inspect the rendered final mobile states and actual flow, retain raw findings, and score the bounded outcome honestly. Earlier review findings must be marked fixed, open or unverified. A score target never substitutes for a passing outcome or evidence.

## Affected section map

| Route | Section and purpose | Adjacent relationship | Mobile treatment |
| --- | --- | --- | --- |
| Home | Hero / Book action | Entry to focused dialog | Action reachable and legible; media load must not block it |
| Home booking dialog | Treatment, calendar, exact slots, details, receipt | Sequential visitor journey | No clipping; selected duration/gap and errors visible; next step in view |
| Staff CMS Overview | Current queues and booking status | Entry to appointments | Urgent work and navigation discoverable |
| Staff CMS Appointments | Calendar, booking card, actions | Review and update journey | Blocks, time, gap and actions legible and reachable |
| Staff CMS Booking setup | Services, rooms, therapist shifts, hours, off days, live switch | Source of public slots | Clear save state and no accidental publication |
| Staff CMS Products | Product list and edit form | Source of Shop | Image, stock, price, save controls reachable; no arbitrary live edits |

## Working boundaries and proof

Staff and client implementation are delegated to separate isolated worktrees. Each must run Archify before any UI edit and use Better Layout and Better Interface in design and rendered verification. Reuse current components. Integrate into a clean release worktree only after inspecting commits and running the affected tests. Production publish follows preview verification and owner authorization already given for verified finished work. Record unresolved states and independent review here or in `progress.md`.
