import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { chromium } from "playwright";

const host = "127.0.0.1";
const port = Number(process.env.PLAYWRIGHT_PHYSICAL_PORT || 4175);
const baseURL = `http://${host}:${port}`;
const expectedHead = process.env.EXPECTED_HEAD_SHA || "local-unpinned";
const outputDir = "artifacts/shopify-physical";
const selectedVariantId = "jbh:body-wave-human-hair-bundles:1";
const commerceCatalogQueryKey = ["jbh", "first-party-commerce-catalog"];
const vitePath = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
let serverOutput = "";

const mockProducts = [
  {
    id: "body-wave-human-hair-bundles",
    shopifyProductId: "jbh:catalog",
    name: "Body Wave Human Hair Bundles",
    category: "Bundles",
    tagline: "",
    description: "Synthetic Body Wave fixture for the approved first-party checkout.",
    variants: [
      {
        id: "jbh:body-wave-human-hair-bundles:0",
        option: '14"',
        price: 52.99,
        availableForSale: true,
      },
      {
        id: selectedVariantId,
        option: '16"',
        price: 58.99,
        availableForSale: true,
      },
    ],
    image: "/jbh_homepage_hero.jpg",
    availableForSale: true,
  },
  {
    id: "deep-wave-4x4-transparent-lace-closure",
    shopifyProductId: "jbh:catalog",
    name: "Deep Wave 4x4 Transparent Lace Closure",
    category: "Closures & Frontals",
    tagline: "",
    description: "Deep wave transparent lace closure.",
    variants: [
      {
        id: "jbh:deep-wave-4x4-transparent-lace-closure:0",
        option: '12"',
        price: 39.99,
        availableForSale: true,
      },
    ],
    image: "/jbh_homepage_hero.jpg",
    availableForSale: true,
  },
];

const server = spawn(process.execPath, [vitePath, "--host", host, "--port", String(port)], {
  env: process.env,
  stdio: ["ignore", "pipe", "pipe"],
});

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
    if (server.exitCode !== null) throw new Error(`Vite exited before verification.\n${serverOutput}`);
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
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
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

function captureConsoleErrors(page, consoleErrors, shouldIgnore = () => false) {
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error" && !shouldIgnore(text)) consoleErrors.push(text);
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
}

// This local commerce proof has no font-CDN dependency. The viewport
// assertions use the storefront's own fallback font stack.
async function createFixturePage(browser, options) {
  const page = await browser.newPage(options);
  await page.route("https://fonts.googleapis.com/css2?*", route =>
    route.fulfill({ contentType: "text/css", body: "/* local font fallback */" }));
  return page;
}

async function configureFunnelMock(page, evidence) {
  await page.route("**/api/funnel", async (route) => {
    if (evidence) {
      evidence.funnelRequests += 1;
      try {
        const payload = route.request().postDataJSON();
        if (payload && typeof payload.event === "string") {
          evidence.funnelEvents.push(payload.event);
        }
      } catch {
        // Endpoint contract tests validate payload shape; browser proof records valid event names only.
      }
    }

    await route.fulfill({ status: 204, body: "" });
  });
}

