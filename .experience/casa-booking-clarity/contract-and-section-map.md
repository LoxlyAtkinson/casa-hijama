# Booking duration and availability clarity contract

Date: 2026-11-28. Addendum after the owner found that a 45-minute appointment did not visibly occupy its duration and three-hour time windows looked like session length.

## Outcome

The booking dialog distinguishes the visitor's treatment duration, exact live start/end, the studio gap after the treatment, unavailable starts, and broad arrival preferences used only when live booking is closed or unavailable. A saved request's exact duration appears in confirmation. The CMS retains authoritative duration and gap editing; booking availability remains collision-safe.

## Frozen criteria

C1 When a treatment is selected, show its configured session length. In live booking, each available start shows the calculated end time. The post-session gap is separately identified as studio time, not treatment time.
C2 The live calendar shows unavailable starts as disabled, visually different choices instead of silently dropping them. A saved request blocks overlapping starts according to the service duration plus configured gap; after refresh it cannot appear selectable to another visitor.
C3 When online booking is off, group appointments need staff arranging, or live availability fails, the heading and cards say **preferred arrival window** and explicitly explain that a morning/afternoon range is not the session length and holds no slot.
C4 The selected summary and saved confirmation use an exact start–end for live booking or clearly marked arrival preference for manual mode. Mobile/desktop, keyboard, reduced motion and light/dark browser evidence show this distinction. Independent review and checker pass before claiming completion.

## Section and control map

| Surface | Purpose | Relation and treatment |
| --- | --- | --- |
| Treatment choice/duration note | Identify session length and separate gap | Immediately above calendar; static so it is readable |
| Month calendar | Choose date | Existing seven-column control retained |
| Live time cards | Show exact session span and taken starts | Below date, disabled starts remain visible; no motion beyond focus/selection |
| Manual arrival cards | Collect preference without promising a slot | Same area but explicit heading and explanatory text |
| Selection summary | Confirm the meaning of the choice | Beside contact step, announces updates |
| Saved confirmation | Repeat exact time and pending state | After persisted booking only |

## Boundaries

Use CMS service duration/buffer values returned by `/api/booking/options` and server availability. Do not invent durations when options cannot be loaded. Do not mutate live booking records while testing; use isolated local MySQL. Preserve WhatsApp fallback without calling it a reservation.
