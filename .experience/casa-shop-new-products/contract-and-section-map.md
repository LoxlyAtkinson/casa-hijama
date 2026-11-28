# Commerce CMS public shop contract

Scope: `/products` catalogue and enquiry bag, desktop and narrow layouts. Preserve Casa visual identity, existing six curated bands, category/search controls, product detail modal, order-request semantics and WhatsApp fallback. This change does not implement paid checkout.

C1 A newly added active CMS product appears in the default unfiltered shop view, with a working product detail and bag action.
C2 Curated products remain visible once each, including when another product is added or an original item is hidden.
C3 A zero-quantity product is visibly unavailable and cannot be added to the bag; a finite stock quantity caps the bag count.
C4 An existing available product can still be added, reviewed and quoted in the bag, with accurate request-only wording.
C5 The default layout remains coherent at desktop and narrow widths, with keyboard-accessible controls and no fatal console errors.

Section map: hero introduces the collection and links to discovery; story explains journey; featured spotlight provides one product focus; controls filter/sort; showroom bands present the catalogue; bag gives item review, quote, order request and WhatsApp alternative. The original motion is retained. Static product text is necessary for scanning and accessibility.
