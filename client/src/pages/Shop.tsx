import { useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { Layout } from "@/components/Layout";
import { DisplayProductCard } from "@/components/DisplayProductCard";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import { CATEGORIES } from "@/lib/catalog";
import { categoryFromSearch, shopCategoryHref } from "@/lib/shopCategory";
import { excludeListedProducts } from "@/data/catalog";
import { DISPLAY_ONLY_PRODUCTS } from "@/lib/displayCatalog";
import { useCommerceCatalog } from "@/lib/shopifyCatalog";

export default function Shop() {
  const active = categoryFromSearch(useSearch());
  const [, navigate] = useLocation();
  const { data: products = [], isLoading, isError: isInitialError, isRefetchError, refetch } = useCommerceCatalog();
  const isError = isInitialError || isRefetchError;
  const firstPartyCatalog = !isError && products.some((product) => product.shopifyProductId === "jbh:catalog");

  const categories = useMemo(
    () =>
      CATEGORIES.filter(
        (category) =>
          category === "All" || products.some((product) => product.category === category) ||
          (firstPartyCatalog && DISPLAY_ONLY_PRODUCTS.some((product) => product.category === category)),
      ),
    [products, firstPartyCatalog],
  );

  const filtered = useMemo(
    () =>
      active === "All"
        ? products
        : products.filter((product) => product.category === active),
    [active, products],
  );

  // Browsing-only fallback: when live inventory cannot be loaded, the static
  // collection still shows so the shop is never empty. These entries are a
  // display-only shape with no Shopify IDs, so they can never enter the cart.
  const fallbackCategories = useMemo(
    () =>
      CATEGORIES.filter(
        (category) =>
          category === "All" ||
          DISPLAY_ONLY_PRODUCTS.some((product) => product.category === category),
      ),
    [],
  );

  const fallbackFiltered = useMemo(
    () =>
      active === "All"
        ? DISPLAY_ONLY_PRODUCTS
        : DISPLAY_ONLY_PRODUCTS.filter((product) => product.category === active),
    [active],
  );

  const unlistedProducts = useMemo(
    () => firstPartyCatalog ? excludeListedProducts(fallbackFiltered, products) : [],
    [firstPartyCatalog, fallbackFiltered, products],
  );
  const availableCategories = isError ? fallbackCategories : categories;
  // Retain a valid deep-linked selection even when authoritative inventory is
  // empty in that category; the result count stays honest and All remains available.
  const visibleCategories = CATEGORIES.filter((category) => availableCategories.includes(category) || category === active);

  return (
    <Layout>
      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-7xl px-6 py-14 text-center">
          <p className="text-xs uppercase tracking-[0.3em] text-gold mb-3">
            Shop the Collection
          </p>
          <h1 className="font-display text-4xl sm:text-5xl">{active === "All" ? "All Products" : active}</h1>
          <p className="mt-3 text-primary-foreground/80 max-w-xl mx-auto">
            {firstPartyCatalog ? "Shop approved Juss Beautiful Hair products with secure JussPay checkout." : "Explore Juss Beautiful Hair. Online ordering opens only for verified products."}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-6 py-10">
        <div className="flex flex-wrap gap-2 justify-center mb-10">
          {visibleCategories.map((category) => (
            <button
              key={category}
              onClick={() => navigate(shopCategoryHref(category))}
              aria-pressed={active === category}
              data-testid={`filter-${category.toLowerCase().replace(/[^a-z]+/g, "-")}`}
              className={`text-sm px-4 py-2 rounded-full border transition-colors ${
                active === category
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card text-foreground border-border hover:border-primary"
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        {isLoading && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-5" aria-label="Loading live inventory">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="rounded-lg border border-card-border bg-card overflow-hidden animate-pulse">
                <div className="aspect-square bg-muted" />
                <div className="p-4 space-y-3">
                  <div className="h-3 w-1/3 rounded bg-muted" />
                  <div className="h-5 w-full rounded bg-muted" />
                  <div className="h-4 w-1/2 rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        )}

        {isError && (
          <div data-testid="shop-catalog-fallback">
            <div className="mx-auto max-w-xl rounded-lg border border-card-border bg-card px-6 py-10 text-center">
              <h2 className="font-display text-2xl text-foreground">Online orders are temporarily paused</h2>
              <p className="mt-3 text-sm text-muted-foreground">
                For now, online ordering is paused while we confirm inventory, prices, and
                delivery. The collection below is for browsing only; no availability is promised
                until each item is verified.
              </p>
              <div className="mt-6 flex flex-col items-center justify-center gap-4 sm:flex-row">
                <Button onClick={() => void refetch()} data-testid="button-retry-catalog">
                  Check Availability Again
                </Button>
                <a
                  href="mailto:hello@jussbeautifulhair.com?subject=JBH%20Product%20Question"
                  className="text-sm font-semibold text-primary underline underline-offset-4 hover:no-underline"
                  data-testid="link-shop-product-inquiry"
                >
                  Ask about a product
                </a>
              </div>
            </div>
            <p className="mt-10 text-sm text-muted-foreground mb-6" data-testid="text-fallback-count">
              {fallbackFiltered.length} {fallbackFiltered.length === 1 ? "product" : "products"} in
              the collection
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              {fallbackFiltered.map((product) => (
                <DisplayProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        )}

        {!isLoading && !isError && (
          <>
            <p className="text-sm text-muted-foreground mb-6" data-testid="text-result-count">
              {filtered.length} {filtered.length === 1 ? "product" : "products"}{firstPartyCatalog ? " approved for ordering" : ""}
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              {filtered.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
            {unlistedProducts.length > 0 && (
              <section className="mt-12" data-testid="shop-catalog-unlisted">
                <h2 className="font-display text-2xl text-foreground">More from the collection</h2>
                <p className="mt-2 mb-6 text-sm text-muted-foreground">
                  Browse these catalog products while we verify their prices and fulfillment. They are not approved for online ordering; no availability is promised.
                </p>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
                  {unlistedProducts.map((product) => (
                    <DisplayProductCard key={product.id} product={product} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
