# Booking setup and public journey — scoped acceptance contract

Active goal: `.claude/goals/2026-11-28-casa-cms-buildout/goal-01.md`; method: `.experience/experience-acceptance.md`. This is an implementation and acceptance check for the current booking surface, not real client-hours authorization. Use only disposable local MySQL, fictional visitor data, English, 1280 and 390 CSS px, keyboard and reduced-motion checks where applicable. Preserve Casa styling, other public routes, privacy, WhatsApp optionality and live production booking state.

C1 Staff can set a 45-minute treatment and independent 60-minute gap, weekly open hours with Sunday off, one-off closure and live booking in the isolated environment. The saved values reappear after reload and the public picker follows them.

C2 A visitor must choose a treatment before a date; clicking an open day reveals exact times labelled with 45-minute start/end, while an off day and one-off closed date cannot be booked. The gap is explained separately from treatment time.

C3 A visitor can submit an exact slot, sees a durable request reference and pending-confirmation state, and does not have to open WhatsApp. Occupied treatment/gap starts become unavailable for the sole active therapist; a conflicting direct request is rejected.

C4 Staff can see that request, confirm it, reschedule it to another valid slot with status returning to Requested, and cancel it. Public availability reflects each changed occupancy state and no customer notification is falsely claimed from a local gateway.

C5 The main public and admin booking surfaces fit desktop and narrow viewport without horizontal overflow, allow keyboard activation of time/day controls, and offer clear loading/error/closed feedback. Browser captures and logs bind source/build revision, route, state and viewport. Full independent experience review remains separate.

## Section map

| Surface | Purpose and order | Neighbouring state and treatment |
|---|---|---|
| Booking setup treatment/team | Define session and capacity first | Precedes weekly schedule; static forms with saved/error feedback for precision |
| Weekly hours and one-off closures | Define recurring rhythm and exceptions | Precedes live switch; disabled off-day inputs, conflict feedback, no decorative motion |
| Live switch | Explicitly opens exact requests after prerequisites | Links to notification health; status badge and saved state |
| Public booking dialog | Focuses care, day, time, contact, confirmation | Treatment gate then calendar then day times; animated page motion is secondary to readable state |
| Staff appointments | Review and change lifecycle | Follows public request; record card, reschedule and status forms, clear next action |

## Numbered change/check list

1. Run isolated staff setup and reload against actual database-backed app.
2. Exercise public treatment/day/time/request and conflict behavior in browser and database.
3. Exercise staff confirm/reschedule/cancel and public occupancy changes.
4. Capture affected desktop/mobile/keyboard/error states and retain raw independent review before PASS.
