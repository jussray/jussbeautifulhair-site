import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { chromium } from "playwright";

const host = "127.0.0.1";
const port = Number(process.env.PLAYWRIGHT_PORT || 4173);
const baseURL = `http://${host}:${port}`;
const expectedHead = process.env.EXPECTED_HEAD_SHA || "local-unpinned";
const outputDir = "artifacts/brand-moat";
const vitePath = fileURLToPath(
  new URL("../node_modules/vite/bin/vite.js", import.meta.url),
);
const jussPayCatalogFixture = {
  mode: "live",
  products: [{
    id: "bundle-bodywave",
    shopifyProductId: "jbh:catalog",
    name: "Lawless Body Wave Bundles",
    category: "Bundles",
    tagline: "Verified JussPay product",
    description: "Approved first-party hair product for the storefront browser proof.",
    variants: [{id:"jbh:bundle-bodywave:0",option:'14"',price:75,availableForSale:true}],
    image: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='600'%3E%3Crect width='100%25' height='100%25' fill='%23f3ede8'/%3E%3C/svg%3E",
    availableForSale: true,
  }],
};
let serverOutput = "";
let catalogMode = "success";

const server = spawn(
  process.execPath,
  [vitePath, "--host", host, "--port", String(port)],
  {
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

for (const stream of [server.stdout, server.stderr]) {
  stream.on("data", (chunk) => {
    const text = chunk.toString();
    serverOutput += text;
    process.stdout.write(text);
  });
}

async function waitForServer(timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (server.exitCode !== null) {
      throw new Error(`Vite exited before verification.\n${serverOutput}`);
    }
    try {
      const response = await fetch(baseURL);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${baseURL}.\n${serverOutput}`);
}

async function stopServer(timeoutMs = 5_000) {
  if (server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  await Promise.race([
    exited,
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
  if (server.exitCode === null) {
    server.kill("SIGKILL");
    await exited;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function assertNoHorizontalOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  assert(
    dimensions.scrollWidth <= dimensions.clientWidth + 1,
    `${label} overflows horizontally: ${JSON.stringify(dimensions)}`,
  );
}

let browser;
const consoleErrors = [];
try {
  await mkdir(outputDir, { recursive: true });
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let legacyCatalogRequests = 0;
  await page.route("**/api/shopify/catalog", async (route) => {
    legacyCatalogRequests += 1;
    await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"shopify_checkout_disabled"})});
  });
  await page.route("**/api/commerce/catalog", async (route) => {
    await route.fulfill({
      status:200,
      contentType:"application/json",
      body:JSON.stringify(catalogMode === "failure"
        ? {mode:"jusspay_unavailable",products:[]}
        : jussPayCatalogFixture),
    });
  });
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  const moat = page.getByTestId("brand-moat");
  await moat.waitFor({ state: "visible" });
  assert((await moat.innerText()).includes("Story. Quality. Care. Proof."), "Brand moat heading is missing.");
  for (const pillar of ["story", "quality", "care", "proof"]) {
    assert(await page.getByTestId(`brand-moat-${pillar}`).isVisible(), `Brand moat pillar ${pillar} is missing.`);
  }
  await page.getByText("Verified for Checkout", { exact: true }).waitFor({ state: "visible", timeout: 15_000 });
  await page
    .getByText("Lawless Body Wave Bundles", { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: 15_000 });
  const desktopText = await page.locator("body").innerText();
  for (const riskyClaim of ["Quality Guaranteed", "never tangles", "lasts 2+ years", "factory pricing"]) {
    assert(!desktopText.includes(riskyClaim), `Unsupported certainty is still public: ${riskyClaim}`);
  }
  assert(desktopText.includes("Lawless Body Wave Bundles"), "JussPay-backed signature product did not render.");
  assert(!desktopText.includes("Crown Logo Cap"), "Untold Stories product leaked into the hair storefront.");
  await assertNoHorizontalOverflow(page, "desktop homepage");
  await page.screenshot({ path: `${outputDir}/home-desktop.png`, fullPage: true });

  await page.goto(`${baseURL}/#/about`, { waitUntil: "domcontentloaded" });
  const aboutText = await page.locator("body").innerText();
  assert(aboutText.includes("Beauty can carry memory."), "Evidence-aware brand story is missing from About.");
  assert(aboutText.includes("Story, Quality, Care, and Proof"), "Shared brand pillars are missing from About.");
  await page.screenshot({ path: `${outputDir}/about-desktop.png`, fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await page.getByTestId("button-shop-hero-mobile").waitFor({ state: "visible" });
  assert(await page.getByTestId("brand-moat").isVisible(), "Brand moat is not visible on mobile.");
  await assertNoHorizontalOverflow(page, "mobile homepage");
  await page.screenshot({ path: `${outputDir}/home-mobile.png`, fullPage: true });

  // An approved fixture catalog can be partial: a selected unlisted category
  // remains available for honest browsing without gaining checkout authority.
  await page.goto(`${baseURL}/shop?category=wigs`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("text-result-count").waitFor({ state: "visible" });
  assert((await page.getByTestId("text-result-count").innerText()).includes("0 product"), "Unlisted wigs must not be approved for ordering.");
  assert(await page.getByTestId("filter-wigs").getAttribute("aria-pressed") === "true", "Deep link did not select Wigs.");
  const unlistedWigs = page.getByTestId("shop-catalog-unlisted").locator('[data-testid^="card-display-"]');
  assert(await unlistedWigs.count() === 4, "The four unlisted wigs are not offered for browsing.");
  assert(await unlistedWigs.locator("a, button").count() === 0, "Unlisted category exposes a checkout path.");

  catalogMode = "failure";
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  const unavailable = page.getByTestId("home-catalog-unavailable");
  await unavailable.waitFor({ state: "visible", timeout: 15_000 });
  const unavailableText = await unavailable.innerText();
  assert(
    unavailableText.includes("Live inventory could not be verified"),
    `Homepage did not label failed catalog truth explicitly: ${unavailableText}`,
  );
  // Amended 2026-11-18: the founder ordered the static collection shown for
  // browsing when live inventory fails (catalog display fallback), replacing
  // the former no-stale-prices copy contract. The surviving guarantees are:
  // ordering is explicitly paused, no availability is promised, the fallback
  // cards carry no link/button/cart path, and no live Shopify catalog data
  // from the earlier successful read leaks into the failed state.
  assert(
    unavailableText.includes("online ordering is paused") &&
      unavailableText.includes("browsing only") &&
      unavailableText.includes("no availability is promised"),
    `Homepage failed state does not preserve the browsing-only contract: ${unavailableText}`,
  );
  assert(
    await page.getByTestId("button-retry-home-catalog").isVisible(),
    "Homepage failed catalog state is missing a retry action.",
  );
  const fallbackGrid = page.getByTestId("home-catalog-fallback");
  await fallbackGrid.waitFor({ state: "visible", timeout: 15_000 });
  assert(
    (await fallbackGrid.locator('[data-testid^="card-display-"]').count()) === 4,
    "Homepage failed state does not render the four featured display-only products.",
  );
  assert(
    (await fallbackGrid.locator("a, button").count()) === 0,
    "Display-only fallback cards expose a link or button (cart path).",
  );
  assert(
    /browsing only/i.test(await fallbackGrid.innerText()),
    "Display-only fallback cards are not labeled browsing-only.",
  );
  const failedHomeText = await page.locator("body").innerText();
  assert(
    !failedHomeText.includes("Lawless Body Wave Bundles"),
    "Homepage showed prior catalog product data after the authoritative catalog read failed.",
  );
  await assertNoHorizontalOverflow(page, "mobile homepage unavailable state");
  await page.screenshot({
    path: `${outputDir}/home-mobile-catalog-unavailable.png`,
    fullPage: true,
  });

  const footer = page.locator("footer");
  const expectedCategories = [
    ["Bundles", "bundles", 6],
    ["Wigs", "wigs", 4],
    ["Closures & Frontals", "closures-frontals", 3],
    ["Beauty Essentials", "beauty-essentials", 3],
  ];
  async function assertFallbackSelection(slug, expectedCount) {
    await page.waitForURL((url) => url.pathname === "/shop" && url.searchParams.get("category") === slug);
    const filter = page.getByTestId(`filter-${slug}`);
    await filter.and(page.locator('[aria-pressed="true"]')).waitFor({state:"visible"});
    await page.getByTestId("shop-catalog-fallback").waitFor({ state: "visible" });
    assert(await filter.getAttribute("aria-pressed") === "true", `Wrong selected filter: ${slug}`);
    await page.getByRole("heading", {name: expectedCategories.find(([, value]) => value === slug)[0], exact:true, level:1}).waitFor({state:"visible"});
    const cards = page.getByTestId("shop-catalog-fallback").locator('[data-testid^="card-display-"]');
    assert(await cards.count() === expectedCount, `Wrong display count for ${slug}`);
    assert(await cards.locator("a, button").count() === 0, `Browsing-only category ${slug} exposes a purchase control`);
  }
  for (const [label, slug, count] of expectedCategories) {
    await footer.getByRole("link", {name: label, exact: true}).click();
    await assertFallbackSelection(slug, count);
  }
  // Native navigation history is part of the same URL-backed state.
  await page.goBack();
  await assertFallbackSelection("closures-frontals", 3);
  await page.goForward();
  await assertFallbackSelection("beauty-essentials", 3);
  await page.getByTestId("filter-wigs").click();
  await assertFallbackSelection("wigs", 4);
  await page.reload({waitUntil: "domcontentloaded"});
  await assertFallbackSelection("wigs", 4);
  await footer.getByRole("link", { name: "All Products", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/shop" && !url.searchParams.has("category"));
  await page.getByTestId("filter-all").and(page.locator('[aria-pressed="true"]')).waitFor({state:"visible"});
  assert(await page.getByTestId("filter-all").getAttribute("aria-pressed") === "true", "All Products did not reset the category.");
  await page.goto(`${baseURL}/shop?category=invalid`, {waitUntil: "domcontentloaded"});
  await page.getByTestId("shop-catalog-fallback").waitFor({state:"visible"});
  assert(await page.getByTestId("filter-all").getAttribute("aria-pressed") === "true", "Unknown category did not safely fall back to All.");
  assert(await page.getByTestId("shop-catalog-fallback").locator('[data-testid^="card-display-"]').count() === 16, "All must show the 16 browsing-only products.");

  assert(legacyCatalogRequests===0,"Brand proof unexpectedly contacted Shopify while JussPay was configured.");
  assert(consoleErrors.length === 0, `Browser console errors: ${consoleErrors.join(" | ")}`);
  await writeFile(
    `${outputDir}/manifest.json`,
    `${JSON.stringify({
      expectedHead,
      verifiedAt: new Date().toISOString(),
      routes: ["/", "/#/about", "/shop?category=wigs", "/shop"],
      viewports: ["1440x1000", "390x844"],
      assertions: [
        "four brand pillars visible",
        "unsupported certainty absent",
        "JussPay-approved JBH product renders while Untold Stories catalog remains separate",
        "unavailable JussPay catalog renders an explicit unavailable state plus the browsing-only static collection with no cart path and no availability promise",
        "failed JussPay catalog state keeps a real retry action",
        "desktop and mobile have no horizontal overflow",
        "mobile CTA remains visible",
        "footer category navigation, filter URL state, direct links, browser history, reload and unknown category fallback work without checkout controls",
        "browser console remains clean",
      ],
    }, null, 2)}\n`,
  );

  console.log(`Brand moat Playwright proof passed for ${expectedHead}.`);
} finally {
  await browser?.close();
  await stopServer();
}
