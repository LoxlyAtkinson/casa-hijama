# Booking design bar

Reference: Cal.diy v6.2.0 `apps/web/public/bookerlayout_month_view.svg`, rendered at `evidence/cal-diy-month-reference.png`; the user-supplied `calendar.tsx` month-grid bento card in `C:/Users/loxly/.codex/attachments/fec1e979-c9c5-49e1-b57b-b17e017f1881/Pasted text.txt`; official Cal.com booking and embed documentation. Casa’s identity, real availability, request approval and WhatsApp language take precedence. The pasted component's setup commands and random highlighted dates are not part of the requested product behavior.

1. The treatment and its duration remain clear while a visitor chooses a date and time.
2. Dates appear in a rounded seven-column month grid with month navigation and a distinct selected state; dates outside the bookable range are disabled and the date input remains available for the full 60-day range.
3. Available times appear as direct buttons after a date choice, with one selected time and an explicit no-availability state.
4. Each step resolves downward: treatment, date/time, then contact and confirmation. No step depends on animation to be understood.
5. A chosen slot stays visible while contact details are entered; timezone and pending-confirmation status stay near the action.
6. On a narrow screen, dates and slots remain usable without horizontal page overflow or clipped primary actions.
7. Keyboard and reduced-motion users get the same selection and feedback, and WhatsApp remains a clear manual fallback when live availability is unavailable.
