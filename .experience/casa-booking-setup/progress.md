# Booking setup progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 after the owner found the CMS booking calendar unconfigured and requested weekly off days and specific closed dates.

Live public `/api/booking/options` currently returns `enabled:false`, four seeded services (75/60/60/90 minutes with 60-minute gaps), two therapists, and no opening hours. The source of the confusion is a deliberate no-hours/no-live-booking default with setup spread between Availability and Site settings. A public Goldie listing shows morning hours but is not verified current policy, and its Sunday hours conflict with the owner's example. Exact next step: implement unified Booking setup UI and closure rules, test locally, then update production after independent review.
