import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const activationWorkflow = await readFile(
  new URL("../.github/workflows/frontdoor-activate.yml", import.meta.url),
  "utf8",
);
const mainShopifyWorkflow = await readFile(
  new URL("../.github/workflows/shopify-headless-exact-head.yml", import.meta.url),
  "utf8",
);
const frontdoorConfig = await readFile(
  new URL("../wrangler.frontdoor.toml", import.meta.url),
  "utf8",
);
const livePlaywright = await readFile(
  new URL("../scripts/frontdoor-live-playwright.mjs", import.meta.url),
  "utf8",
);
const shopifyProductionPlaywright = await readFile(
  new URL("../scripts/shopify-production-playwright.mjs", import.meta.url),
  "utf8",
);
const liveBrowserSource = await readFile(
  new URL("../scripts/jbh-live-browser.mjs", import.meta.url),
  "utf8",
);
const worker = await readFile(
  new URL("../worker/index.ts", import.meta.url),
  "utf8",
);
const workerEntry = await readFile(
  new URL("../worker/entry.ts", import.meta.url),
  "utf8",
);
const metaAgentKnowledge = JSON.parse(
  await readFile(
    new URL("../client/public/.well-known/jbh-meta-agent.json", import.meta.url),
    "utf8",
  ),
);

test("front-door production activation remains manual, founder-approved, and exact-head gated", () => {
  assert.match(activationWorkflow, /^on:\s*\n\s+workflow_dispatch:/m);
  assert.doesNotMatch(activationWorkflow, /^\s+(?:push|pull_request|schedule):/m);
  assert.match(activationWorkflow, /environment:\s*Production/);
  assert.match(activationWorkflow, /expected_main_sha:/);
  assert.match(activationWorkflow, /confirm_domain:/);
  assert.match(activationWorkflow, /confirm_action:/);
  assert.match(activationWorkflow, /test \"\$GITHUB_ACTOR\" = \"jussray\"/);
  assert.match(activationWorkflow, /test \"\$GITHUB_REF\" = \"refs\/heads\/main\"/);
  assert.match(activationWorkflow, /test \"\$GITHUB_SHA\" = \"\$actual\"/);
  assert.match(activationWorkflow, /test \"\$EXPECTED_HEAD_SHA\" = \"\$actual\"/);
  assert.match(activationWorkflow, /test \"\$CONFIRM_DOMAIN\" = \"jussbeautifulhair\.com\"/);
  assert.match(activationWorkflow, /test \"\$CONFIRM_ACTION\" = \"activate-frontdoor\"/);
});

test("manual activation stamps exact public build provenance without impersonating Workers Builds", () => {
  assert.match(activationWorkflow, /JBH_PUBLIC_BUILD_PROVIDER: cloudflare-manual-activation/);
  assert.match(activationWorkflow, /JBH_PUBLIC_BUILD_SHA: \$\{\{ env\.EXPECTED_HEAD_SHA \}\}/);
  assert.match(activationWorkflow, /npm run verify:deploy/);
});

test("front-door activation requires Cloudflare credentials and proxied root DNS", () => {
  assert.match(activationWorkflow, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(activationWorkflow, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(activationWorkflow, /dns_records/);
  assert.match(
    activationWorkflow,
    /select\(\.name == \"jussbeautifulhair\.com\" and \.proxied == true\)/,
  );
  assert.match(activationWorkflow, /test \"\$proxied_count\" -ge 1/);
});

test("first activation blocks every route pattern that overlaps the apex hostname", () => {
  assert.ok(activationWorkflow.includes("workers/routes"));
  assert.ok(activationWorkflow.includes("ascii_downcase | test("));
  assert.ok(activationWorkflow.includes("jussbeautifulhair"));
  assert.ok(activationWorkflow.includes('test "$conflicting_routes" -eq 0'));

  const overlapsApex = (pattern) => {
    const route = pattern.toLowerCase().replace("https://", "").replace("http://", "");
    const hostname = route.split("/")[0];
    return hostname === "jussbeautifulhair.com" || hostname === "*jussbeautifulhair.com";
  };

  const existingSubdomainRoutes = [
    "*.jussbeautifulhair.com/*",
    "www.jussbeautifulhair.com",
    "app.jussbeautifulhair.com",
    "api.jussbeautifulhair.com/*",
    "*hello.jussbeautifulhair.com/*",
  ];
  const apexOverlappingRoutes = [
    "jussbeautifulhair.com",
    "jussbeautifulhair.com/*",
    "jussbeautifulhair.com/cart/*",
    "https://jussbeautifulhair.com/cart/*",
    "*jussbeautifulhair.com/*",
    "https://*jussbeautifulhair.com/cart/*",
  ];

  assert.deepEqual(existingSubdomainRoutes.filter(overlapsApex), []);
  assert.deepEqual(apexOverlappingRoutes.filter(overlapsApex), apexOverlappingRoutes);
});
test("Wrangler activation is pinned, dry-run first, and uses only the front-door config", () => {
  assert.match(activationWorkflow, /WRANGLER_VERSION: 4\.114\.0/);
  assert.match(activationWorkflow, /--var RELEASE_SHA:\$\{EXPECTED_HEAD_SHA\}/);
  const dryRunIndex = activationWorkflow.indexOf(
    "deploy --config wrangler.frontdoor.toml --var RELEASE_SHA:${EXPECTED_HEAD_SHA} --dry-run",
  );
  const activationIndex = activationWorkflow.indexOf(
    "deploy --config wrangler.frontdoor.toml --var RELEASE_SHA:${EXPECTED_HEAD_SHA}\n",
  );
  assert.ok(dryRunIndex >= 0, "Pinned front-door dry run is missing.");
  assert.ok(activationIndex > dryRunIndex, "Live activation must occur only after the dry run.");
  assert.doesNotMatch(activationWorkflow, /wrangler@(?:latest|next)/i);
  assert.doesNotMatch(activationWorkflow, /--temporary\b/i);
});

test("post-deploy route identity is exact and failed proof removes only that route", () => {
  assert.match(
    activationWorkflow,
    /select\(\.pattern == \"jussbeautifulhair\.com\/\*\" and \.script == \"jussbeautifulhair-site\"\)/,
  );
  assert.match(activationWorkflow, /test \"\$route_count\" -eq 1/);
  assert.match(
    activationWorkflow,
    /if: failure\(\) && steps\.activate_route\.outcome == 'success'/,
  );
  assert.match(activationWorkflow, /curl[^\n]*--fail-with-body[\s\S]*-X DELETE/);
  assert.match(
    activationWorkflow,
    /workers\/routes\/\$route_id/,
  );
});

test("live Playwright proof binds to the branded origin and rejects Shopify password wall", () => {
  assert.match(livePlaywright, /https:\/\/jussbeautifulhair\.com/);
  assert.match(livePlaywright, /\.well-known\/jbh-build-proof\.json/);
  assert.match(livePlaywright, /const buildProofPage = await browser\.newPage/);
  assert.match(livePlaywright, /jbh-public-build-proof-v1/);
  assert.match(livePlaywright, /buildProof\.sourceCommitSha === expectedHead/);
  assert.match(livePlaywright, /buildProof\.publicSafe === true/);
  assert.match(livePlaywright, /cloudflare-workers-builds/);
  assert.match(livePlaywright, /cloudflare-manual-activation/);
  assert.doesNotMatch(livePlaywright, /versionPage\.goto/);
  assert.match(livePlaywright, /identityTransport: "chromium-navigation"/);
  assert.match(livePlaywright, /identityEvidenceRole: "identity-observation"/);
  assert.match(livePlaywright, /identityAuthority: "none"/);
  assert.match(livePlaywright, /x-frame-options/);
  assert.match(livePlaywright, /content-signal/);
  assert.match(livePlaywright, /enter store using password/);
  assert.match(livePlaywright, /this store is password protected/);
  assert.match(livePlaywright, /opening soon/);
  assert.match(livePlaywright, /\"shipping\", \"returns\", \"privacy\", \"terms\"/);
  assert.match(livePlaywright, /Juss Beautiful Hair/);
  assert.match(livePlaywright, /knowledgeContentType/);
  assert.match(livePlaywright, /application\/json/);
  assert.match(livePlaywright, /returned non-JSON content/);
  assert.match(activationWorkflow, /node scripts\/frontdoor-live-playwright\.mjs/);
});

test("JussPay production provider proof is exact-deploy bound and never submits payment", () => {
  const frontdoorProofIndex = activationWorkflow.indexOf("node scripts/frontdoor-live-playwright.mjs");
  const jusspayProofIndex = activationWorkflow.indexOf("Prove JussPay production provider without issuing payment");
  const rollbackIndex = activationWorkflow.indexOf("Remove newly-created route if post-activation proof fails");

  assert.ok(frontdoorProofIndex >= 0, "Front-door live proof is missing.");
  assert.ok(jusspayProofIndex > frontdoorProofIndex, "JussPay provider proof must run after exact front-door proof.");
  assert.ok(rollbackIndex > jusspayProofIndex, "JussPay provider proof must remain inside the post-activation rollback boundary.");
  assert.ok(activationWorkflow.includes("node scripts/jusspay-production-proof.mjs"));
  assert.ok(mainShopifyWorkflow.includes("node scripts/jusspay-production-proof.mjs"));
  assert.ok(!activationWorkflow.includes("node scripts/shopify-production-playwright.mjs"));
  const proofStep = mainShopifyWorkflow.split("Prove JussPay production provider without issuing payment")[1].split("Write canonical production receipt")[0];
  assert.match(proofStep,/JBH_PROOF_BROWSER_MODE: cloudflare-cdp/);
  assert.doesNotMatch(proofStep,/await fetch\(/);
});
test("candidate proof never receives Cloudflare credentials and release proof runs on trusted push", () => {
  const smokeIndex = mainShopifyWorkflow.indexOf("Verify live Shopify catalog and no-payment cart");
  const boundaryIndex = mainShopifyWorkflow.indexOf("Record candidate-only evidence boundary");
  const providerIndex = mainShopifyWorkflow.indexOf("Wait for exact Cloudflare Worker build");
  assert.ok(smokeIndex >= 0);
  assert.ok(boundaryIndex > smokeIndex);
  assert.ok(providerIndex > boundaryIndex);
  assert.doesNotMatch(mainShopifyWorkflow, /Resolve current main SHA for candidate production witness/);
  assert.doesNotMatch(mainShopifyWorkflow, /Exercise candidate production witness against exact live base/);
  assert.match(mainShopifyWorkflow, /Candidate checks are source\/local proofs only/);
  assert.match(mainShopifyWorkflow, /if: github\.event_name == 'push'[\s\S]*?JBH_PROOF_BROWSER_MODE: cloudflare-cdp/);
  assert.match(mainShopifyWorkflow, /secrets\.CLOUDFLARE_BROWSER_RUN_TOKEN/);
  assert.match(mainShopifyWorkflow, /secrets\.CLOUDFLARE_ACCOUNT_ID/);

  const candidateBlock = mainShopifyWorkflow.split("  verify:")[1].split("  production-proof:")[0];
  const productionBlock = mainShopifyWorkflow.split("  production-proof:")[1];
  assert.doesNotMatch(candidateBlock, /CLOUDFLARE_BROWSER_RUN_TOKEN/);
  assert.doesNotMatch(candidateBlock, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(productionBlock, /name: Verify trusted production Shopify browser proof/);
  assert.match(productionBlock, /environment:\s*\n\s+name: Production/);
  assert.match(productionBlock, /deployment:\s*false/);
  assert.match(productionBlock, /secrets\.CLOUDFLARE_BROWSER_RUN_TOKEN/);
  assert.match(productionBlock, /secrets\.CLOUDFLARE_ACCOUNT_ID/);

  assert.match(livePlaywright, /connectJbhProofBrowser\(chromium\)/);
  assert.match(shopifyProductionPlaywright, /connectJbhProofBrowser\(chromium\)/);
  assert.match(liveBrowserSource, /chromium\.connectOverCDP/);
  assert.match(liveBrowserSource, /browser-run\/devtools\/browser/);
  assert.match(liveBrowserSource, /Unsupported JBH proof browser mode/);
  // The existing, approved manual activation uses the same trusted proof transport.
  assert.match(activationWorkflow, /JBH_PROOF_BROWSER_MODE: cloudflare-cdp/);
  assert.match(activationWorkflow, /secrets\.CLOUDFLARE_BROWSER_RUN_TOKEN/);
});

test("founder-only manual Browser Run preflight cannot initiate a deploy or payment", () => {
  assert.match(mainShopifyWorkflow, /browser_token_preflight:/);
  assert.match(mainShopifyWorkflow, /type: boolean/);
  assert.match(mainShopifyWorkflow, /browser-run-token-preflight:/);
  assert.match(mainShopifyWorkflow, /github\.actor == 'jussray'/);
  assert.match(mainShopifyWorkflow, /github\.event_name == 'workflow_dispatch'/);
  assert.match(mainShopifyWorkflow, /github\.ref == 'refs\/heads\/fix\/jbh-version-browser-proof-20261015'/);
  assert.match(mainShopifyWorkflow, /node scripts\/jbh-browser-preflight\.mjs/);
  assert.match(mainShopifyWorkflow, /inputs\.browser_token_preflight != true/);
  const preflightBlock = mainShopifyWorkflow.split("  browser-run-token-preflight:")[1].split("  verify:")[0];
  assert.match(preflightBlock, /environment:\s*\n\s+name: Production/);
  assert.match(preflightBlock, /deployment:\s*false/);
  assert.match(preflightBlock, /secrets\.CLOUDFLARE_BROWSER_RUN_TOKEN/);
  assert.doesNotMatch(preflightBlock, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.doesNotMatch(preflightBlock, /wrangler deploy|checkoutUrl|submit.*payment/);
});

test("main commerce gate waits for the exact Worker build and emits verified only after live Playwright", () => {
  assert.match(mainShopifyWorkflow, /^\s*push:\s*\n\s+branches: \[main\]/m);
  assert.match(mainShopifyWorkflow, /checks: read/);
  assert.match(mainShopifyWorkflow, /Workers Builds: jussbeautifulhair-site/);
  // Manual ledger dispatches must not cancel the push release proof.
  assert.match(mainShopifyWorkflow, /group: shopify-checkout-bridge-\$\{\{ github\.event_name \}\}-/);
  // Worker builds have reported ~6.5 min after job start; keep a ~10 min window.
  assert.match(mainShopifyWorkflow, /for attempt in \{1\.\.300\}; do/);
  const providerIndex = mainShopifyWorkflow.indexOf("Wait for exact Cloudflare Worker build");
  const frontdoorIndex = mainShopifyWorkflow.indexOf("node scripts/frontdoor-live-playwright.mjs", providerIndex);
  const productionIndex = mainShopifyWorkflow.indexOf("node scripts/shopify-production-playwright.mjs", frontdoorIndex);
  const receiptIndex = mainShopifyWorkflow.indexOf("Write canonical production receipt");
  assert.ok(providerIndex >= 0, "Exact Worker-build wait is missing.");
  assert.ok(frontdoorIndex > providerIndex, "Live front-door Playwright must follow exact provider build proof.");
  assert.ok(productionIndex > frontdoorIndex, "Production Shopify Playwright must follow live SHA proof.");
  assert.ok(receiptIndex > productionIndex, "Verified receipt must be emitted only after both live browser gates.");
  assert.match(mainShopifyWorkflow, /schema: 'juss\/jbh-production-evidence-receipt@v2'/);
  assert.match(mainShopifyWorkflow, /live_state: 'verified'/);
  assert.match(mainShopifyWorkflow, /authority: 'none'/);
  assert.match(mainShopifyWorkflow, /self_authorizing: false/);
  assert.match(mainShopifyWorkflow, /evidence_role: 'observation'/);
  assert.match(mainShopifyWorkflow, /lockfile_sha256: lockfileSha256/);
  assert.match(mainShopifyWorkflow, /commit_sha: sha/);
  assert.match(mainShopifyWorkflow, /run_id: runId/);
  assert.match(mainShopifyWorkflow, /Workers Builds: jussbeautifulhair-site/);
  assert.match(mainShopifyWorkflow, /artifact:\/\/frontdoor-live\/manifest\.json/);
  assert.match(mainShopifyWorkflow, /artifact:\/\/shopify-production\//);
  assert.match(mainShopifyWorkflow, /runtime:\/\/\$\{url\.host\}\/\.well-known\/jbh-build-proof\.json/);
  assert.match(mainShopifyWorkflow, /non_authoritative_markers: \['receipt'\]/);
  assert.match(mainShopifyWorkflow, /https:\/\/jussbeautifulhair\.com\/\.well-known\/jbh-build-proof\.json/);
  assert.doesNotMatch(mainShopifyWorkflow, /wrangler[^\n]*deploy/i);
});

test("front-door Wrangler config preserves existing same-Worker routes and adds the apex", () => {
  const routeBlocks = frontdoorConfig.match(/^\s*\[\[routes\]\]\s*$/gm) ?? [];
  assert.equal(routeBlocks.length, 4);
  assert.match(frontdoorConfig, /^pattern\s*=\s*\"jussbeautifulhair\.com\/\*\"\s*$/m);
  assert.match(frontdoorConfig, /^pattern\s*=\s*\"\*\.jussbeautifulhair\.com\/\*\"\s*$/m);
  assert.match(frontdoorConfig, /^pattern\s*=\s*\"app\.jussbeautifulhair\.com\"\s*$/m);
  assert.match(frontdoorConfig, /^pattern\s*=\s*\"www\.jussbeautifulhair\.com\"\s*$/m);
  assert.match(frontdoorConfig, /run_worker_first\s*=\s*true/);
  assert.doesNotMatch(frontdoorConfig, /custom_domain\s*=\s*true/i);
});

test("Meta Business Agent knowledge endpoint is explicit Worker-routed JSON", () => {
  assert.equal(metaAgentKnowledge.schema, "jbh-meta-business-agent@v1");
  assert.equal(metaAgentKnowledge.brand, "Juss Beautiful Hair");
  assert.match(workerEntry, /import metaAgentKnowledge from \"\.\.\/client\/public\/\.well-known\/jbh-meta-agent\.json\"/);
  assert.match(workerEntry, /META_AGENT_KNOWLEDGE_PATH = \"\/\.well-known\/jbh-meta-agent\.json\"/);
  assert.match(workerEntry, /pathname === META_AGENT_KNOWLEDGE_PATH/);
  assert.match(workerEntry, /\"Content-Type\": \"application\/json; charset=utf-8\"/);
  assert.match(workerEntry, /JSON\.stringify\(metaAgentKnowledge\)/);
});

test("Worker version route reads the explicit release binding", () => {
  assert.match(worker, /url\.pathname === \"\/version\"/);
  assert.match(worker, /function getReleaseSha\(env: Env\)/);
  assert.match(worker, /sha: getReleaseSha\(env\)/);
});

test("Control Room routing evidence matches worker-first storefront reality", async () => {
  const repositoryManifest = JSON.parse(
    await readFile(
      new URL("../.control-room/repository.manifest.json", import.meta.url),
      "utf8",
    ),
  );
  const deploymentCapability = repositoryManifest.capabilities.find(
    ({ id }) => id === "production-only-cloudflare-deployment",
  );
  const routingAssertion = deploymentCapability?.usageAssertions?.find(
    ({ id }) => id === "wrangler-routes-api-first",
  );
  assert.equal(routingAssertion?.marker, "run_worker_first = true");
});