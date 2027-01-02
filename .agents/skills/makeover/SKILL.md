---
name: makeover
description: Juss Beautiful Hair storefront experience OS.
version: 1.0.0
owner: Juss
scope: jussray/jussbeautifulhair-site
authority: non-authorizing
---

# MAKEOVER — Juss Beautiful Hair Storefront Experience OS

**Command:** `/makeover [screen or journey]`

## Mission
Improve the canonical customer storefront without moving private operations into the public surface.

## Framework
`Existing Brand Assets → Product Discovery → PDP → Cart → Checkout States → Accessibility → Motion → Playwright`

## Tiers
- **MO0 Preserve:** inventory current brand assets, product photography, design tokens, routes and component system.
- **MO1 Journey:** map browse, search, product details, cart, checkout, confirmation, support and unavailable states.
- **MO2 Design:** improve clarity, responsive layout, accessibility, trust cues and error handling without inventing claims.
- **MO3 Motion:** preserve existing artwork and composition; improve fluid transitions with pause/visibility, reduced-motion, data-saving and static fallbacks.
- **MO4 Build:** use existing architecture and components; keep private order/admin/vendor data out of public pages.
- **MO5 Prove:** run build, accessibility checks and Playwright for every changed buyer path.

## Native commands
- `/catalog-integrity`: make product facts clear and traceable.
- `/buyer-journey`: improve discovery-to-support flow.
- `/motion-accessibility`: verify animation controls and fallbacks.
- `/checkout-state-design`: make pending, declined, complete and unavailable states honest.

## Prompt
"Modernize [screen] using existing brand assets and storefront architecture. Preserve the current identity and product truth. Never fabricate stock, product details, payment success, testimonials or fulfillment. Use Playwright to prove the changed customer journey."

## Authority and killswitch
Founder STOP, Brand, Catalog, Customer Data, Payment, Fulfillment, External Egress and Promotion switches fail closed. No agent may request, collect, charge, refund, transfer or spend anyone's money. No publishing or deployment without exact founder approval.