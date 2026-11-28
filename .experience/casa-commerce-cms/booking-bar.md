# Booking design bar

Reference: Cal.diy v6.2.0 `apps/web/public/bookerlayout_month_view.svg`, rendered at `evidence/cal-diy-month-reference.png`; official Cal.com booking and embed documentation. Casa’s own identity, request approval and WhatsApp language take precedence.

1. The treatment and its duration remain clear while a visitor chooses a date and time.
2. Dates are direct, visible controls with a distinct selected state; the date input remains available for the full 60-day range.
3. Available times appear as direct buttons after a date choice, with one selected time and an explicit no-availability state.
4. Each step resolves downward: treatment, date/time, then contact and confirmation. No step depends on animation to be understood.
5. A chosen slot stays visible while contact details are entered; timezone and pending-confirmation status stay near the action.
6. On a narrow screen, dates and slots remain usable without horizontal page overflow or clipped primary actions.
7. Keyboard and reduced-motion users get the same selection and feedback, and WhatsApp remains a clear manual fallback when live availability is unavailable.
