# Commerce architecture decision — 28 November 2026

## Current state

Casa's Node/MySQL site already owns product CMS, a cart, live price/stock quote, idempotent order requests and admin order tracking. A request is not a sale. `known_subtotal_cents` excludes products without a price, and delivery has no configured shipping rate. Payment links are staff-entered HTTPS URLs. No provider checkout, webhook, refund workflow, tax policy or verified paid status exists.

## Practical routes

| Route | Software/subscription | Fit with current site | Cost/operating impact |
| --- | --- | --- | --- |
| Keep Casa CMS and add hosted provider checkout | No new commerce software subscription | Best near-term fit: retain shop and booking experience; implement server-created payment attempts, verified callback, refunds and reconciliation | Gateway transaction fees remain. [Yoco says no monthly/setup fee and online fee 2.55–2.95% excluding VAT](https://www.yoco.com/za/online-payment/). [Payfast lists aggregation card at 3.2% + R2 and Instant EFT at 2% with R2 minimum, excluding VAT](https://payfast.io/fees/). Confirm current merchant terms before selection. |
| Self-host WooCommerce/WordPress | [Open-source WordPress is free to install](https://wordpress.org/documentation/article/difference-between-wordpress-org-and-wordpress-com/) and [WooCommerce is free to download](https://woocommerce.com/download/), but require PHP/MySQL hosting and maintenance | Duplicates Casa's existing Node CMS or introduces a second admin/data system; checkout integration still needed | Hosting, maintenance and gateway fees remain. [WordPress requirements](https://wordpress.org/about/requirements/). |
| Self-host Medusa | [Open-source framework](https://docs.medusajs.com/learn) | Strong for a larger commerce operation, but would replace or sync current product/order CMS | [Production self-hosting calls for PostgreSQL, Redis, server and worker instances](https://docs.medusajs.com/learn/deployment/general); infrastructure and operations are not free. |
| Shopify | [Hosted commerce subscription](https://www.shopify.com/za/about) | Faster standard store operations but splits Casa's designed journey and adds platform dependency | Does not meet the user's no recurring platform charge constraint. |

## Recommendation and decision gate

Continue Casa's current CMS with a hosted, no-monthly-fee South African gateway once the owner chooses provider and approves current fees, collection/delivery terms, shipping price, refund policy and tax treatment. A first implementation should create a priced immutable order total, reserve/check stock, create a provider checkout server-side, verify webhook signature and amount against the order, idempotently record provider events, and change status to paid only from verified settlement. A browser redirect alone must never mark paid. [Payfast's ITN documentation](https://developers.payfast.co.za/docs/itn-instant-transaction-notification/) explicitly describes the notification/validation path; [Yoco documents a server-side Checkout API](https://support.yoco.help/en/articles/739322-yoco-checkout-api).

This increment records manual payment entries in the existing admin audit trail, but it does **not** verify payment or activate online checkout. The owner decision gate is still open, so CMS-05/09 remains incomplete.
