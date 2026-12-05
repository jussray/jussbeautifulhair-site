import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const liveProof = await readFile(
  new URL("../scripts/frontdoor-live-playwright.mjs", import.meta.url),
  "utf8",
);
const workflow = await readFile(
  new URL("../.github/workflows/shopify-headless-exact-head.yml", import.meta.url),
  "utf8",
);
const providerGates = JSON.parse(await readFile(
  new URL("../.control-room/provider-gates.json", import.meta.url),
  "utf8",
));
const commerceSeam = JSON.parse(await readFile(
  new URL("../.control-room/commerce-seam.json", import.meta.url),
  "utf8",
));

test("trusted production identity uses the public-safe build proof, not a public /version requirement", () => {
  assert.match(liveProof, /\.well-known\/jbh-build-proof\.json/);
  assert.match(liveProof, /jbh-public-build-proof-v1/);
  assert.match(liveProof, /sourceCommitSha/);
  assert.match(liveProof, /publicSafe/);
  assert.match(liveProof, /sourceCommitSha === expectedHead/);
  assert.doesNotMatch(liveProof, /versionPage\.goto\(/);

  assert.match(workflow, /\.well-known\/jbh-build-proof\.json/);
  assert.doesNotMatch(
    workflow,
    /runtime:\/\/\$\{url\.host\}\/version/,
  );

  const frontdoor = providerGates.gates.find((gate) => gate.id === "branded-frontdoor-provider-activation");
  assert.ok(frontdoor);
  assert.ok(
    frontdoor.completionRequires.some((item) =>
      item.includes("/.well-known/jbh-build-proof.json") && item.includes("exact SHA")
    ),
  );
  assert.ok(!frontdoor.completionRequires.some((item) => item.includes("live /version identity")));

  assert.ok(
    commerceSeam.productionTruth.requiredProof.some((item) =>
      item.includes("/.well-known/jbh-build-proof.json") && item.includes("exact deployed release SHA")
    ),
  );
  assert.ok(
    !commerceSeam.productionTruth.requiredProof.some((item) =>
      item.includes("public /version returns the exact deployed release SHA")
    ),
  );
});
