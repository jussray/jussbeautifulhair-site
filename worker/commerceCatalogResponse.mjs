// Keep the established orderable-products contract separate from display metadata.
// Display metadata is not proof of stock, price, shipping or fulfillment.
export function commerceCatalogResponse(commerce, unavailableMode, checkoutReady) {
  if (commerce && checkoutReady === true) {
    return { mode: commerce.mode, products: commerce.catalog,
      catalogStatus: 'verified_for_checkout', checkoutStatus: 'ready', displayProducts: [] };
  }
  const displayProducts = commerce?.mode === 'live' && unavailableMode === 'jusspay_unavailable'
    ? commerce.catalog.map(({id,name,category,image}) => ({id,name,category,image})) : [];
  return { mode: unavailableMode, products: [],
    catalogStatus: displayProducts.length ? 'approved_configuration_only' : 'unverified',
    checkoutStatus: unavailableMode === 'shopify' ? 'unverified' : 'unavailable', displayProducts };
}
