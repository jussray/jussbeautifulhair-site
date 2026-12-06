import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const entry = readFileSync(new URL("../worker/entry.ts", import.meta.url), "utf8");
const checkout = readFileSync(new URL("../client/src/pages/Checkout.tsx", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const config = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const frontdoor = readFileSync(new URL("../wrangler.frontdoor.toml", import.meta.url), "utf8");

test("Stripe routes stay disabled by default at the outer Worker boundary", () => {
  assert.match(entry, /isLegacyStripeCheckout\(pathname\)\s*&&\s*!legacyStripeEnabled\(env\)/);
  assert.match(entry, /env\.ENABLE_LEGACY_STRIPE_CHECKOUT\?\.trim\(\)\.toLowerCase\(\)\s*===\s*"true"/);
  for (const deploymentConfig of [config, frontdoor]) {
    assert.match(deploymentConfig, /ENABLE_LEGACY_STRIPE_CHECKOUT\s*=\s*"false"/);
  }
});

test("JussPay activates only after explicit runtime readiness discovery", () => {
  assert.match(checkout, /const \[checkoutMode, setCheckoutMode\] = useState<"pending" \| "shopify" \| "sandbox" \| "live">\("pending"\)/);
  assert.match(checkout, /ready\("\/api\/jusspay\/live\/checkout", "live"\)/);
  assert.match(checkout, /ready\("\/api\/jusspay\/sandbox\/checkout", "sandbox"\)/);
  assert.match(checkout, /checkoutMode === "live"[\s\S]*"\/api\/jusspay\/live\/checkout"[\s\S]*checkoutMode === "sandbox"[\s\S]*"\/api\/jusspay\/sandbox\/checkout"[\s\S]*"\/api\/shopify\/cart"/);
  assert.match(checkout, /\(jussPayMode \|\| stripeCart\) \? assertApprovedCheckoutRedirect\(data\.url!\) : assertApprovedShopifyCheckoutRedirect\(data\.checkoutUrl!\)/);
  assert.match(checkout, /stripeCart \? \(checkoutMode === "live" \? "\/api\/jusspay\/live\/checkout" : "\/api\/jusspay\/sandbox\/checkout"\)/);
  assert.match(checkout, /mixedCart/);
  assert.doesNotMatch(checkout, /fetch\("\/api\/checkout"/);
});

test("Stripe checkout requires server credentials and uses idempotent sessions", () => {
  assert.match(worker, /if \(!storeOrigin \|\| !env\.STRIPE_SECRET_KEY\)/);
  assert.match(worker, /idempotencyKey:\s*`jbh-checkout-\$\{reference\}`/);
});

test("Unresolved checkout does not present Shopify as the default or submit payment", () => {
  assert.match(checkout, /setCheckoutMode\("pending"\)/);
  assert.match(checkout, /if \(!checkoutModeResolved \|\| checkoutMode === "pending" \|\| submitting\) return/);
  assert.match(checkout, /!checkoutModeResolved \? \(error \? "Checkout unavailable" : "Checking checkout"\)/);
  assert.match(checkout, /Continue to secure JussPay checkout/);
});

test("JussPay readback is independently exact-head bound and reports disabled checkout", () => {
  const workflow = readFileSync(new URL("../.github/workflows/shopify-headless-exact-head.yml", import.meta.url), "utf8");
  assert.match(workflow, /steps\.exact_worker_build\.outcome == 'success'/);
  const readback = readFileSync(new URL("../scripts/jusspay-production-proof.mjs", import.meta.url), "utf8");
  assert.match(workflow, /node scripts\/jusspay-production-proof\.mjs/);
  assert.match(readback, /expectedHead:\s*process\.env\.EXPECTED_HEAD_SHA/);
  assert.match(readback, /assert\.equal\(identity\.sourceCommitSha,\s*expectedHead[,)]/);
  assert.match(readback, /const checkoutReady\s*=\s*catalog\.mode\s*===\s*"live"/);
  assert.match(readback, /commercial launch remains blocked/);
});

test("the shared JussPay service is required across storefront deploy lanes", async () => {
  const { verifyJussPayBinding } = await import("../scripts/jusspay-binding-contract.mjs");
  const sandbox = readFileSync(new URL("../wrangler.sandbox.toml", import.meta.url), "utf8");
  for (const [source, target] of [[config, "jusspay"], [frontdoor, "jusspay"], [sandbox, "jusspay-jbh-sandbox"]]) {
    assert.doesNotThrow(() => verifyJussPayBinding(source, target));
    assert.throws(() => verifyJussPayBinding(source.replace('binding = "JBH_JUSSPAY"', '# binding = "JBH_JUSSPAY"'), target), /service binding/i);
    assert.throws(() => verifyJussPayBinding(source.replace('service = "' + target + '"', 'service = "unrelated-worker"'), target), /service binding/i);
    assert.throws(() => verifyJussPayBinding(source + '\n[[services]]\nbinding = "JBH_JUSSPAY"\nservice = "' + target + '"\n', target), /service binding/i);
    assert.throws(() => verifyJussPayBinding(source.replace('JBH_COMMERCE_PROVIDER = "jusspay"', 'JBH_COMMERCE_PROVIDER = "shopify"'), target), /provider/i);
    assert.throws(() => verifyJussPayBinding(source.replace('ENABLE_LEGACY_STRIPE_CHECKOUT = "false"', 'ENABLE_LEGACY_STRIPE_CHECKOUT = "true"'), target), /legacy/i);
    assert.throws(() => verifyJussPayBinding(source.replace('service = "' + target + '"', 'service = "' + target + '"\nenvironment = "preview"'), target), /service binding/i);
  }
});
