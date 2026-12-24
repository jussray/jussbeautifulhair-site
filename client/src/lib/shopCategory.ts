import { CATEGORIES } from "../../../shared/catalog.ts";

// One stable route identity for footer navigation, shareable URLs and filters.
const bySlug = new Map(
  CATEGORIES.map((category) => [category.toLowerCase().replace(/[^a-z]+/g, "-"), category]),
);

export function shopCategoryHref(category: string): string {
  const slug = category.toLowerCase().replace(/[^a-z]+/g, "-");
  return category !== "All" && bySlug.get(slug) === category
    ? `/shop?category=${slug}`
    : "/shop";
}

export function categoryFromSearch(search: string): string {
  const params = new URLSearchParams(search);
  const values = params.getAll("category");
  return values.length === 1 ? bySlug.get(values[0]) ?? "All" : "All";
}
