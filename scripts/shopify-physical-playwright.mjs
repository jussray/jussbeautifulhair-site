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
const checkoutHost = "8qp1z2-az.myshopify.com";
const brandedCheckoutHost = "jussbeautifulhair.com";
const selectedVariantId = "gid://shopify/ProductVariant/50273899900002";
const shopifyCatalogQueryKey = ["shopify", "catalog", "8qp1z2-az.myshopify.com"];
const vitePath = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
let serverOutput = "";

const mockProducts = [
  {
    id: "body-wave-human-hair-bundles",
    shopifyProductId: "gid://shopify/Product/9719789060339",
    name: "Body Wave Human Hair Bundles",
    category: "Bundles",
    tagline: "",
    description: "Soft body wave human hair with live Shopify variant availability.",
    variants: [
      {
        id: "gid://shopify/ProductVariant/50273899900001",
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
    shopifyProductId: "gid://shopify/Product/9719787978995",
    name: "Deep Wave 4x4 Transparent Lace Closure",
    category: "Closures & Frontals",
    tagline: "",
    description: "Deep wave transparent lace closure.",
    variants: [
      {
        id: "gid://shopify/ProductVariant/50273899900003",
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

// Vite is only a static test server. The live Worker responds with this
// explicit default-off contract when first-party Stripe commerce is disabled.
async function configureCommerceDefaultOffMock(page) {
  await page.route("**/api/commerce/catalog", async (route) => {
    assert(route.request().method() === "GET", "Commerce discovery must stay read-only.");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ mode: "shopify", products: [] }),
    });
  });
}

async function proveJussPayNoShopifyFallback(browser, viewport, label, consoleErrors) {
  const page = await createFixturePage(browser, { viewport });
  captureConsoleErrors(page, consoleErrors);
  // Checkout emits first-party funnel events. Vite has no Worker API, so
  // preserve a successful telemetry boundary while keeping console errors visible.
  await configureFunnelMock(page, null);
  let legacyRequests = 0;
  await page.route("**/api/commerce/catalog", async (route) => {
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({mode:"jusspay_unavailable",products:[]})});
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
  const page=await createFixturePage(browser, {viewport});
  captureConsoleErrors(page,consoleErrors);
  await configureFunnelMock(page,null);
  const product=mockProducts[0];
  const variant={id:`jbh:${product.id}:0`,option:'14"',price:52.99};
  const sessionURL="https://checkout.stripe.com/c/pay/cs_test_JBHLocalFixture";
  let submitCount=0, submitted=null, handoffs=0;
  await page.route("**/api/commerce/catalog",route=>route.fulfill({
    json:{mode:"test",products:[{...product,variants:[variant]}]},
  }));
  await page.route("**/api/shopify/**",()=>{throw new Error("JussPay cart attempted Shopify");});
  await page.route("**/api/jusspay/sandbox/checkout",async route=>{
    if(route.request().method()==="GET"){
      await route.fulfill({json:{enabled:true,mode:"sandbox"}});
      return;
    }
    assert(route.request().method()==="POST","Unexpected checkout method");
    submitCount+=1;
    submitted=route.request().postDataJSON();
    await route.fulfill({json:{mode:"sandbox",url:sessionURL}});
  });
  await page.route(sessionURL,async route=>{
    handoffs+=1;
    await route.fulfill({contentType:"text/html",body:"<!doctype html><title>Mock Stripe test checkout</title>"});
  });
  await page.addInitScript(({product,variant})=>{
    sessionStorage.setItem("jbh_cart_v2",JSON.stringify([{
      id:product.id,name:product.name,variantId:variant.id,variant:variant.option,price:variant.price,qty:1,image:product.image
    }]));
  },{product,variant});
  await page.goto(`${baseURL}/#/checkout`,{waitUntil:"domcontentloaded"});
  const button=page.getByRole("button",{name:"Continue to Stripe test checkout"});
  await button.and(page.locator(":enabled")).waitFor();
  await Promise.all([
    page.waitForURL(sessionURL),
    button.evaluate(element=>{element.click();element.click();}),
  ]);
  assert(submitCount===1&&handoffs===1,`${label} did not produce exactly one checkout handoff`);
  assert(Object.keys(submitted??{}).sort().join(",")==="lines,requestId,shipping","Browser sent unintended checkout fields");
  assert(/^[0-9a-f-]{36}$/i.test(submitted.requestId),"Request ID was not attached");
  assert(submitted.shipping==="standard"&&JSON.stringify(submitted.lines)===JSON.stringify([
    {merchandiseId:variant.id,quantity:1}
  ]),"Checkout sent a stale item or browser price");
  await page.close();
  return {submitCount,handoffs,mode:"mocked-test"};
}

async function configureMocks(page, evidence) {
  await configureCommerceDefaultOffMock(page);
  await configureFunnelMock(page, evidence);

  const readinessStarted = Promise.withResolvers();
  const releaseReadiness = Promise.withResolvers();
  for (const mode of ["live", "sandbox"]) {
    await page.route(`**/api/jusspay/${mode}/checkout`, async (route) => {
      assert(route.request().method() === "GET", "Shopify fixture must not submit to JussPay.");
      if (mode === "live") {
        readinessStarted.resolve();
        await releaseReadiness.promise;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ mode: "disabled", enabled: false }),
      });
    });
  }

  await page.route("**/api/shopify/catalog", async (route) => {
    evidence.catalogRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ products: mockProducts, source: "shopify-storefront" }),
    });
  });

  await page.route("**/api/shopify/cart", async (route) => {
    evidence.cartRequests += 1;
    const body = route.request().postDataJSON();
    evidence.cartBody = body;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        checkoutUrl: `https://${brandedCheckoutHost}/cart/c/jbh-browser-proof?key=exact-head`,
        totalQuantity: 1,
        cost: {
          subtotalAmount: { amount: "58.99", currencyCode: "USD" },
          totalAmount: { amount: "58.99", currencyCode: "USD" },
        },
      }),
    });
  });

  await page.route(`https://${checkoutHost}/cart/**`, async (route) => {
    evidence.checkoutNavigations += 1;
    evidence.checkoutUrl = route.request().url();
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Mock Shopify Checkout</title><h1>Shopify Checkout</h1>",
    });
  });

  return { readinessStarted: readinessStarted.promise, releaseReadiness: releaseReadiness.resolve };
}

