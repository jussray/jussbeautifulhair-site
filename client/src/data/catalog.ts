// Public catalog presentation. The shared catalog remains the single source of
// product identity and reference pricing for both the client and Worker.
// This module does not establish supplier stock or checkout eligibility.
export { FEATURED_IDS, PRODUCTS } from "../../../shared/catalog.ts";
export type { Product } from "../../../shared/catalog.ts";

export function excludeListedProducts<T extends { id: string }>(
  catalog: readonly T[],
  listed: readonly { id: string }[],
): T[] {
  const listedIds = new Set(listed.map((product) => product.id));
  return catalog.filter((product) => !listedIds.has(product.id));
}
