import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [worker, catalogClient, cart, checkout, shop, product, home, liveSmoke] = await Promise.all([
  read("worker/index.ts"),
  read("client/src/lib/shopifyCatalog.ts"),
  read("client/src/lib/cart.tsx"),
  read("client/src/pages/Checkout.tsx"),
  read("client/src/pages/Shop.tsx"),
  read("client/src/pages/Product.tsx"),
  read("client/src/pages/Home.tsx"),
  read("scripts/shopify-physical-live-smoke.mjs"),
]);

test("Cloudflare owns the public Shopify catalog and cart bridge", () => {
  for (const required of [
    'shopDomain: "8qp1z2-az.myshopify.com"',
    'apiVersion: "2026-07"',
    'vendor: "JBH"',
    'checkoutHosts: ["jussbeautifulhair.com", "www.jussbeautifulhair.com", "8qp1z2-az.myshopify.com"]',
    '"/api/shopify/catalog"',
    '"/api/shopify/cart"',
    "SHOPIFY_CATALOG_QUERY",
    "SHOPIFY_VARIANT_PREFLIGHT_QUERY",
    "SHOPIFY_CART_CREATE_MUTATION",
    "CF-Connecting-IP",
    "Shopify-Storefront-Buyer-IP",
    "node.product.vendor === SHOPIFY_STOREFRONT.vendor",
    "node.availableForSale",
    "node.product.availableForSale",
  ]) {
    assert.ok(worker.includes(required), `missing Shopify Worker contract: ${required}`);
  }

  assert.match(worker, /shopifyStorefrontRequest<ShopifyCatalogData>\(\s*request,/);
  assert.match(worker, /shopifyStorefrontRequest<ShopifyVariantPreflightData>\(\s*request,/);
  assert.match(worker, /shopifyStorefrontRequest<ShopifyCartCreateData>\(\s*request,/);
  assert.doesNotMatch(worker, /X-Shopify-Storefront-Access-Token/);
  assert.doesNotMatch(worker, /SHOPIFY_ADMIN|admin[_-]?token/i);
  assert.match(worker, /merchandiseId:[\s\S]*ProductVariant/);
  assert.match(worker, /SHOPIFY_STOREFRONT\.checkoutHosts\.some/);
  assert.doesNotMatch(worker.slice(worker.indexOf("const shopifyCartSchema"), worker.indexOf("const checkoutSessionIdSchema")), /\bprice\b|\bcurrency\b|\btotal\b/);
});

test("Shopify vendor catalog uses bounded cursor pagination instead of a fixed one-page ceiling", () => {
  assert.match(worker, /catalogPageSize:\s*25/);
  assert.match(worker, /catalogMaxPages:\s*20/);
  assert.match(worker, /query JbhVendorCatalog\(\$first: Int!, \$after: String, \$query: String!\)/);
  assert.match(worker, /products\(first: \$first, after: \$after, query: \$query/);
  assert.match(worker, /for \(let page = 0; page < SHOPIFY_STOREFRONT\.catalogMaxPages; page \+= 1\)/);
  assert.match(worker, /after:\s*after/);
  assert.match(worker, /!nextCursor \|\| nextCursor === after/);
  assert.match(worker, /SHOPIFY_CATALOG_CURSOR_INVALID/);
  assert.match(worker, /after = nextCursor/);
  assert.match(worker, /SHOPIFY_CATALOG_PAGE_LIMIT/);

  assert.match(liveSmoke, /const catalogPageSize = 25/);
  assert.match(liveSmoke, /const catalogMaxPages = 20/);
  assert.match(liveSmoke, /\bafter(?:\s*:\s*after)?\s*,/);
  assert.match(liveSmoke, /products\.push\(\.\.\.catalog\.products\.nodes\)/);
  assert.match(liveSmoke, /pagesFetched/);
});

test("physical checkout sends only Shopify variant IDs and quantities", () => {
  // An unverified provider must never act as an implicit Shopify default.
  assert.match(checkout, /const \[checkoutMode, setCheckoutMode\] = useState<"pending" \| "shopify" \| "sandbox" \| "live">\("pending"\)/);
  const discovery = checkout.slice(checkout.indexOf("const discoverCheckoutMode"), checkout.indexOf("void discoverCheckoutMode()"));
  assert.match(discovery, /setApprovedCartKey\(null\);\s+setCheckoutMode\("pending"\);/);
  assert.match(discovery, /if \(!response\.ok \|\| state\.mode !== "shopify"\) \{[\s\S]*?setApprovedCartKey\(null\)[\s\S]*?setLegacyShopifyBlocked\(true\)[\s\S]*?return;/);
  assert.match(discovery, /setCheckoutMode\("shopify"\); setApprovedCartKey\(cartKey\);/);
  assert.match(checkout, /const placeOrder = async \(\) => \{\s*if \(!checkoutModeResolved \|\| checkoutMode === "pending" \|\| submitting\) return;/);
  assert.match(checkout, /disabled=\{submitting \|\| !checkoutModeResolved \|\| checkoutMode === "pending" \|\| mixedCart\}/);
  assert.match(checkout, /ready\("\/api\/jusspay\/live\/checkout", "live"\)/);
  assert.match(checkout, /ready\("\/api\/jusspay\/sandbox\/checkout", "sandbox"\)/);
  assert.match(checkout, /const checkoutPath =[\s\S]*"\/api\/jusspay\/live\/checkout"[\s\S]*"\/api\/jusspay\/sandbox\/checkout"[\s\S]*"\/api\/shopify\/cart"/);
  assert.match(checkout, /const checkoutModeResolved = approvedCartKey === cartKey/);
  assert.match(checkout, /if \(submittingRef\.current\) return;\s*submittingRef\.current = true;/);
  assert.match(discovery, /return state\.enabled === true && state\.mode === mode;/);
  assert.match(checkout, /merchandiseId:\s*item\.variantId/);
  assert.match(checkout, /quantity:\s*item\.qty/);
  assert.match(checkout, /assertApprovedShopifyCheckoutRedirect/);
  assert.match(checkout, /stripeCart \? \(checkoutMode === "live" \? "\/api\/jusspay\/live\/checkout" : "\/api\/jusspay\/sandbox\/checkout"\)/);
  assert.match(checkout, /mixedCart/);
  assert.match(checkout, /assertApprovedCheckoutRedirect\(data\.url!\)/);
  assert.doesNotMatch(checkout, /fetch\("\/api\/checkout"/);

  assert.match(cart, /variantId:\s*string/);
  assert.match(cart, /jbh_cart_v2/);
  assert.match(cart, /ProductVariant\\\/\\d\+/);
  assert.doesNotMatch(cart, /FREE_SHIP_THRESHOLD|FLAT_SHIPPING/);
});

test("branded Shopify checkout URLs escape the Cloudflare storefront without changing cart identity", () => {
  assert.match(catalogClient, /const checkoutHost = checkout\.hostname\.toLowerCase\(\)/);
  assert.match(catalogClient, /checkoutHost === "jussbeautifulhair\.com"/);
  assert.match(catalogClient, /checkout\.hostname = SHOPIFY_PUBLIC_CONTRACT\.shopDomain/);
});

test("customer-facing product surfaces read first-party commerce without a Shopify fallback", () => {
  for (const [name, source] of [
    ["shop", shop],
    ["product", product],
    ["home", home],
  ]) {
    assert.match(source, /useCommerceCatalog/);
    assert.doesNotMatch(source, /\bPRODUCTS\b/, `${name} must not render the static sellable catalog`);
  }

  assert.match(catalogClient, /fetch\("\/api\/commerce\/catalog"/);
  assert.doesNotMatch(catalogClient, /fetch\("\/api\/shopify\/catalog"/);
  assert.match(catalogClient, /staleTime:\s*30_000/);
  assert.match(catalogClient, /JBH_PRESENTATION_BY_HANDLE/);
  assert.match(catalogClient, /applyJbhPresentation/);
  assert.match(catalogClient, /allowedOptions/);
  assert.match(catalogClient, /if \(!presentation\) return null/);
  assert.match(catalogClient, /Approved Juss Beautiful Hair catalog is not available/);
  assert.match(catalogClient, /checkoutHosts:\s*\["jussbeautifulhair\.com",\s*"www\.jussbeautifulhair\.com",\s*"8qp1z2-az\.myshopify\.com"\]/);
  assert.doesNotMatch(
    catalogClient,
    /Dropship Beauty|Dropship Bundles|DSers|Faire|AZ Hair|APOHAIR|Indique|Jaipur|5S Hair/i,
  );
  assert.doesNotMatch(catalogClient, /X-Shopify-Storefront-Access-Token|access_token|STRIPE_SECRET_KEY/);
});

test("legacy Stripe checkout remains isolated as rollback-only server code", () => {
  assert.match(worker, /if \(url\.pathname === "\/api\/checkout"\)/);
  assert.match(worker, /createStripeClient/);
  // The legacy /api/checkout path stays absent, but the opt-in sandbox
  // must validate its hosted Stripe URL before browser navigation.
  assert.doesNotMatch(checkout, /createCheckoutAttemptId/);
  assert.match(checkout, /\(jussPayMode \|\| stripeCart\) \? assertApprovedCheckoutRedirect\(data\.url!\)/);
  assert.match(checkout, /stripeCart \? \(checkoutMode === "live" \? "\/api\/jusspay\/live\/checkout" : "\/api\/jusspay\/sandbox\/checkout"\)/);
  assert.match(worker, /getStripeCommerceState\(env, PRODUCTS, request\.url\)/);
});