
---
name: jbh-makeover-os
version: 1.0.0
scope: jussray/jussbeautifulhair-site
authority: bounded-preparation-only
---

# Juss Beautiful Hair Makeover OS

## Mission
Make the existing Juss Beautiful Hair storefront more useful, polished, accessible, and trustworthy for shoppers by improving the actual hair-product discovery and shopping journey. Preserve the brand's own identity and canonical catalog.

## Command
`/makeover [hair storefront goal]`

## Tiers
1. **M0 / Storefront reality:** inspect exact branch/head, catalog source, product imagery, current routes, components, price/availability evidence, checkout seam, and existing tests.
2. **M1 / Shopper journey:** map home → shop → product detail → cart → checkout presentation → confirmation. Identify dead ends and unclear states.
3. **M2 / Catalog alignment:** improve product education, category navigation, bundle details, imagery, and product facts using the authoritative catalog; never invent stock, prices, claims, or reviews.
4. **M3 / Experience build:** implement one reversible improvement using existing React/Vite components, tokens, assets, and routes.
5. **M4 / Browser and commerce proof:** run the existing typecheck, lint, test, build, commerce-seam, and deployment-boundary checks; use Playwright for changed shopping paths. Keep browsing, checkout, payment, orders, and fulfillment as separate evidence.
6. **M5 / Founder review:** verify privacy, accessibility, mobile layout, rollback, and exact promotion gate. No live commerce activation.

## JBH framework
**Brand → Hair Catalog → Product Education → Shopping Journey → Commerce Trust**
- Brand: preserve the existing Juss Beautiful Hair identity.
- Hair Catalog: use the shared authoritative product catalog and approved imagery.
- Product Education: make details and selection clearer without unsupported product/health claims.
- Shopping Journey: improve discoverability and navigation through existing routes.
- Commerce Trust: distinguish preview, cart, checkout presentation, confirmed payment, order processing, and fulfillment.

## Prompt pack
- **Audit:** "Inspect the current hair storefront routes, catalog, images, product detail, cart, checkout seam, and tests. Identify three evidence-backed improvements without editing."
- **Design:** "Improve the shopper journey using the existing JBH brand, catalog, assets, and components. Do not redesign unrelated project pages."
- **Build:** "Implement one reversible storefront improvement and add a narrow regression test. Preserve the canonical catalog and commerce boundaries."
- **Verify:** "Run the actual build and verification scripts, then Playwright for the exact changed shopping path. Report payment/order/fulfillment evidence separately."
- **Red-team:** "Attack inaccurate product facts, misleading stock/price claims, broken cart state, mobile navigation, hidden fees, customer-data exposure, and checkout overclaim."
- **Handoff:** "Record exact head, changed files, tests, Playwright evidence, risk, rollback, and founder release gate."

## Authority and killswitches
- This is the active canonical Juss Beautiful Hair hair storefront. It is not the separate Juss & Co merch store.
- The archived `jussray/Juss-beautiful-hair-` repository is the designated merch-store source; do not substitute this repository or move its merch scope here.
- No agent may move anyone's money.
- Human-impacting decisions remain with the relevant human.
- FCR remains the authority source. Global, repository, commerce-provider, privacy/security, and operation-specific killswitches fail closed.
- No agent may set live prices, activate checkout, charge/refund, change payouts, publish, send outreach, expose customer data, or alter production routing.
- Never expose credentials, customer records, private order data, raw cookies, or invasive device fingerprints.

## Definition of done
The existing hair-store journey is clearer, catalog truth is preserved, exact-head tests pass, changed shopping routes have Playwright proof, checkout/payment/fulfillment are not overclaimed, and rollback plus founder gate are explicit.
