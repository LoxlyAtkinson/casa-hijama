# Shop opening content CMS slice

Parent contract: `../casa-cms-buildout/contract-and-section-map.md` C9, C11 and C12. This slice changes the Shop hero, journey and catalogue heading without altering product data, prices, stock, cart, checkout, safety note or Casa's color and motion system. Actor: authenticated Staff or Super Admin on `/admin`; visitor on `/products`. Viewports: 390 and 1280 CSS px, English, light and reduced-motion browser states. The Shop media remains an approved built-in choice or a previously uploaded, validated CMS image.

## Acceptance criteria

C1 Staff can edit Shop hero eyebrow, styled headline lines, introductory copy, link label and approved image/alt in a saved draft. Unsaved changes are not public; private preview shows them with a clear draft banner.

C2 Staff can edit all three Shop journey step titles and descriptions, and the two styled catalogue headline lines, without breaking the step sequence or product controls.

C3 Publish makes the saved Shop content visible to unsigned visitors and the public content API. Restoring an earlier version restores the prior Shop words and image in the public page.

C4 A visitor cannot access another person's draft. An unsigned preview request shows published content with a clear unavailable-preview banner.

C5 The editor and affected Shop sections remain coherent at 390 and 1280 CSS px with keyboard save/publish/restore, no horizontal overflow and reduced-motion fallback.

## Section map

| Section | Purpose | Neighbouring relationship and treatment |
|---|---|---|
| Shop hero | Introduce the collection and point to discovery | First visual and copy; keep original image composition and scroll cue; styled headline retains two-line hierarchy. |
| Three-step journey | Explain search, detail and enquiry actions | Between hero and product spotlight; ordered, static reading sequence with editable copy. |
| Product spotlight | Live product data and detail action | Between journey and catalogue; remains product-driven, not part of this copy slice. |
| Catalogue opening | Orient product search and bag use | Follows spotlight; editable styled headline and existing `shop_intro`; safety note remains fixed for accurate guidance. |
| Content studio Shop fieldset | Save and review draft | Positioned after Home fields; image choice updates alt, with media deletion protection, preview links, publish and history actions. |

This is a focused implementation contract. It does not waive the remaining parent C9 fields, preview conflict states, full C11/C12, real production or final independent acceptance.
