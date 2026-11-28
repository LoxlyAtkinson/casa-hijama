# Booking clarity progress

Active contract: `contract-and-section-map.md`. Started 2026-11-28 after the owner reported confusing three-hour time windows and an invisible 45-minute booking span.

Implementation in progress. Exact next step: update live/manual card labels and duration summary, test a 45-minute service plus gap against isolated local MySQL and browser, obtain independent review, then publish the revision.

## Integration update, 2026-11-28

Backend 45-minute + 30/60-minute gap occupancy and collision rollback verified with isolated MySQL in `be08306`. UI exact start–end, disabled unavailable starts, separate studio gap, manual arrival preference and saved confirmation shipped through `973086e`. The disabled-online-booking case still reads configured treatment length/gap without presenting arrival windows as sessions; API-failure case invents no duration. Builder browser checks covered 1440px/390px and reduced motion; fresh independent review is in progress. Exact next step: inspect raw verdict, resolve any failure, push latest commit, import and publish GoDaddy revision, then verify live routes read-only.