async function proveJussPayNoShopifyFallback(browser, viewport, label, consoleErrors, providerMode = "jusspay_unavailable") {
  const page = await createFixturePage(browser, { viewport });
  captureConsoleErrors(page, consoleErrors);
  // Checkout emits first-party funnel events. Vite has no Worker API, so
  // preserve a successful telemetry boundary while keeping console errors visible.
  await configureFunnelMock(page, null);
  let legacyRequests = 0;
  await page.route("**/api/commerce/catalog", async (route) => {
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({mode:providerMode,products:[]})});
  });
  await page.route("**/api/shopify/**", async (route) => {
    legacyRequests += 1;
    await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"shopify_checkout_disabled"})});
  });
  await page.goto(`${baseURL}/#/shop`,{waitUntil:"domcontentloaded"});
  await page.getByTestId("shop-catalog-fallback").waitFor({state:"visible"});
  const catalogText = await page.locator("body").innerText();
  assert(catalogText.includes("Online orders are temporarily paused"), `${label} did not show the branded browsing-only state.`);
  assert(!catalogText.includes("JussPay"), "Browsing-only UI exposed internal processor details.");
  const inquiryHref = await page.getByTestId("link-shop-product-inquiry").getAttribute("href");
  assert(inquiryHref?.startsWith("mailto:hello@jussbeautifulhair.com"), "Browsing-only UI lacks a direct email inquiry path.");
  assert(legacyRequests===0, `${label} attempted Shopify after JussPay was unavailable.`);
  await assertNoHorizontalOverflow(page, `${label} JussPay browsing-only`);
  await page.screenshot({path:`${outputDir}/jusspay-browsing-only-${label}.png`,fullPage:true});
  if (providerMode === "shopify") {
    await page.close();
    return {legacyRequests, customerCatalogFailClosed:true};
  }

  await page.evaluate(() => {
    sessionStorage.setItem("jbh_cart_v2",JSON.stringify([{
      id:"body-wave-human-hair-bundles",variantId:"gid://shopify/ProductVariant/50273899900001",
      name:"Saved legacy item",variant:'14"',price:75,qty:1,image:""
    }]));
  });
  await page.reload({waitUntil:"domcontentloaded"});
  await page.goto(`${baseURL}/#/checkout`,{waitUntil:"domcontentloaded"});
  await page.getByText(/This cart contains legacy Shopify items/).waitFor({state:"visible"});
  assert(await page.getByTestId("button-place-order").isDisabled(),`${label} allowed stale Shopify checkout.`);
  assert(legacyRequests===0,`${label} invoked a legacy Shopify API on checkout.`);
  await assertNoHorizontalOverflow(page,`${label} legacy cart disabled`);
  await page.screenshot({path:`${outputDir}/jusspay-legacy-cart-blocked-${label}.png`,fullPage:true});
  // A first-party cart must show a settled unavailable state, not an endless check.
  await page.evaluate(() => {
    sessionStorage.setItem("jbh_cart_v2",JSON.stringify([{
      id:"body-wave-human-hair-bundles",variantId:"jbh:body-wave-human-hair-bundles:0",
      name:"Saved first-party item",variant:'14"',price:75,qty:1,image:""
    }]));
  });
  await page.reload({waitUntil:"domcontentloaded"});
  const retry=page.getByTestId("button-retry-checkout");
  await retry.waitFor({state:"visible"});
  const pay=page.getByTestId("button-place-order");
  assert(await pay.isDisabled(),label+" enabled an unavailable checkout");
  assert((await pay.innerText()).includes("Checkout unavailable"),label+" still displays a pending check");
  await retry.click();
  await retry.waitFor({state:"visible"});
  assert(await pay.isDisabled(),label+" retry enabled an unavailable checkout");
  assert(legacyRequests===0,label+" retry used the legacy API");
  await assertNoHorizontalOverflow(page,label+" first-party unavailable checkout");
  await page.close();
  return {legacyRequests,staleCartCheckoutDisabled:true,firstPartyRetryFailClosed:true};
}
async function proveJussPayCheckoutHandoff(browser, viewport, label, consoleErrors) {
  const page = await createFixturePage(browser, { viewport });
  captureConsoleErrors(page, consoleErrors);
  const funnel = { funnelRequests: 0, funnelEvents: [] };
  await configureFunnelMock(page, funnel);
  const product = mockProducts[0];
  const sessionURL = "https://checkout.stripe.com/c/pay/cs_test_JBHLocalFixture";
  let submitCount = 0, submitted = null, handoffs = 0, legacyRequests = 0;
  let releaseReadiness;
  const readinessPermission = new Promise(resolve => { releaseReadiness = resolve; });
  await page.route("**/api/commerce/catalog", route => route.fulfill({ json: { mode: "test", products: mockProducts } }));
  await page.route("**/api/shopify/**", async route => {
    legacyRequests += 1;
    await route.fulfill({ status: 503, json: { error: "shopify_checkout_disabled" } });
  });
  await page.route("**/api/jusspay/sandbox/checkout", async route => {
    if (route.request().method() === "GET") {
      await readinessPermission;
      await route.fulfill({ json: { enabled: true, mode: "sandbox" } });
      return;
    }
    assert(route.request().method() === "POST", "Unexpected checkout method");
    submitCount += 1;
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { mode: "sandbox", url: sessionURL } });
  });
  await page.route(sessionURL, async route => {
    handoffs += 1;
    await route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Mock Stripe test checkout</title>" });
  });
  try {
    await page.goto(`${baseURL}/#/shop`, { waitUntil: "domcontentloaded" });
    await assertNoHorizontalOverflow(page, label + " JussPay shop");
    await page.getByTestId("card-product-" + product.id).click();
    await page.getByTestId("text-product-name").waitFor({ state: "visible" });
    await page.getByTestId("variant-1").click();
    await page.getByTestId(label === "mobile" ? "button-add-to-cart-mobile" : "button-add-to-cart").click();
    await page.getByTestId("link-cart").click();
    await page.getByTestId("button-checkout").click();
    await assertNoHorizontalOverflow(page, label + " JussPay checkout");
    const pending = page.getByTestId("button-place-order").filter({ hasText: "Checking secure checkout" });
    await pending.waitFor({ state: "visible", timeout: 15_000 });
    assert(await pending.isDisabled(), label + " enabled payment before discovery");
    assert(submitCount === 0 && handoffs === 0, label + " submitted before readiness");
    releaseReadiness();
    const button = page.getByRole("button", { name: "Continue to Stripe test checkout" });
    await button.and(page.locator(":enabled")).waitFor();
    await Promise.all([page.waitForURL(sessionURL), button.evaluate(element => { element.click(); element.click(); })]);
    assert(submitCount === 1 && handoffs === 1, label + " did not produce exactly one checkout handoff");
    assert(Object.keys(submitted ?? {}).sort().join(",") === "lines,requestId,shipping", "Browser sent unintended checkout fields");
    assert(/^[0-9a-f-]{36}$/i.test(submitted.requestId), "Missing checkout request ID");
    assert(submitted.shipping === "standard" && JSON.stringify(submitted.lines) === JSON.stringify([
      { merchandiseId: selectedVariantId, quantity: 1 },
    ]), "Checkout sent the wrong variant, quantity, or browser price");
    assert(legacyRequests === 0, label + " used the old provider");
    for (const event of ["product_view", "add_to_cart", "checkout_start"]) {
      assert(funnel.funnelEvents.includes(event), label + " missed funnel event " + event);
    }
    return { submitCount, handoffs, legacyRequests, mode: "mocked-test", funnelEvents: funnel.funnelEvents };
  } finally {
    releaseReadiness();
    await page.close();
  }
}

