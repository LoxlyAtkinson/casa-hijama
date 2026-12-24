const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const available = product => product.active !== false && product.stockStatus !== 'unavailable'
  && (product.stockQuantity == null || Number(product.stockQuantity) > 0);

export async function initHomeProducts(root = document) {
  const target = root.querySelector('.teaser-products');
  if (!target) return;
  target.innerHTML = '<p class="teaser-status" role="status">Finding the current collection…</p>';
  if ('IntersectionObserver' in window) await new Promise(resolve => {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      resolve();
    }, { rootMargin: '500px 0px' });
    observer.observe(target);
  });
  try {
    const response = await fetch('/api/catalog', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!response.ok) throw new Error('Catalogue unavailable');
    const payload = await response.json();
    if (!Array.isArray(payload.data?.products)) throw new Error('Catalogue unavailable');
    const products = payload.data.products.filter(available);
    const curatedOrder = [14, 23, 27];
    const rank = id => { const position = curatedOrder.indexOf(Number(id)); return position < 0 ? 1000 + Number(id) : position; };
    products.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || rank(a.id) - rank(b.id));
    if (!products.length) {
      target.innerHTML = '<p class="teaser-status" role="status">The collection is being updated. Ask Casa Hijama about current products.</p>';
      return;
    }
    const { productStage } = await import('./shop.js');
    target.innerHTML = products.slice(0, 3).map(product => `<a href="/products?product=${Number(product.id)}" class="teaser-product" aria-label="View ${escapeHtml(product.name)} in the collection">${productStage(product, 'teaser-stage')}<span>${escapeHtml(product.name)}</span><small>${escapeHtml(product.priceLabel || 'Price to confirm')}</small></a>`).join('');
  } catch {
    target.innerHTML = '<p class="teaser-status" role="status">Live product details are unavailable right now. Explore the collection or ask Casa Hijama on WhatsApp.</p>';
  }
}