async function proveShopifyCheckoutReadiness(page, readiness, evidence, label) {
  const submit = page.getByTestId("button-place-order");
  const pending = submit.filter({ hasText: "Checking secure checkout" });
  const cartRequestsBefore = evidence.cartRequests;
  const checkoutNavigationsBefore = evidence.checkoutNavigations;
  try {
    await pending.waitFor({ state: "visible", timeout: 15_000 });
    let timeout;
    try {
      await Promise.race([
        readiness.readinessStarted,
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error(`${label} did not perform provider readiness discovery.`)), 15_000);
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
    assert(await pending.isDisabled(), `${label} enabled payment before provider discovery.`);
    assert(!(await page.locator("body").innerText()).toLowerCase().includes("secure shopify checkout"),
      `${label} advertised Shopify before provider discovery.`);
    assert(evidence.cartRequests === cartRequestsBefore && evidence.checkoutNavigations === checkoutNavigationsBefore,
      `${label} attempted checkout before provider discovery.`);
  } finally {
    readiness.releaseReadiness();
  }
  await page.getByText("Secure Shopify checkout", { exact: true }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: /^Continue to Shopify/ }).and(page.locator(":enabled")).waitFor({ state: "visible" });
}

async function configureRefetchTruthMock(page) {
  await configureCommerceDefaultOffMock(page);
  let failCatalog = false;
  let requests = 0;

  await page.route("**/api/shopify/catalog", async (route) => {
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
      body: JSON.stringify({ products: mockProducts, source: "shopify-storefront" }),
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
  }, shopifyCatalogQueryKey);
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
const evidence = {
  catalogRequests: 0,
  cartRequests: 0,
  checkoutNavigations: 0,
  funnelRequests: 0,
  funnelEvents: [],
  cartBody: null,
  checkoutUrl: null,
  refetchTruth: {
    desktopCatalogRequests: 0,
    mobileCatalogRequests: 0,
  },
};

try {
  await mkdir(outputDir, { recursive: true });
  await waitForServer();
  browser = await chromium.launch({ headless: true });

  const desktop = await createFixturePage(browser, { viewport: { width: 1440, height: 1100 } });
  captureConsoleErrors(desktop, consoleErrors);
  const desktopReadiness = await configureMocks(desktop, evidence);

  await desktop.goto(`${baseURL}/#/shop`, { waitUntil: "domcontentloaded" });
  await desktop.getByTestId("card-product-body-wave-human-hair-bundles").waitFor({ state: "visible" });
  assert((await desktop.locator("body").innerText()).includes("Explore Juss Beautiful Hair"), "Shop page provider-neutral copy is missing.");
  await assertNoHorizontalOverflow(desktop, "desktop shop");
  await desktop.screenshot({ path: `${outputDir}/shop-desktop.png`, fullPage: true });

  await desktop.getByTestId("card-product-body-wave-human-hair-bundles").click();
  await desktop.getByTestId("text-product-name").waitFor({ state: "visible" });
  await desktop.getByTestId("variant-1").click();
  await desktop.getByTestId("button-add-to-cart").click();
  assert((await desktop.getByTestId("text-cart-count").innerText()) === "1", "Cart count did not update.");

  await desktop.getByTestId("link-cart").click();
  await desktop.getByTestId("button-checkout").waitFor({ state: "visible" });
  await assertNoHorizontalOverflow(desktop, "desktop cart");
  await desktop.screenshot({ path: `${outputDir}/cart-desktop.png`, fullPage: true });

  await desktop.getByTestId("button-checkout").click();
  await proveShopifyCheckoutReadiness(desktop, desktopReadiness, evidence, "desktop");
  const checkoutText = (await desktop.locator("body").innerText()).toLowerCase();
  assert(checkoutText.includes("secure shopify checkout"), "Physical checkout does not identify Shopify.");
  assert(!checkoutText.includes("stripe"), "Physical checkout still exposes Stripe copy.");
  await desktop.screenshot({ path: `${outputDir}/checkout-desktop.png`, fullPage: true });

  await Promise.all([
    desktop.waitForURL(`https://${checkoutHost}/cart/**`),
    desktop.getByTestId("button-place-order").click(),
  ]);

  assert(evidence.cartRequests === 1, "Expected one Shopify cart request.");
  assert(evidence.checkoutNavigations === 1, "Expected one Shopify checkout navigation.");
  assert(
    JSON.stringify(evidence.cartBody) ===
      JSON.stringify({ lines: [{ merchandiseId: selectedVariantId, quantity: 1 }] }),
    `Unexpected Shopify cart payload: ${JSON.stringify(evidence.cartBody)}`,
  );
  assert(
    evidence.checkoutUrl === `https://${checkoutHost}/cart/c/jbh-browser-proof?key=exact-head`,
    `Branded Shopify checkout did not escape to the canonical host with its exact cart key: ${evidence.checkoutUrl}`,
  );
  for (const requiredEvent of [
    "product_view",
    "add_to_cart",
    "checkout_start",
    "shopify_handoff",
  ]) {
    assert(
      evidence.funnelEvents.includes(requiredEvent),
      `Physical browser did not emit Founder Funnel event ${requiredEvent}.`,
    );
  }

  const mobile = await createFixturePage(browser, { viewport: { width: 390, height: 844 } });
  captureConsoleErrors(mobile, consoleErrors);
  const mobileReadiness = await configureMocks(mobile, evidence);
  await mobile.goto(`${baseURL}/#/shop`, { waitUntil: "domcontentloaded" });
  await mobile.getByTestId("card-product-body-wave-human-hair-bundles").waitFor({ state: "visible" });
  await assertNoHorizontalOverflow(mobile, "mobile shop");
  await mobile.screenshot({ path: `${outputDir}/shop-mobile.png`, fullPage: true });

  await mobile.getByTestId("card-product-body-wave-human-hair-bundles").click();
  await mobile.getByTestId("button-add-to-cart-mobile").waitFor({ state: "visible" });
  await mobile.getByTestId("button-add-to-cart-mobile").click();
  await mobile.getByTestId("link-cart").click();
  await mobile.getByTestId("button-checkout").click();
  await proveShopifyCheckoutReadiness(mobile, mobileReadiness, evidence, "mobile");
  await assertNoHorizontalOverflow(mobile, "mobile checkout");
  await mobile.screenshot({ path: `${outputDir}/checkout-mobile.png`, fullPage: true });

  evidence.jussPayPrimary = {
    desktop: await proveJussPayNoShopifyFallback(browser,{width:1440,height:1100},"desktop",consoleErrors),
    mobile: await proveJussPayNoShopifyFallback(browser,{width:390,height:844},"mobile",consoleErrors),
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

  assert(evidence.catalogRequests >= 2, "Desktop and mobile did not both request the mocked Shopify catalog.");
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
          "Shop renders the mocked Shopify catalog inside the JBH visual shell",
          "product selection stores Shopify variant GID rather than static price identity",
          "desktop and mobile block payment and withhold Shopify branding while provider readiness is pending",
          "Shopify copy and the enabled checkout action appear only after the mock provider gate settles",
          "physical checkout sends only merchandiseId and quantity",
          "physical checkout no longer presents Stripe as the active payment handoff",
          "branded Shopify checkout URL escapes to the canonical Shopify host without changing the cart path or key",
          "Founder Funnel endpoint is modeled locally as a successful first-party 204 seam",
          "rendered physical checkout emits product_view, add_to_cart, checkout_start, and shopify_handoff funnel stages",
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

  console.log(`Shopify physical storefront Playwright proof passed for ${expectedHead}.`);
} finally {
  await browser?.close();
  await stopServer();
}
