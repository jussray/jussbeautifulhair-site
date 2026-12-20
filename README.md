# Juss Beautiful Hair — Public Storefront

## Current release evidence — 2026-12-20

**Application-code commit audited by the failed release gates:** `3b35d979756f4f5438337f7dea2cc4d1fce3d5c3`. This README status addition is documentation-only; the checkout gates remain failed.

- [Shopify Checkout Bridge Exact-Head Gate](https://github.com/jussray/jussbeautifulhair-site/actions/runs/50611903054): **FAILED**.
- [Founder Funnel Exact-Head Gate](https://github.com/jussray/jussbeautifulhair-site/actions/runs/50611902977): **FAILED**.
- [Approved automatic front-door deploy](https://github.com/jussray/jussbeautifulhair-site/actions/runs/50611902944): **SKIPPED**.

The storefront source and deployment configuration are not proof that the branded production route, JussPay checkout, Stripe payment, signed receipt, order processing or fulfillment work end to end. The current release gates are red and the automatic front-door deployment was skipped. Live charges remain disabled pending independent approval and complete payment/fulfillment evidence.


> **Copyright © 2024–2026 Juss Ray. All rights reserved.**
> This is proprietary software. No license to use, copy, modify, distribute,
> sublicense, or create derivative works is granted. See [LICENSE](LICENSE).

Public storefront for Juss Beautiful Hair.

**Stack:** React + Vite + Tailwind CSS + Cloudflare Worker

**Active commerce design:** first-party JBH catalog, JussPay checkout and Stripe-hosted payments. Cloudflare serves the branded storefront. Shopify is a retained legacy provider, not an activation dependency. Runtime readiness must be independently proven.

## Security boundary

This repository may contain only customer-facing storefront code and the minimal Cloudflare public-commerce Worker surface.

Do not add:

- private admin pages or owner authentication code;
- vendor names, sourcing files, private pricing, outreach records, or factory documents;
- customer/order schemas, database clients, database exports, or public order-detail APIs;
- Vercel functions, alternate deployment manifests, or setup scripts that recreate legacy APIs;
- Shopify Admin tokens, app secrets, customer credentials, Stripe secret keys, webhook signing secrets, Cloudflare API tokens, or `.env` files.

The private owner/admin, order-processing backend, webhook processing, and vendor control source belongs only in `jussray/jbh-private`.

## Implemented commerce flow

The storefront reads `/api/commerce/catalog`, exposes only approved JussPay variants, and sends variant IDs and quantities to the matching JussPay checkout endpoint. The server determines price and availability; Stripe hosts payment. Signed paid receipts and independent checkout authority remain mandatory. Legacy Shopify carts cannot be paid through the first-party checkout. A disabled or unavailable provider must fail closed without fallback.

The legacy Shopify contract remains documented in `docs/SHOPIFY_HEADLESS_BRIDGE.md` for historical recovery only. The direct legacy Stripe path is not the active JussPay checkout.

## Build and verification

```bash
npm ci
npm run check
npm run verify:deploy
```

`verify:deploy` builds the storefront and checks the production-boundary rules, including:

- `workers_dev` enabled;
- public Preview URLs enabled;
- default deployment unable to claim the branded root hostname;
- exactly one separately approved `jussbeautifulhair.com/*` front-door Worker Route;
- no temporary/aliased preview command in package scripts or GitHub Actions;
- no deprecated Cloudflare Workers KV namespace-management route;
- no Vercel manifest/API directory, public database schema/client, or numeric order-lookup route;
- no known private-admin/vendor artifact in `dist/public/`;
- no private control-layer directory in this public repository.

The Vite storefront builds to `dist/public/`. `worker/index.ts` owns the bounded public API surfaces before static assets.

The retained Shopify recovery path has historical source and browser proof. The active JussPay/Stripe checkout requires its own current, exact-release verification.

## Cloudflare production-only configuration

The default `wrangler.toml` is deliberately routed and sets:

```toml
workers_dev = true
preview_urls = true
```

The separately gated `wrangler.frontdoor.toml` contains the approved production Worker Route:

```toml
[[routes]]
pattern = "jussbeautifulhair.com/*"
zone_name = "jussbeautifulhair.com"
```

That front-door configuration is an explicit activation surface, not the ordinary branch/default deploy path. Repository configuration alone does not prove that Cloudflare currently has the route attached or that the active checkout is ready.

The Worker rejects unapproved storefront hostnames. A mistakenly exposed `workers.dev` or preview hostname must not become an alternate production storefront.

Optional runtime variable when more than one public origin is intentionally supported:

```text
ALLOWED_STOREFRONT_ORIGINS=https://<PRIMARY_STORE_ORIGIN>,https://<SECONDARY_STORE_ORIGIN>
```

Do not prefix secrets with `VITE_`. Vite variables are browser-readable.

## Active checkout and historical recovery

The active storefront uses the first-party catalog and JussPay/Stripe checkout. New live charges remain disabled pending independent approval and end-to-end evidence. Provider failure must not cause a fallback to another merchant.

The retained historical Shopify recovery path:

- accepts only Shopify variant GIDs and quantities as cart input;
- re-reads submitted variants from Shopify before cart creation;
- requires products to remain sellable and inside the approved `JBH` public catalog boundary;
- refuses malformed or unapproved checkout URLs;
- preserves exact Shopify cart identity while escaping the branded-host routing collision to the canonical shop host;
- leaves shipping, taxes, payment, and order creation to Shopify;
- does not expose Admin credentials or customer/order records to the browser.

The order-mutation webhook and owner/admin APIs do not belong in this public repository. The public site must not expose order details by sequential or user-supplied IDs.

## Deployment

Cloudflare Workers Builds should continue to run the normal verification lane:

```bash
npm run verify:deploy
```

Normal branch/default deployment uses route-free `wrangler.toml`; it must not be repurposed to claim `jussbeautifulhair.com`.

Production front-door activation is separately gated by `.github/workflows/frontdoor-activate.yml`. That workflow requires exact-current-main authority, explicit activation confirmation, the required Cloudflare production credentials, repository contracts, dry-run proof, exact-route verification, and live desktop/mobile Playwright after activation. Its rollback removes only a newly-created exact JBH Worker Route when the post-activation proof fails.

Repository merge, Worker upload, or a successful build is not by itself production-commerce proof. Keep source, CI, Cloudflare routing, active JussPay/Stripe checkout, signed receipt delivery, and live browser evidence separate.

Do not use temporary deployments, Preview URLs, preview aliases, Vercel, or a `workers.dev` production route.

## Documentation rule

Current `main` implementation and exact evidence outrank stale prose. JussPay/Stripe is the active commerce design; Shopify is retained for historical recovery only. Keep documentation aligned with verified source, CI, deployed release and provider outcomes. Do not expose credentials, private operational details or customer data, and do not promote source or deployment evidence into proof of successful payment or fulfillment.

## License

Copyright © 2024–2026 Juss Ray. All rights reserved. Proprietary software. See [LICENSE](LICENSE).
