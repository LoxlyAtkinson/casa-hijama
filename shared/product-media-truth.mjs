// One photographed legacy pack says 200 ml while its seed listing says 100 ml.
// This rule follows the contradictory *record*, not its numeric database ID, so
// an editor can resolve it by supplying a matching photo or correcting both
// visible size facts. Do not infer which size Casa Hijama actually sells.
const legacyCastorImage = '/assets/product-22.jpg';
const priceBearingLegacyPhotos = new Set(['/assets/product-15.jpg', '/assets/product-27.jpg']);

export function needsProductFactCheck(product) {
  const image = String(product.image || '').trim();
  const name = String(product.name || '').trim();
  const description = String(product.desc ?? product.description ?? '').trim();
  return image === legacyCastorImage
    && /\bcastor\s+oil\b/i.test(name)
    && /\b100\s*ml\b/i.test(`${name} ${description}`);
}

// These two seed crops still expose a price printed on the source photograph.
// They can be replaced directly in the CMS; a new uploaded image clears this
// presentation hold without changing the product's order status.
export function needsFreshPackPhoto(product) {
  return priceBearingLegacyPhotos.has(String(product.image || '').trim());
}

export const packPhotoWithheld = product => needsProductFactCheck(product) || needsFreshPackPhoto(product);
