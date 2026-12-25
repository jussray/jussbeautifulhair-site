import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Lock, Info } from "lucide-react";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { formatPrice } from "@/lib/catalog";
import { observeFunnel } from "@/lib/funnel";
import { assertApprovedShopifyCheckoutRedirect } from "@/lib/shopifyCatalog";
import { assertApprovedCheckoutRedirect } from "@/lib/checkoutRedirect.mjs";
import { recoverCheckoutAttempt, type CheckoutAttempt } from "@/lib/checkoutAttempt.mjs";
import { createCheckoutConnectivity } from "@/lib/checkoutConnectivity.mjs";

const OFFLINE_MESSAGE = "You are offline. Your cart stays in this tab. Reconnect to recheck availability; payment cannot begin offline.";
const ONLINE_CHANGED = "Connection changed. Recheck checkout availability before trying again.";

export default function Checkout() {
  const { items, subtotal } = useCart();
  const [, navigate] = useLocation();
  const [submitting, setSubmitting] = useState(false);
  const [connectivity] = useState(() => createCheckoutConnectivity(navigator.onLine !== false));
  const [connection, setConnection] = useState(() => connectivity.snapshot());
  const [error, setError] = useState<string | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<"pending" | "shopify" | "sandbox" | "live">("pending");
  const [approvedCartKey, setApprovedCartKey] = useState<string | null>(null);
  const [checkoutRetry, setCheckoutRetry] = useState(0);
  const [legacyShopifyBlocked, setLegacyShopifyBlocked] = useState(false);
  const [stripeCommerceMode, setStripeCommerceMode] = useState<"test" | "live" | null>(null);
  const stripeCart = items.length > 0 && items.every((item) =>
    /^jbh:[a-z0-9][a-z0-9-]{0,99}:[0-9]+$/.test(item.variantId));
  const mixedCart = items.some((item) => item.variantId.startsWith("jbh:")) && !stripeCart;
  const jussPayMode = (checkoutMode === "live" || checkoutMode === "sandbox") && !stripeCart;
  const checkoutAttempt = useRef<CheckoutAttempt | null>(null);
  const submittingRef = useRef(false);
  // Approval belongs to the exact cart and retry check, not merely a mode.
  const cartKey = JSON.stringify([connection.epoch, checkoutRetry, items.map((item) =>
    [item.id, item.variantId, item.variant, item.price, item.qty])]);
  const checkoutModeResolved = approvedCartKey === cartKey && connection.online;
  const currentConnection = () => connectivity.isCurrent(connection, navigator.onLine !== false);
  const totalQuantity = items.reduce((sum, item) => sum + item.qty, 0);

  useEffect(() => {
    const onConnectivityChange = (event: Event) => {
      const online = event.type === "online" && navigator.onLine !== false;
      const next = connectivity.transition(online);
      setConnection(next);
      setApprovedCartKey(null);
      setCheckoutMode("pending");
      setStripeCommerceMode(null);
      setLegacyShopifyBlocked(false);
      setError(online ? null : OFFLINE_MESSAGE);
    };
    window.addEventListener("offline", onConnectivityChange);
    window.addEventListener("online", onConnectivityChange);
    // Account for connectivity changing between the initial render and subscription.
    if (connectivity.snapshot().online !== (navigator.onLine !== false)) {
      onConnectivityChange(new Event(navigator.onLine !== false ? "online" : "offline"));
    }
    return () => {
      window.removeEventListener("offline", onConnectivityChange);
      window.removeEventListener("online", onConnectivityChange);
    };
  }, [connectivity]);

  useEffect(() => {
    let active = true;
    const canApprove = () => active && currentConnection();
    const discoverCheckoutMode = async () => {
      setApprovedCartKey(null);
      setCheckoutMode("pending");
      setError(null);
      setStripeCommerceMode(null);
      setLegacyShopifyBlocked(false);
      if (!currentConnection()) {
        if (!connection.online || navigator.onLine === false) setError(OFFLINE_MESSAGE);
        return;
      }
      if (stripeCart) {
        if (canApprove()) { setApprovedCartKey(null); setLegacyShopifyBlocked(false); }
        try {
          const response = await fetch("/api/commerce/catalog", { cache: "no-store" });
          const result = (await response.json().catch(() => ({}))) as {
            mode?: string;
            products?: Array<{ id: string; variants: Array<{ id: string; option: string; price: number }> }>;
          };
          if (!response.ok || (result.mode !== "test" && result.mode !== "live") ||
              !Array.isArray(result.products)) {
            throw new Error("Approved JussPay catalog is not enabled");
          }
          const approved = new Set(result.products.flatMap((product) =>
            product.variants.map((variant) => product.id + ":" + variant.id + ":" + variant.option + ":" + variant.price)));
          if (!items.every((item) => approved.has(item.id + ":" + item.variantId + ":" + item.variant + ":" + item.price))) {
            throw new Error("Cart item approval is no longer current");
          }
          const paymentMode = result.mode === "live" ? "live" : "sandbox";
          if (!canApprove()) return;
          const health = await fetch(`/api/jusspay/${paymentMode}/checkout`, { cache: "no-store" });
          const readiness = (await health.json().catch(() => ({}))) as { enabled?: boolean; mode?: string };
          if (!health.ok || readiness.enabled !== true || readiness.mode !== paymentMode) {
            throw new Error("JussPay order ledger is not ready for this payment mode");
          }
          if (canApprove()) {
            setStripeCommerceMode(result.mode);
            setCheckoutMode(paymentMode);
            setApprovedCartKey(cartKey);
          }
        } catch {
          if (canApprove()) {
            setStripeCommerceMode(null);
            setApprovedCartKey(null);
            setError("Online checkout is unavailable for these items right now. Retry the check or return to the collection.");
          }
        }
        return;
      }
      // Existing Shopify carts must not bypass a JussPay-only storefront.
      // Keep old cart data visible for recovery, but never take payment for it.
      try {
        const response = await fetch("/api/commerce/catalog", { cache: "no-store" });
        const state = (await response.json().catch(() => ({}))) as { mode?: string };
        if (!response.ok || state.mode !== "shopify") {
          if (canApprove()) {
            setApprovedCartKey(null);
            setLegacyShopifyBlocked(true);
            setError("This cart contains legacy Shopify items. Return to the collection for approved JussPay products.");
          }
          return;
        }
      } catch {
        if (canApprove()) {
          setApprovedCartKey(null);
          setLegacyShopifyBlocked(true);
          setError("Checkout is temporarily unavailable. Your cart has not been charged.");
        }
        return;
      }
      if (canApprove()) setLegacyShopifyBlocked(false);
      const ready = async (path: string, mode: "live" | "sandbox") => {
        try {
          if (!canApprove()) return false;
          const response = await fetch(path, { cache: "no-store" });
          if (!response.ok) return false;
          const state = await response.json();
          return state.enabled === true && state.mode === mode;
        } catch {
          return false;
        }
      };

      if (await ready("/api/jusspay/live/checkout", "live")) {
        if (canApprove()) { setCheckoutMode("live"); setApprovedCartKey(cartKey); }
        return;
      }
      if (await ready("/api/jusspay/sandbox/checkout", "sandbox")) {
        if (canApprove()) { setCheckoutMode("sandbox"); setApprovedCartKey(cartKey); }
        return;
      }
      if (canApprove()) { setCheckoutMode("shopify"); setApprovedCartKey(cartKey); }
    };

    void discoverCheckoutMode();
    return () => { active = false; };
  }, [stripeCart, cartKey, connection]);

  useEffect(() => {
    if (items.length === 0) return;
    observeFunnel({
      event: "checkout_start",
      route: window.location.pathname,
      quantity: totalQuantity,
      valueCents: Math.round(subtotal * 100),
    });
  }, [items.length, subtotal, totalQuantity]);

  if (items.length === 0) {
    return (
      <Layout>
        <div className="mx-auto max-w-2xl px-6 py-24 text-center">
          <h1 className="font-display text-3xl text-foreground">Your cart is empty</h1>
          <Button className="mt-6" onClick={() => navigate("/shop")}>
            Shop Now
          </Button>
        </div>
      </Layout>
    );
  }

  const placeOrder = async () => {
    if (!checkoutModeResolved || checkoutMode === "pending" || submitting) return;
    if (!currentConnection()) { setError(ONLINE_CHANGED); return; }
    if (mixedCart) {
      setError("This cart mixes Stripe and Shopify items. Remove the old items and try again.");
      return;
    }
    // Close the synchronous double-click window before React renders disabled.
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    let checkoutStarted = false;
    try {
      // Reuse a JussPay request ID if the response was lost and the shopper retries.
      // Shopify is a separate lane and never reads or receives this identifier.
      if (jussPayMode || stripeCart) {
        const cartFingerprint = JSON.stringify([checkoutMode, items.map((item) => [item.variantId, item.qty])]);
        let storage: Storage | undefined;
        try { storage = window.sessionStorage; } catch { /* Retain in-memory retry only. */ }
        checkoutAttempt.current = await recoverCheckoutAttempt(cartFingerprint, checkoutAttempt.current, { storage });
      }
      const checkoutPath =
        stripeCart ? (checkoutMode === "live" ? "/api/jusspay/live/checkout" : "/api/jusspay/sandbox/checkout") : checkoutMode === "live"
          ? "/api/jusspay/live/checkout"
          : checkoutMode === "sandbox"
            ? "/api/jusspay/sandbox/checkout"
            : "/api/shopify/cart";
      if (!currentConnection()) throw new Error(ONLINE_CHANGED);
      checkoutStarted = true;
      const response = await fetch(checkoutPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...((jussPayMode || stripeCart) ?
            { requestId: checkoutAttempt.current!.requestId, shipping: "standard" } : {}),
          lines: items.map((item) => ({
            merchandiseId: item.variantId,
            quantity: item.qty,
          })),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        url?: string;
        error?: string;
      };
      if (!response.ok || !((jussPayMode || stripeCart) ? data.url : data.checkoutUrl)) {
        throw new Error(data.error || "Checkout is temporarily unavailable. Please try again.");
      }

      if (!currentConnection()) throw new Error("Connection changed during checkout. No payment is confirmed; reconnect and review before retrying.");
      const approvedCheckoutUrl = (jussPayMode || stripeCart) ? assertApprovedCheckoutRedirect(data.url!) : assertApprovedShopifyCheckoutRedirect(data.checkoutUrl!);
      observeFunnel({
        event: (jussPayMode || stripeCart) ? "checkout_start" : "shopify_handoff",
        route: window.location.pathname,
        quantity: totalQuantity,
        valueCents: Math.round(subtotal * 100),
      });
      window.location.assign(approvedCheckoutUrl);
    } catch (checkoutError) {
      observeFunnel({
        event: "checkout_error",
        route: window.location.pathname,
        quantity: totalQuantity,
        valueCents: Math.round(subtotal * 100),
      });
      setError(
        !currentConnection() && checkoutStarted
          ? "Connection changed during checkout. No payment is confirmed; reconnect and review before retrying."
          : checkoutError instanceof Error
          ? checkoutError.message
          : "Checkout failed. Please try again.",
      );
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-5xl px-6 py-12">
        <h1 className="font-display text-3xl sm:text-4xl text-foreground mb-2">Checkout</h1>
        <p className="text-muted-foreground mb-8">
          {!connection.online ? OFFLINE_MESSAGE : !checkoutModeResolved ? (error ? "Your items are saved. Checkout is currently unavailable." : "Checking current item availability and checkout status.") : stripeCart ? (stripeCommerceMode === "test" ? "Stripe test checkout: no real payment will be collected." : "Review your approved items, then continue to secure JussPay checkout. Stripe processes the payment.") : checkoutMode === "sandbox"
            ? "JBH test checkout uses test mode. No real payment will be collected."
            : checkoutMode === "live"
              ? "Review your items, then continue to secure Juss Beautiful Hair checkout."
              : legacyShopifyBlocked
                ? "The old checkout provider is unavailable. Select approved JussPay products to place an order."
                : "Review your items, then continue to Shopify for final availability, shipping, taxes, discounts, and payment."}
        </p>

        <div className="grid lg:grid-cols-3 gap-10">
          <div className="lg:col-span-2 space-y-8">
            <section className="rounded-lg border border-card-border bg-card p-6">
              <h2 className="font-display text-xl text-foreground mb-4">
                {!checkoutModeResolved ? (error ? "Checkout unavailable" : "Checking checkout") : stripeCart ? (stripeCommerceMode === "test" ? "Stripe test checkout" : "Secure JussPay checkout") : checkoutMode === "sandbox" ? "JBH test checkout" : checkoutMode === "live" ? "Secure JBH checkout" : legacyShopifyBlocked ? "Checkout temporarily unavailable" : "Secure Shopify checkout"}
              </h2>
              <div className="flex items-start gap-3 rounded-md bg-secondary/30 px-4 py-4 text-sm text-primary">
                <Info className="h-5 w-5 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p>
                    {!checkoutModeResolved ? "Payment cannot begin until checkout availability is confirmed." : stripeCart ? (stripeCommerceMode === "test" ? "Test-only Stripe checkout. Product and shipping details are synthetic until real order evidence is verified." : "JussPay verifies product prices before handing off to the payment processor.") : checkoutMode === "sandbox"
                      ? "Test-only checkout. Orders are not automatically sent to vendors."
                      : checkoutMode === "live"
                        ? "JBH securely collects the information required to complete your order. Payment truth stays server-side."
                        : legacyShopifyBlocked
                          ? "Your saved items have not been charged. Only verified JussPay products can be checked out."
                          : "Shopify confirms current variant availability and securely collects the information required to complete your order."}
                  </p>
                  <p>
                    Juss Beautiful Hair does not place payment credentials or customer contact details in the public storefront bundle.
                  </p>
                </div>
              </div>
              {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
              {mixedCart && <p className="mt-4 text-sm text-destructive" role="alert">Remove Shopify items before using first-party Stripe checkout.</p>}
            </section>
          </div>

          <div className="lg:col-span-1">
            <div className="rounded-lg border border-card-border bg-card p-6 sticky top-28">
              <h2 className="font-display text-xl text-foreground mb-4">Order Summary</h2>
              <div className="space-y-3 max-h-64 overflow-auto mb-4">
                {items.map((item) => (
                  <div key={item.variantId} className="flex gap-3 text-sm">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt=""
                        className="h-12 w-12 rounded object-cover bg-muted shrink-0"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded bg-muted shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-foreground leading-tight line-clamp-2">{item.name}</p>
                      <p className="text-muted-foreground text-xs">
                        {item.variant} × {item.qty}
                      </p>
                    </div>
                    <span className="text-foreground font-medium">
                      {formatPrice(item.price * item.qty)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-border pt-4">
                <div className="flex justify-between items-baseline">
                  <span className="font-display text-lg text-foreground">Current subtotal</span>
                  <span className="text-2xl font-semibold text-foreground">{formatPrice(subtotal)}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {stripeCart ? "Final order and shipping totals are calculated by the server before Stripe payment." : checkoutMode === "sandbox"
                    ? "Test prices and shipping are calculated by the server. Displayed subtotal is informational."
                    : checkoutMode === "live"
                      ? "Final JBH order totals are calculated server-side before payment."
                      : legacyShopifyBlocked
                        ? "These saved cart prices are informational; no payment will be placed."
                        : "Final order totals are calculated by Shopify before payment."}
                </p>
              </div>

              <Button
                type="button"
                size="lg"
                disabled={submitting || !checkoutModeResolved || checkoutMode === "pending" || mixedCart}
                onClick={placeOrder}
                data-testid="button-place-order"
                className="mt-6 w-full font-semibold"
              >
                <Lock className="mr-2 h-4 w-4" />
                {legacyShopifyBlocked || (!checkoutModeResolved && error)
                  ? "Checkout unavailable"
                  : !checkoutModeResolved
                  ? "Checking secure checkout…"
                  : submitting
                    ? "Opening checkout…"
                  : stripeCart
                    ? (stripeCommerceMode === "test" ? "Continue to Stripe test checkout" : "Continue to secure JussPay checkout")
                    : checkoutMode === "sandbox"
                    ? "Continue to JBH test checkout"
                    : checkoutMode === "live"
                      ? `Continue to JBH checkout — ${formatPrice(subtotal)}`
                      : `Continue to Shopify — ${formatPrice(subtotal)}`}
              </Button>
              {!checkoutModeResolved && error && !legacyShopifyBlocked && (
                <Button type="button" variant="outline" className="mt-3 w-full" data-testid="button-retry-checkout" onClick={() => { setError(null); setCheckoutRetry((value) => value + 1); }}>
                  Retry checkout check
                </Button>
              )}
              {(legacyShopifyBlocked || (!checkoutModeResolved && error)) && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="mt-3 w-full min-w-0 whitespace-normal text-center"
                  data-testid="button-browse-approved-jusspay"
                  onClick={() => navigate("/shop")}
                >
                  Browse approved products
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
