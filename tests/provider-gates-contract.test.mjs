import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

const localManifest = await readJson("control-room.manifest.json");
const providerGates = await readJson(".control-room/provider-gates.json");
const frontdoorWorkflow = await readFile(".github/workflows/frontdoor-activate.yml", "utf8");
const founderFunnelWorkflow = await readFile(".github/workflows/founder-funnel-exact-head.yml", "utf8");

test("Control Room exports Shopify-first commerce truth without promoting stale Stripe proof", () => {
  const sourceOfTruth = localManifest.authority?.sourceOfTruth ?? "";

  assert.match(sourceOfTruth, /Shopify Storefront Cart plus Shopify-hosted checkout/);
  assert.doesNotMatch(sourceOfTruth, /Stripe redirect behavior/);
  assert.equal(localManifest.authority?.providerGates, ".control-room/provider-gates.json");
  assert.equal(localManifest.evidence?.status, "historical-source-contract");
  assert.equal(localManifest.evidence?.currentHeadReacquireRequired, true);
  assert.ok(localManifest.controlRoom?.surfaces?.includes(".github/workflows/frontdoor-activate.yml"));
  assert.ok(localManifest.controlRoom?.surfaces?.includes("wrangler.frontdoor.toml"));
});

test("provider gates remain non-authorizing, non-stale, and externally evidenced", () => {
  assert.equal(providerGates.projectId, "juss-beautiful-hair");
  assert.equal(providerGates.repository, "jussray/jussbeautifulhair-site");
  assert.equal(providerGates.truthBoundary?.sourceMaySelfPromoteProviderGate, false);
  assert.equal(providerGates.truthBoundary?.currentHeadMustBeReacquiredBeforeExecution, true);
  assert.equal(providerGates.truthBoundary?.continuityMarkersAuthorize, false);

  const gates = new Map(providerGates.gates.map((gate) => [gate.id, gate]));
  const frontdoor = gates.get("branded-frontdoor-provider-activation");
  const founderFunnel = gates.get("founder-funnel-cloudflare-readback");
  const governance = gates.get("github-main-provider-governance");

  assert.ok(frontdoor, "front-door provider gate must remain represented");
  assert.equal(frontdoor.portfolioStatus, "unverified");
  assert.equal(frontdoor.authority, "cloudflare-provider-readback");
  assert.equal(frontdoor.decisionMode, "readback-first");
  assert.match(frontdoor.conditionalMutation ?? "", /only when read-only provider state proves the canonical route is absent/);

  assert.ok(founderFunnel, "Founder Funnel Cloudflare readback gate must remain represented");
  assert.equal(founderFunnel.portfolioStatus, "unverified");
  assert.equal(founderFunnel.authority, "cloudflare-provider-readback");
  assert.equal(founderFunnel.sourceCarrier, ".github/workflows/founder-funnel-exact-head.yml");
  assert.ok(founderFunnel.supportingSource?.includes("scripts/verify-founder-funnel-readback.mjs"));

  assert.ok(governance, "GitHub provider governance gate must remain represented");
  assert.equal(governance.portfolioStatus, "unverified");
  assert.equal(governance.authority, "github-provider-readback");

  for (const gate of providerGates.gates) {
    assert.equal(gate.portfolioStatus, "unverified", `${gate.id} must not freeze mutable provider state in source`);
  }

  assert.equal(providerGates.proofCookie?.authorizes, false);
});

test("front-door carrier remains readback-first, exact-head, browser-proved, and fail-closed", () => {
  assert.match(frontdoorWorkflow, /workflow_dispatch:/);
  assert.match(frontdoorWorkflow, /expected_main_sha:/);
  assert.match(frontdoorWorkflow, /test \"\$EXPECTED_HEAD_SHA\" = \"\$actual\"/);
  assert.match(frontdoorWorkflow, /node scripts\/frontdoor-live-playwright\.mjs/);
  assert.match(frontdoorWorkflow, /Prove JussPay production provider without issuing payment/);
  assert.match(frontdoorWorkflow, /node scripts\/jusspay-production-proof\.mjs/);
  const readback = readFileSync(new URL("../scripts/jusspay-production-proof.mjs", import.meta.url), "utf8");
  assert.match(readback, /await probe\("\/api\/shopify\/catalog",\s*"legacy-shopify",\s*503\)/);
  assert.match(readback, /legacyShopifyDisabled:\s*true/);
  assert.ok(!frontdoorWorkflow.includes("node scripts/shopify-production-playwright.mjs"));
  assert.ok(providerGates.gates.find((gate) => gate.id === "branded-frontdoor-provider-activation")?.completionRequires?.some((item) => item.includes("JussPay production-provider readback")));
  assert.match(frontdoorWorkflow, /Remove newly-created route if post-activation proof fails/);
  assert.match(frontdoorWorkflow, /if: failure\(\) && steps\.activate_route\.outcome == 'success'/);
});

test("Founder Funnel production readback fails closed until Cloudflare provider authority is visible", () => {
  assert.match(founderFunnelWorkflow, /environment: Production/);
  assert.match(founderFunnelWorkflow, /Verify production Cloudflare credentials are present/);
  assert.match(founderFunnelWorkflow, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(founderFunnelWorkflow, /CLOUDFLARE_ACCOUNT_ID: \$\{\{ secrets\.CLOUDFLARE_ACCOUNT_ID \}\}/);
  assert.match(founderFunnelWorkflow, /node scripts\/verify-founder-funnel-readback\.mjs/);
});
