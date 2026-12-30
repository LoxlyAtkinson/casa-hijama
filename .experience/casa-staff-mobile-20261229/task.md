# Staff CMS mobile product handoff

## Request and outcome

- Instruction: improve Staff and Super Admin mobile usability and performance, with mobile booking and product work prioritized. This isolated slice addresses selecting a product and the Staff Appointments action handoff. Broader public site checks remain with the parent workstream.
- Observable outcome: after selecting a product at 320px or 390px, its edit heading is in view below the sticky header, keyboard focus reaches the heading, the selected row is announced, and the page has no horizontal overflow. After Staff confirms, reschedules, or cancels an appointment, the changed record stays expanded and in view with keyboard focus on its heading and the new status visible. Desktop remains usable.
- Source: `src/admin.js` product list, `renderProducts`, product-row click handler, `renderBookings`, booking form handlers; `src/admin.css` product and mobile rules, base `53fe292648fead57e08628670b59571cb272e600`.
- Prior review read: `.experience/casa-dashboard-ux-audits/2026-12-27-initial-raw.md` and `reviews/priority-blind-2026-12-27.md`; earlier priority ordering and Work today issues were already recorded as fixed. Native 200% zoom remains unverified.

## Method and decisions

- IFP and OBT: mapped staff's verb (choose a product, then edit it), visible result, next action, and failure case. EdenFM lessons 27, 37, 49, 62, 72, 74 and 77 were consulted; the key gate is verifying the actual handoff, not a build alone.
- Official Sequential Thinking MCP called successfully in this worker turn. The configured server is `@modelcontextprotocol/server-sequential-thinking`. Public requirements and verification only were recorded.
- Engineering review `brief --focus website` and `brief --focus workflow` ran before the source edit.
- Archify workflow models: `product-edit.workflow.json` (validate and finalize passed, rendered workflow and delivery receipt saved) and `booking-action.workflow.json` (validate passed before booking UI change).
- Better Layout: keep the product list and editor in their existing desktop split, align the editor heading under phone chrome after selection.
- Better Interface: keep keyboard focus after the list rerenders; expose the selected state with `aria-pressed`, show a visible focus ring, and defer offscreen thumbnail decode/load.
- Staff booking defect reproduced before repair: saving Confirm changed status in the mocked API but collapsed Appointment details on rerender. The new status was hidden and the notice sat offscreen. The repair opens and focuses the changed record after status or schedule saves. A fallback focuses the notice if the record leaves the current calendar range.

## Proof and remaining limits

- `npm run build` passed. `git diff --check` passed.
- Browser check used a local Vite server and mocked admin API responses at actual CSS viewports 320, 390, and 1280 with reduced motion. Keyboard Enter selected the second product. Results are in `verification.txt`; `products-320-verified.png` and `products-390-verified.png` show the phone editor. All three widths had `document.scrollWidth === innerWidth`, the chosen product row reported `aria-pressed=true`, the edit heading held focus, and no page errors occurred.
- `booking-check.mjs` drove a Staff user through opening Appointments, opening the requested day and booking detail, confirming, selecting a visible reschedule slot and saving it, then cancelling. `booking-verification.txt` records status, visibility, focus, width and page-error checks at 320, 390 and 1280. `booking-confirm-320-verified.png` shows the changed record. All three widths had `document.scrollWidth === innerWidth` and no page errors.
- The initial pass did not exercise product save; the follow-up below does so with a mocked API. Production CMS data, booking API timing and actual customer email delivery remain unverified. No deployment or backend change is in this worktree.

## Independent review follow-up: product save

- The independent raw review at `D:/casa-mobile-release-20261229/.experience/casa-mobile-2026-12-29/reviews/independent-raw-2026-12-29.md` marked product selection and save unverified. This follow-up used the existing Archify product workflow, Better Layout and Better Interface checks, source context, IFP/OBT and a successful official Sequential Thinking MCP call.
- `product-save-check.mjs` replays Staff product selection, edits name/price/description, receives a definite 422 failure, then retries with a successful mocked PATCH and catalogue reload at 320px and 390px. Before the repair, the failed save preserved all draft values and focused the inline error; after retry, the updated product was saved but the editor sat about 1,080px below the viewport with focus lost to the document.
- The repair places a local success message beside the updated editor, brings the edit heading below the sticky phone chrome, and restores keyboard focus. `product-save-verification.txt` and the `product-failed-*.png` / `product-saved-*.png` captures show preserved draft, enabled retry, updated values, visible success, selected row, 320/390 document width, and no page errors. `npm run build` and `git diff --check` passed.
- This is a mocked, definite validation failure and retry. Ambiguous network-loss recovery, actual CMS persistence, public Shop propagation and photo upload remain separate unverified checks. No live CMS data changed.
