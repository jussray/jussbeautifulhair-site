import assert from "node:assert/strict";
import test from "node:test";
import { categoryFromSearch, shopCategoryHref } from "../client/src/lib/shopCategory.ts";

test("shop categories have stable, distinct, shareable URL round trips", () => {
  const examples = [
    ["All", "/shop"],
    ["Bundles", "/shop?category=bundles"],
    ["Wigs", "/shop?category=wigs"],
    ["Closures & Frontals", "/shop?category=closures-frontals"],
    ["Beauty Essentials", "/shop?category=beauty-essentials"],
  ];
  for (const [category, href] of examples) {
    assert.equal(shopCategoryHref(category), href);
    assert.equal(categoryFromSearch(new URL(href, "https://fixture.example").search), category);
  }
});

test("missing, duplicate and unknown category values safely fall back to All", () => {
  for (const value of ["", "?category=unknown", "?category=", "?category=wigs&category=bundles", "?category=%", "?category=https%3A%2F%2Fexample.com"]) {
    assert.equal(categoryFromSearch(value), "All");
  }
  assert.equal(shopCategoryHref("not a category"), "/shop");
  assert.equal(categoryFromSearch("?category=wigs&ref=example"), "Wigs");
});
