import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const script = readFileSync(
  new URL("../scripts/catalog-images-live-playwright.mjs", import.meta.url),
  "utf8",
);
const workflow = readFileSync(
  new URL("../.github/workflows/shopify-headless-exact-head.yml", import.meta.url),
  "utf8",
);

test("live catalog image proof retains byte pins for any still-static approved assets", () => {
  assert.match(script, /bundle-bodywave\.jpg": "724cc5b252926d94059cb737ac949449196e86eafaabf03a845ae752adf96240"/);
  assert.match(script, /bundle-loosewave\.jpg": "9e3961d9fa3d378d808083b1495ec08cf7528ef2164f0208b6a355aae9afe724"/);
  assert.match(script, /createHash\("sha256"\)/);
  assert.match(script, /STATIC_IMAGE_BY_HANDLE/);
  assert.match(script, /PINNED_ASSETS/);
  assert.match(script, /expectedOrigin = "https:\/\/jussbeautifulhair\.com"/);
});

test("approved live Shopify handles separate image authority from held missing-media state", () => {
  assert.match(script, /LIVE_SHOPIFY_HANDLES/);
  assert.match(script, /approvedLiveShopifyProduct\\\(/);
  assert.match(script, /fetch\(`\$\{baseURL\}\/api\/shopify\/catalog`/);
  assert.match(script, /authorityByHandle/);
  assert.match(script, /product\.image/);
  assert.match(script, /HELD_LIVE_SHOPIFY_HANDLES/);
  assert.match(script, /if \(!product\.image\.trim\(\)\)/);
  assert.match(script, /APPROVED_IMAGE_BY_HANDLE\[handle\] = ""/);
  assert.match(script, /APPROVED_IMAGE_BY_HANDLE\[handle\] = product\.image/);
  assert.match(script, /has no approved Shopify image but rendered publicly/);
});

test("live catalog image proof checks loading, shell parity, supplier privacy, and image-authorized bundle deals", () => {
  assert.match(script, /naturalWidth > 0/);
  assert.match(script, /media is not square/);
  assert.match(script, /card widths differ/);
  assert.match(script, /SUPPLIER_IDENTITY = \/Dropship Beauty\|/);
  assert.match(script, /BUNDLE_DEAL_HANDLES = LIVE_SHOPIFY_HANDLES\.filter/);
  assert.match(script, /!HELD_LIVE_SHOPIFY_HANDLES\.has\(handle\)/);
  assert.match(script, /bundle deal \$\{handle\} is not live/);
});

test("live catalog image proof walks card to PDP to cart on desktop and mobile without payment", () => {
  assert.match(script, /img-product/);
  assert.match(script, /row-cart-\$\{journeyHandle\}/);
  assert.match(script, /JOURNEY_PREFERENCE = \["body-wave-human-hair-bundles", "loose-wave-human-hair-bundles"\]/);
  assert.match(script, /no allowlisted product with an approved image is sellable live/);
  assert.match(script, /cart thumbnail/);
  assert.match(script, /\{ width: 1440, height: 1100 \}/);
  assert.match(script, /\{ width: 390, height: 844 \}/);
  assert.match(script, /x-jbh-traffic-class": "proof"/);
  assert.doesNotMatch(script, /button-checkout|button-place-order|api\/shopify\/cart/);
});

test("every rendered card must match the exact approved static or current Shopify image", () => {
  assert.match(script, /APPROVED_IMAGE_BY_HANDLE/);
  assert.match(script, /imageIdentity\(src\)/);
  assert.match(script, /imageIdentity\(approved\)/);
  assert.match(script, /renders \$\{src\}, not its approved \$\{approved\}/);
  assert.match(script, /held on the placeholder but rendered an image/);
  assert.match(script, /addEventListener\("error"/);
  assert.match(script, /IMAGE_TIMEOUT_MS/);
});

test("live catalog image proof records held Shopify handles in retained evidence", () => {
  assert.match(script, /heldLiveShopifyHandles: \[\.\.\.HELD_LIVE_SHOPIFY_HANDLES\]/);
});

test("live catalog image proof requires the displayed price to equal the selected live Shopify variant", () => {
  assert.match(script, /\/api\/shopify\/catalog/);
  assert.match(script, /variant\.option === chosenOption/);
  assert.match(script, /assert\.equal\(\s*price,\s*expectedPrice/);
  assert.match(script, /cart row lost the live price/);
});

test("read-only image ledger compares Shopify media to JBH images visually, including fine detail", () => {
  const ledger = readFileSync(
    new URL("../scripts/shopify-image-ledger.mjs", import.meta.url),
    "utf8",
  );
  assert.match(ledger, /dhash/);
  assert.match(ledger, /detailDifference/);
  assert.match(ledger, /DETAIL_MATCH_SHARE = 0\.0003/);
  assert.match(ledger, /stale image: same photo but/);
  const graphql = ledger.match(/const query = `([\s\S]*?)`;/)?.[1] ?? "";
  assert.match(graphql, /query JbhImageLedger/);
  assert.doesNotMatch(
    graphql,
    /\btags\b|\bmutation\b/i,
    "ledger must stay read-only and never read supplier tags",
  );
  assert.match(
    workflow,
    /if: github\.event_name == 'workflow_dispatch'\n[\s\S]*?run: node scripts\/shopify-image-ledger\.mjs/,
  );
});

test("production evidence selects the active provider and retains Shopify image proof only for Shopify", () => {
  const production = workflow.slice(workflow.indexOf("  production-proof:"));
  assert.match(production, /run: node scripts\/catalog-images-live-playwright\.mjs/);
  assert.match(production, /if: needs\.verify\.outputs\.commerce_provider == 'shopify'/);
  assert.match(production, /- name: Prove JussPay production provider without issuing payment\n\s+if: always\(\) && steps\.exact_worker_build\.outcome == 'success' && steps\.trusted_browser_config\.outcome == 'success' && needs\.verify\.outputs\.commerce_provider == 'jusspay'/);
  assert.match(production, /node scripts\/jusspay-production-proof\.mjs/);
  assert.match(production, /artifact:\/\/jusspay-production\/provider\.json/);
  assert.match(production, /^\s+artifacts\/jusspay-production\/\s*$/m);
  assert.match(workflow, /artifacts\/catalog-images-live\//);
});
