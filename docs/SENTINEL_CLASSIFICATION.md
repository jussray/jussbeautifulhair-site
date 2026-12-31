# JBH sentinel classification

A sentinel must classify each probe by its contract, never by status alone.

| Probe | Expected while JussPay is the commerce provider | Classification |
| --- | --- | --- |
| `GET /api/commerce/catalog` | HTTP 200; `mode` is `live`, `sandbox`, or `jusspay_unavailable`; `products` is an array | Catalog truth. `jusspay_unavailable` with 0 products means JussPay readiness gates are not all proven; it is not a Shopify outage. |
| `GET /api/jusspay/live/checkout` | HTTP 200 only when live checkout is enabled and ready; otherwise 404/503 | Checkout truth. A non-200 result is fail-closed, not a reason to enable charging. |
| `GET /api/shopify/catalog` | HTTP 503 with `{"error":"shopify_checkout_disabled"}` | Expected-disabled legacy route. This 503 is deliberate while `JBH_COMMERCE_PROVIDER` is not `shopify`; never report it as a catalog outage and never "fix" it by re-enabling Shopify. |
| `GET /api/shopify/cart` | HTTP 503 with `{"error":"shopify_checkout_disabled"}` | Expected-disabled legacy route, same rule as above. |

Rules:

- The catalog sentinel probes `/api/commerce/catalog`, not the legacy Shopify route.
- A legacy-Shopify 503 with `shopify_checkout_disabled` is a passing
  fail-closed check. Any other status or error body on that route is a
  classification failure to investigate.
- `jusspay_unavailable` / 0 products is fixed only by proving the JussPay
  readiness chain (founder approval, emergency state, receipts, vendor
  authority freshness, receiver bindings) under founder authority. It is
  never fixed by flipping the provider back to Shopify, by a Shopify write,
  or by activating payments from a sentinel lane.
- Prices come from the server-side catalog only; the governing entry price
  is $75. A client-sent price is never a price.
- WhatsApp stays fail-closed: no number, secret, or provider activation is
  introduced by a sentinel fix.
