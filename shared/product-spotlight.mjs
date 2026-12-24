import { needsFreshPackPhoto, needsProductFactCheck } from './product-media-truth.mjs';

// The admin editor receives on-hand stock plus an available count; the public
// catalogue receives the available count as stockQuantity. Pass the available
// count explicitly when orders hold some on-hand units.
export function spotlightIneligibility(product, availableQuantity = product.availableQuantity ?? product.stockQuantity) {
  if (product.active === false || product.active === 0) return 'Make this product visible in the Shop first.';
  if (product.stockStatus === 'unavailable') return 'Mark this product available first.';
  if (availableQuantity != null && Number(availableQuantity) <= 0) return 'Add available stock before featuring this product.';
  const price = product.priceCents === undefined ? Number(product.price) : Number(product.priceCents) / 100;
  if (!Number.isFinite(price) || price <= 0) return 'Set a confirmed price before featuring this product.';
  if (needsProductFactCheck(product)) return 'Resolve the pack-size mismatch before featuring this product.';
  if (needsFreshPackPhoto(product)) return 'Upload a current pack photo without a printed price before featuring this product.';
  return null;
}

// The CMS summary and public Shop must name the same automatic fallback.
export function selectSpotlightProduct(products) {
  return products.filter(product => !spotlightIneligibility(product))
    .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured))
      || Number(Number(b.id) === 2) - Number(Number(a.id) === 2)
      || Number(a.id) - Number(b.id))[0] || null;
}
