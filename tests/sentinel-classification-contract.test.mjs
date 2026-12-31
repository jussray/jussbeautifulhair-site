import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const proof = readFileSync(new URL("../scripts/jusspay-production-proof.mjs", import.meta.url), "utf8");
const classification = readFileSync(new URL("../docs/SENTINEL_CLASSIFICATION.md", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../shared/catalog.ts", import.meta.url), "utf8");

test("legacy Shopify 503 is expected-disabled, never a catalog outage", () => {
  // Worker: both legacy routes fail closed while JussPay owns commerce.
  assert.match(worker, /url\.pathname === "\/api\/shopify\/catalog"/);
  assert.match(worker, /url\.pathname === "\/api\/shopify\/cart"/);
  assert.match(worker, /env\.JBH_COMMERCE_PROVIDER !== "shopify"/);
  assert.match(worker, /shopify_checkout_disabled/);
  // Production proof already expects the legacy route to answer 503.
  assert.match(proof, /probe\("\/api\/shopify\/catalog","legacy-shopify",503\)/);
  // Classification doc names the rule so sentinels stop re-reporting it.
  assert.match(classification, /Expected-disabled legacy route/);
  assert.match(classification, /never report it as a catalog outage/);
});

test("catalog sentinel truth is the commerce route, fail-closed when unready", () => {
  assert.match(worker, /url\.pathname === "\/api\/commerce\/catalog"/);
  assert.match(worker, /jusspay_unavailable/);
  assert.match(classification, /catalog sentinel probes `\/api\/commerce\/catalog`/);
  assert.match(classification, /never fixed by flipping the provider back to Shopify/);
});

test("governing entry price stays $75 and WhatsApp stays fail-closed", () => {
  assert.match(catalog, /price: 75/);
  assert.doesNotMatch(catalog, /price: 89/);
  assert.match(classification, /governing entry price\s+is \$75/);
  assert.match(classification, /WhatsApp stays fail-closed/);
});
