# Juss Beautiful Hair — OpenAI presentation brief

## Product
A customer-facing hair storefront built around an existing shared catalog, product imagery, shop browsing, product detail, cart, checkout presentation, and a Shopify headless handoff path.

## What exists in the repository
- Shared catalog source used by both client and Worker.
- Product imagery for bundles, closures, frontals, wigs and care products.
- Shop, product, cart, checkout and Shopify cart-handoff pages/components.
- Existing checkout/payment truth, redirect, Shopify, catalog and Playwright verification scripts.
- Existing private/public boundary: owner operations and customer exports stay out of the public storefront.

## Demo narrative
1. Discover approved products through the storefront catalog.
2. Explore product imagery and details.
3. Move through the cart and checkout presentation path.
4. Demonstrate how checkout/payment state is treated as separate from product browsing.
5. Show the repository's evidence gates and public/private separation.

## Claims that must remain qualified
The repository README explicitly says browsing and live commerce are separate and that a complete successful-payment, order-processing and fulfillment journey has not been established as one verified path. Do not claim live inventory, payment success, order persistence, delivery guarantees, customer outcomes, or production readiness without fresh exact-head and runtime evidence.

## Presentation plan
Use existing assets and screens first. Build one polished, founder-reviewable demo route only after checking the current UI architecture and existing Playwright suites. This is the Juss Beautiful Hair hair-storefront demo only. The archived `jussray/Juss-beautiful-hair-` repository is reserved for the separate Juss & Co merch store; do not substitute this active hair storefront for that merch project.

## Founder gates
No live price changes, checkout activation, payment execution, refunds, payout changes, customer-data exports, external publishing, or production deployment without the required exact founder approval.

## Proof checklist
- Exact branch and SHA recorded.
- Catalog and asset provenance checked.
- Mobile and desktop Playwright journey passed.
- Checkout/payment/fulfillment claims matched to runtime evidence.
- Public/private boundary and security checks passed.
- Demo screenshots and a concise evidence ledger attached to the presentation.
