import { chromium } from "playwright";
import { connectJbhProofBrowser } from "./jbh-live-browser.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { proofHttpObservation } from "./jbh-http-proof-diagnostics.mjs";

const baseURL = process.env.LIVE_STOREFRONT_URL || "https://jussbeautifulhair.com";
const expectedHead = process.env.EXPECTED_HEAD_SHA || process.env.RELEASE_SHA || "unverified";
const expectedOrigin = "https://jussbeautifulhair.com";
const outputDir = "artifacts/frontdoor-live";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function parseJsonResponse(response, label) {
  const headers = await response.allHeaders();
  const contentType = headers["content-type"] || "";
  const body = await response.text();
  assert(
    contentType.toLowerCase().includes("application/json"),
    `${label} expected application/json, received ${contentType || "no content-type"}; body=${JSON.stringify(body.slice(0, 80))}`,
  );
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${label} returned invalid JSON: ${JSON.stringify(body.slice(0, 80))}`);
  }
}

function assertStorefrontResponse(response, label) {
  assert(response, `${label}: navigation returned no main response.`);
  const observation = proofHttpObservation(response, label);
  httpObservations.push(observation);
  assert(response.ok(), `${label}: storefront returned HTTP ${response.status()}; ${JSON.stringify(observation)}`);
  const headers = response.headers();
  assert(
    headers["x-frame-options"]?.toUpperCase() === "DENY",
    `${label}: Cloudflare Worker security header X-Frame-Options: DENY is missing.`,
  );
  assert(
    headers["content-signal"]?.includes("search=yes"),
    `${label}: Cloudflare Worker Content-Signal header is missing.`,
  );
}

function assertNotShopifyPassword(bodyText, label) {
  const normalized = bodyText.toLowerCase();
  for (const marker of [
    "enter store using password",
    "this store is password protected",
    "opening soon",
  ]) {
    assert(!normalized.includes(marker), `${label}: Shopify password-wall marker rendered: ${marker}`);
  }
}

const parsedBase = new URL(baseURL);
assert(parsedBase.origin === expectedOrigin, `LIVE_STOREFRONT_URL must be exactly ${expectedOrigin}.`);

await mkdir(outputDir, { recursive: true });

// Recurrence guard (2026-12-02): this proof used to die silently. A failure
// before the success manifest was written — e.g. Cloudflare CDP browser
// acquisition rejecting the Browser Run token in ~1s, before any assertion
// ran — left the artifact directory empty, so the red run named no failing
// assertion ("step UNKNOWN") and the upload step failed on missing files.
// Browser acquisition now happens inside the guarded flow, every failure
// writes failure-manifest.json (error name, message, and phase) into the
// artifact directory before the error is rethrown. The shared browser helper
// retries acquisition once with local Chromium when Cloudflare Browser Run
// acquisition fails; assertion failures never retry.
let browser;
let liveBrowserTransport;
let failurePhase = "browser-acquisition";
const consoleErrors = [];
const forbiddenRuntimeRequests = [];
const results = [];
const httpObservations = [];

function watchForbiddenRuntimeRequests(page, label) {
  page.on("request", (request) => {
    if (request.url().includes("/_vercel/speed-insights/")) {
      forbiddenRuntimeRequests.push(`${label}: ${request.url()}`);
    }
  });
}

try {
  ({ browser, transport: liveBrowserTransport } = await connectJbhProofBrowser(chromium));
  failurePhase = "live-proof";

  const buildProofPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const buildProofResponse = await buildProofPage.goto(
    `${baseURL}/.well-known/jbh-build-proof.json`,
    { waitUntil: "domcontentloaded", timeout: 60_000 },
  );
  assert(buildProofResponse, "public build proof navigation returned no response.");
  assert(
    buildProofResponse.ok(),
    `public build proof returned HTTP ${buildProofResponse.status()}.`,
  );
  const buildProof = await parseJsonResponse(buildProofResponse, "public build proof");
  assert(
    buildProof.contract === "jbh-public-build-proof-v1",
    `public build proof contract drifted: ${buildProof.contract || "missing"}.`,
  );
  assert(buildProof.publicSafe === true, "public build proof is not marked publicSafe=true.");
  assert(
    buildProof.sourceCommitSha === expectedHead,
    `public build proof SHA mismatch: expected ${expectedHead}, received ${buildProof.sourceCommitSha || "missing"}.`,
  );
  assert(
    buildProof.provider === "cloudflare-workers-builds"
      || buildProof.provider === "cloudflare-manual-activation",
    `public build proof provider is not production-bound: ${buildProof.provider || "missing"}.`,
  );
  await buildProofPage.close();

  const knowledgePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const knowledgeResponse = await knowledgePage.goto(
    `${baseURL}/.well-known/jbh-meta-agent.json`,
    { waitUntil: "domcontentloaded", timeout: 60_000 },
  );
  assert(knowledgeResponse && knowledgeResponse.ok(),
    `Meta Business Agent knowledge contract returned HTTP ${knowledgeResponse?.status() ?? "no response"}.`);
  const knowledgeContentType = (await knowledgeResponse.allHeaders())["content-type"] || "";
  assert(
    knowledgeContentType.toLowerCase().includes("application/json"),
    `Meta Business Agent knowledge contract expected application/json, received ${knowledgeContentType || "no content-type"}.`,
  );
  const knowledgeBody = await knowledgeResponse.text();
  let knowledge;
  try {
    knowledge = JSON.parse(knowledgeBody);
  } catch {
    throw new Error(
      `Meta Business Agent knowledge contract returned non-JSON content: ${JSON.stringify(knowledgeBody.slice(0, 80))}`,
    );
  }
  assert(
    knowledge.schema === "jbh-meta-business-agent@v1",
    "Meta Business Agent knowledge schema drifted.",
  );
  assert(knowledge.brand === "Juss Beautiful Hair", "Meta Business Agent brand drifted.");
  assert(
    knowledge.catalog?.url === `${baseURL}/api/commerce/catalog`,
    "Meta Business Agent catalog authority must point to the JBH commerce authority route.",
  );
  assert(
    knowledge.checkout?.url === baseURL,
    "Meta Business Agent checkout must return customers to the branded JBH storefront.",
  );
  assert(
    knowledge.conversation?.shippingAddress === "Collect at checkout, not in chat.",
    "Meta Business Agent must keep shipping-address collection at checkout.",
  );
  assert(
    knowledge.conversation?.payment?.includes("Never collect card numbers"),
    "Meta Business Agent must keep payment credentials out of chat.",
  );
  assert(
    Array.isArray(knowledge.humanHandoff) && knowledge.humanHandoff.includes("custom pricing"),
    "Meta Business Agent must hand custom pricing to the owner.",
  );
  await knowledgePage.close();

  for (const viewport of [
    { label: "desktop", width: 1440, height: 1000 },
    { label: "mobile", width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
    watchForbiddenRuntimeRequests(page, viewport.label);
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(`${viewport.label}: ${message.text()}`);
    });
    page.on("pageerror", (error) => consoleErrors.push(`${viewport.label}: ${error.message}`));

    const response = await page.goto(`${baseURL}/#/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    assertStorefrontResponse(response, viewport.label);
    await page.locator("#root").waitFor({ state: "visible", timeout: 30_000 });
    const homeUrl = new URL(page.url());
    assert(homeUrl.pathname === "/", `${viewport.label}: legacy root hash did not migrate to the canonical root path.`);
    assert(homeUrl.hash === "", `${viewport.label}: legacy root hash was not cleared.`);

    const title = await page.title();
    const bodyText = await page.locator("body").innerText();
    assert(title.includes("Juss Beautiful Hair"), `${viewport.label}: branded document title is missing.`);
    assert(bodyText.includes("Juss Beautiful Hair"), `${viewport.label}: branded storefront text is missing.`);
    assertNotShopifyPassword(bodyText, viewport.label);

    await page.screenshot({
      path: `${outputDir}/home-${viewport.label}.png`,
      fullPage: true,
    });

    results.push({
      viewport: `${viewport.width}x${viewport.height}`,
      status: response.status(),
      title,
      canonicalPath: homeUrl.pathname,
      workerHeadersVerified: true,
      shopifyPasswordWallAbsent: true,
    });
    await page.close();
  }

  const policyPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  watchForbiddenRuntimeRequests(policyPage, "policy");
  let policyDocumentVerified = false;
  for (const route of ["shipping", "returns", "privacy", "terms"]) {
    const response = await policyPage.goto(`${baseURL}/#/${route}`, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    if (response) {
      assertStorefrontResponse(response, route);
      policyDocumentVerified = true;
    } else {
      assert(
        policyDocumentVerified,
        `${route}: same-document legacy navigation occurred before a branded storefront response was verified.`,
      );
    }
    const policyUrl = new URL(policyPage.url());
    assert(
      policyUrl.pathname === `/${route}`,
      `${route}: legacy hash route did not migrate to the canonical browser path.`,
    );
    assert(policyUrl.hash === "", `${route}: legacy policy hash was not cleared.`);
    await policyPage.locator("#root").waitFor({ state: "visible", timeout: 30_000 });
    const bodyText = await policyPage.locator("body").innerText();
    assertNotShopifyPassword(bodyText, route);
    assert(bodyText.toLowerCase().includes(route), `${route}: expected policy content did not render.`);
  }
  await policyPage.close();

  assert(
    forbiddenRuntimeRequests.length === 0,
    `Stale Vercel analytics runtime requested: ${forbiddenRuntimeRequests.join(" | ")}`,
  );
  assert(consoleErrors.length === 0, `Live browser console errors: ${consoleErrors.join(" | ")}`);

  await writeFile(
    `${outputDir}/manifest.json`,
    `${JSON.stringify(
      {
        expectedHead,
        verifiedAt: new Date().toISOString(),
        origin: expectedOrigin,
        buildProofContract: buildProof.contract,
        buildProofProvider: buildProof.provider,
        buildProofSourceCommitSha: buildProof.sourceCommitSha,
        buildProofPublicSafe: buildProof.publicSafe,
        identityEvidenceRole: "identity-observation",
        identityAuthority: "none",
        identityTransport: "chromium-navigation",
        liveBrowserTransport,
        assertions: [
          "root responds successfully on desktop and mobile",
          "legacy hash entry URLs migrate to canonical browser paths before customer interaction",
          "Cloudflare Worker security headers prove the Worker served the root response",
          "public-safe build proof is observed through Chromium navigation and binds the branded deployment to the exact approved main SHA without requiring the protected /version diagnostic route",
          "Meta Business Agent knowledge contract is live and bound to the branded JBH commerce authority and checkout",
          "Meta Business Agent knowledge endpoint returns application/json rather than the SPA fallback",
          "Meta Business Agent keeps shipping-address and payment credential collection out of chat",
          "Shopify password-wall markers are absent",
          "Juss Beautiful Hair title and storefront text render",
          "shipping, returns, privacy, and terms canonical browser routes render through the branded origin",
          "stale Vercel Speed Insights runtime requests are absent",
          "desktop and mobile browser consoles remain clean",
        ],
        results,
      },
      null,
      2,
    )}\n`,
  );

  console.log(`Live JBH front-door Playwright proof passed for ${expectedHead}.`);
} catch (error) {
  await writeFile(
    `${outputDir}/failure-manifest.json`,
    `${JSON.stringify(
      {
        expectedHead,
        failedAt: new Date().toISOString(),
        origin: expectedOrigin,
        status: "failed",
        phase: failurePhase,
        httpObservations,
        liveBrowserTransport: liveBrowserTransport ?? null,
        error: {
          name: error?.name || "Error",
          message: error?.message || String(error),
        },
      },
      null,
      2,
    )}\n`,
  ).catch(() => {});
  throw error;
} finally {
  if (browser) await browser.close();
}