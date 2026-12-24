import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verifyPublicReadmeBoundary } from "../scripts/public-readme-boundary.mjs";

const contract = JSON.parse(readFileSync(new URL("../.control-room/commerce-seam.json", import.meta.url), "utf8"));
const repositoryReadme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const boundary = "The public storefront is intended for shopping information only; private business operations and customer order records must remain protected and separate.";
const safe = "# Juss Beautiful Hair\n\n" + boundary + "\n\nSee [LICENSE](LICENSE).\n";

test("current repository README must satisfy the exact migration or strict public-copy guard", () => {
  assert.ok(["exact-legacy-transition", "public-copy"].includes(verifyPublicReadmeBoundary(repositoryReadme, contract)));
});

test("customer-facing README can state the boundary without internal identifiers", () => {
  assert.equal(verifyPublicReadmeBoundary(safe, contract), "public-copy");
});

test("the legacy transition cannot grandfather changed bytes or appended details", () => {
  assert.throws(() => verifyPublicReadmeBoundary(repositoryReadme + "\n" + contract.privateRepository, contract));
});

test("fixed source authority does not allow README to omit the public/private boundary", () => {
  assert.throws(() => verifyPublicReadmeBoundary("# Juss Beautiful Hair\n", contract), /explicitly preserve/);
  assert.throws(() => verifyPublicReadmeBoundary(safe.replace(boundary, "<!-- " + boundary + " -->"), contract));
});

test("public copy rejects known internal identifier disclosure, including encoded variations", () => {
  const privateIdentifiers = [
    contract.privateRepository,
    contract.privateRepository.split("/").at(-1).toUpperCase(),
    contract.privateRepository.replaceAll("/", "%2F"),
    contract.privateRepository.replaceAll("-", "&#45;"),
    contract.privateOrderControl.serviceName,
    contract.privateOrderControl.paidWebhookPath,
    contract.privateOrderControl.paidWebhookPath.replaceAll("/", "%2F"),
    contract.shopify.shopDomain,
    contract.activeCommerce.receiptReadinessPath,
    contract.activeCommerce.paidReceiptPath,
  ];
  for (const detail of privateIdentifiers) {
    assert.throws(() => verifyPublicReadmeBoundary(safe + detail, contract), /internal commerce identifiers/);
  }
});

test("public copy rejects operational detail even when it preserves the boundary sentence", () => {
  for (const detail of [
    "https://github.com/example/example/actions/runs/123",
    ".github/workflows/deploy.yml",
    "/internal/receipt",
    "/webhooks/example",
    "/api/orders/123",
    "DATABASE_URL",
    "wrangler.toml",
    "owner/admin APIs",
    "<SCRIPT>hidden text</SCRIPT>",
    "</sCrIpT>",
    "<DeTaIlS>hidden text</DeTaIlS>",
    "~~~sh\nnpm run deploy\n~~~",
  ]) {
    assert.throws(() => verifyPublicReadmeBoundary(safe + detail, contract), /internal operational detail/);
  }
});

test("missing authoritative contract metadata fails closed", () => {
  assert.throws(() => verifyPublicReadmeBoundary(safe, {}), /metadata is missing/);
});