async function configureRefetchTruthMock(page) {
  let failCatalog = false;
  let requests = 0;

  await page.route("**/api/commerce/catalog", async (route) => {
    requests += 1;
    if (failCatalog) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "forced-background-refetch-failure" }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ mode: "test", products: mockProducts }),
    });
  });

  return {
    fail() {
      failCatalog = true;
    },
    recover() {
      failCatalog = false;
    },
    requestCount() {
      return requests;
    },
  };
}

async function triggerCatalogRefetch(page) {
  await page.evaluate(async (queryKey) => {
    const { queryClient } = await import("/src/lib/queryClient.ts");
    await queryClient.refetchQueries({ queryKey, exact: true });
  }, commerceCatalogQueryKey);
}

async function proveProductRefetchFailClosed(browser, viewport, label, consoleErrors) {
  const page = await createFixturePage(browser, { viewport });
  let expectingCatalog503 = false;
  captureConsoleErrors(
    page,
    consoleErrors,
    (text) => expectingCatalog503 && /Failed to load resource:.*503 \(Service Unavailable\)/.test(text),
  );
  await configureFunnelMock(page);
  const catalogMock = await configureRefetchTruthMock(page);
  const mobile = label === "mobile";
  const addToCartTestId = mobile ? "button-add-to-cart-mobile" : "button-add-to-cart";

  await page.goto(`${baseURL}/#/product/body-wave-human-hair-bundles`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByTestId("text-product-name").waitFor({ state: "visible" });
  await page.getByTestId("text-product-price").waitFor({ state: "visible" });
  await page.getByTestId(addToCartTestId).waitFor({ state: "visible" });
  await assertNoHorizontalOverflow(page, `${label} Product success state`);

  expectingCatalog503 = true;
  catalogMock.fail();
  await triggerCatalogRefetch(page);
  await page.getByTestId("product-catalog-unavailable").waitFor({ state: "visible" });
  expectingCatalog503 = false;

  assert(
    (await page.getByTestId("text-product-price").count()) === 0,
    `${label} retained stale Product price after failed background refetch.`,
  );
  assert(
    (await page.getByTestId("button-add-to-cart").count()) === 0,
    `${label} retained stale desktop Add-to-Cart authority after failed background refetch.`,
  );
  assert(
    (await page.getByTestId("button-add-to-cart-mobile").count()) === 0,
    `${label} retained stale mobile Add-to-Cart authority after failed background refetch.`,
  );
  assert(
    (await page.getByTestId("button-product-catalog-retry").count()) === 1,
    `${label} did not expose the truthful catalog retry action.`,
  );
  await assertNoHorizontalOverflow(page, `${label} Product refetch failure state`);
  await page.screenshot({
    path: `${outputDir}/product-refetch-failed-${label}.png`,
    fullPage: true,
  });

  catalogMock.recover();
  await page.getByTestId("button-product-catalog-retry").click();
  await page.getByTestId("text-product-name").waitFor({ state: "visible" });
  await page.getByTestId("text-product-price").waitFor({ state: "visible" });
  await page.getByTestId(addToCartTestId).waitFor({ state: "visible" });
  assert(
    (await page.getByTestId("product-catalog-unavailable").count()) === 0,
    `${label} did not recover from the forced refetch failure.`,
  );
  await page.screenshot({
    path: `${outputDir}/product-refetch-recovered-${label}.png`,
    fullPage: true,
  });

  const requestCount = catalogMock.requestCount();
  assert(
    requestCount >= 3,
    `${label} expected initial success, failed background refetch, and successful retry; saw ${requestCount} catalog requests.`,
  );
  await page.close();
  return requestCount;
}

let browser;
const consoleErrors = [];
const evidence = { refetchTruth: {} };

try {
  await mkdir(outputDir, { recursive: true });
  await waitForServer();
  browser = await chromium.launch({ headless: true });

  evidence.jussPayPrimary = {
    desktop: await proveJussPayNoShopifyFallback(browser,{width:1440,height:1100},"desktop",consoleErrors),
    mobile: await proveJussPayNoShopifyFallback(browser,{width:390,height:844},"mobile",consoleErrors),
  };

  evidence.legacyProviderBlocked = {
    desktop: await proveJussPayNoShopifyFallback(browser, { width: 1440, height: 1100 }, "legacy-desktop", consoleErrors, "shopify"),
    mobile: await proveJussPayNoShopifyFallback(browser, { width: 390, height: 844 }, "legacy-mobile", consoleErrors, "shopify"),
  };

  evidence.jussPayCheckout = {
    desktop: await proveJussPayCheckoutHandoff(browser,{width:1440,height:1100},"desktop",consoleErrors),
    mobile: await proveJussPayCheckoutHandoff(browser,{width:390,height:844},"mobile",consoleErrors),
  };

  evidence.refetchTruth.desktopCatalogRequests = await proveProductRefetchFailClosed(
    browser,
    { width: 1440, height: 1100 },
    "desktop",
    consoleErrors,
  );
  evidence.refetchTruth.mobileCatalogRequests = await proveProductRefetchFailClosed(
    browser,
    { width: 390, height: 844 },
    "mobile",
    consoleErrors,
  );

  assert(consoleErrors.length === 0, `Browser console errors: ${consoleErrors.join(" | ")}`);

  await writeFile(
    `${outputDir}/manifest.json`,
    `${JSON.stringify(
      {
        expectedHead,
        verifiedAt: new Date().toISOString(),
        proofMode: "mocked-provider-browser",
        liveCheckoutVerified: false,
        route: "/#/shop -> /#/product/:handle -> /#/cart -> /#/checkout",
        viewports: ["1440x1100", "390x844"],
        evidence,
        assertions: [
          "desktop and mobile use verified first-party variants across Shop, Product, Cart and Checkout",
          "payment stays disabled while first-party readiness is pending",
          "two clicks produce a single test-mode Stripe handoff with a stable request ID and no browser price",
          "legacy discovery mode fails closed without requesting Shopify",
          "first-party funnel records product view, add to cart, and checkout start",
          "a real QueryClient background refetch failure replaces retained Product data with the truthful unavailable/retry surface",
          "failed background refetch exposes no stale price, desktop Add-to-Cart, or mobile Add-to-Cart authority",
          "desktop and mobile Product views both recover after a successful retry",
          "JussPay unavailable shows browsing-only and never contacts legacy Shopify on desktop or mobile",
          "legacy Shopify cart checkout is disabled when JussPay owns commerce",
          "desktop and mobile layouts have no horizontal overflow",
          "browser console remained clean outside the intentionally induced catalog 503 window",
        ],
      },
      null,
      2,
    )}\n`,
  );

  console.log(`JussPay physical storefront Playwright proof passed for ${expectedHead}.`);
} finally {
  await browser?.close();
  await stopServer();
}
