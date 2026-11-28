# Independent brief critic — round 2

**Verdict: FAIL.** The visible booking and People interfaces meet much of the frozen brief, but the request and recovery promise is not yet demonstrated by this round's evidence. This is a binary brief judgment, not a design-system or craft review.

## Review basis

- Frozen contract: `../contract-and-section-map.md` (C1–C5); booking reference behavior: `../../casa-commerce-cms/booking-bar.md`.
- Inspected rendered site at `http://127.0.0.1:4180/#book` on 2026-11-28 in Chromium at **1440×900** and **390×844**, light and dark; 390×844 light with reduced motion. Head commit observed: `317518e6ae73057aac97d9c293946c386ed5b873`. Working tree had uncommitted and untracked evidence; the captures are not bound to that commit.
- Inspected `../evidence/team-r2-*` captures and `../../casa-commerce-cms/evidence/booking-month-viewport-*`, `booking-selected-dark-390.png`. The latter booking captures come from the earlier commerce evidence directory, so they cannot alone establish the current revision's final state.
- Own browser checks: `../evidence/brief-r2-check.cjs`. The direct checks returned no page errors or horizontal document overflow in the five contexts. They observed five portrait cards; orbit running when unhovered, paused on hover and focus; and no orbit animation in reduced motion. A treatment/date selection called `/api/booking/availability?date=2026-11-29&serviceId=1&therapistId=any` with HTTP 200, offered 16 time buttons, and selecting 09:00 displayed a pending request summary. Next month advanced from November to December.

## Criteria

| Criterion | Verdict | Brief finding |
| --- | --- | --- |
| **C1** month booking | **PASS** | Seven-column grid, previous/next controls, disabled past dates, treatment/date/time controls, and pending summary were visible and interactive. The observed time choices followed a real availability API response. The date input remains present. |
| **C2** request and recovery | **FAIL** | The live check stopped before submit. No round 2 evidence establishes server persistence, collision rejection, visitor-initiated WhatsApp continuation, or the group, disabled, no-slot and API-failure recovery paths. The displayed explanatory copy is a promise, not proof of those transitions. |
| **C3** People section | **PASS** | Five illustrative portraits, no staff identity claim, explicit illustration disclosure, slow orbit, hover/focus pause, and static reduced-motion state were observed. The mobile captions remain available in the adjacent list. |
| **C4** responsive and keyboard | **PASS** | At measured 1440×900 and 390×844, light/dark and reduced-mobile contexts had no document overflow or clipped primary controls in inspected captures. Focus within paused the orbit; date/time buttons exposed accessible names and selected-state feedback. |
| **C5** final evidence and review | **FAIL** | Round 2 team captures exist, but the available booking month captures were made for the earlier commerce work and are not bound to the current source revision. No complete current round 2 browser log, fresh independent system/craft verdicts or experience checker result was supplied to this critic. |

## Actionable gaps

1. **Largest gap: verify the full booking request path on the current revision.** In an isolated local test, select treatment/date/time, enter test contact and consent, submit once, confirm the pending server record and WhatsApp continuation, then retry the same slot to observe a collision response. Record the actual feedback and destination. Do not send a WhatsApp message.
2. Exercise group/manual, disabled calendar, empty availability and availability API failure in the browser. Verify each gives a truthful manual path and keeps user-entered details where applicable.
3. Recapture the booking selected/empty/failure states and the 1440/390 light/dark/reduced journey against the final source hash. Keep browser observations with the captures, then run fresh required reviews and the experience acceptance checker.

## Blinding limits

I did not read implementation source or builder rationale and did not use prior verdicts. I could see file paths, the local server, existing captures and the shared working tree, so author identity and revision history were not fully blind. Runtime was local Chromium with the available local API/database; it did not test production hosting, real WhatsApp delivery, or simultaneous external users. A browser UI check alone cannot prove persistence or collision safety without observing the server record and competing submission behavior.
