import seedProducts from '../products.json';
import stageCrops from './shop-crops.json';
import './shop.css';

const categories = ['all', 'supplements', 'oils', 'skincare', 'tablets', 'soaps', 'zamzam', 'equipment'];
const labels = { all: 'All', supplements: 'Supplements', oils: 'Oils', skincare: 'Skincare', tablets: 'Tablets', soaps: 'Soaps', zamzam: 'ZamZam', equipment: 'Equipment' };
let products = seedProducts;
const image = product => {
  const candidate = String(product.image || '');
  if (candidate.startsWith('/assets/') || /^https:\/\//i.test(candidate)) return candidate;
  return `${import.meta.env.BASE_URL}assets/product-${product.id}.${[24, 25].includes(product.id) ? 'png' : 'jpg'}`;
};
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const money = value => `R${value.toLocaleString('en-ZA')}`;
const bagKey = 'casa-hijama-bag';
let shopPhone = '27838738292';
let refreshBagLinks = null;
export function setShopWhatsappPhone(value) {
  if (!/^\d{8,15}$/.test(String(value))) return;
  shopPhone = String(value);
  refreshBagLinks?.();
}
let heroProduct = products.find(product => product.id === 23);
const unavailable = product => product.stockStatus === 'unavailable' || (product.stockQuantity != null && Number(product.stockQuantity) <= 0);
const maxQuantity = product => product.stockQuantity == null ? 99 : Math.max(0, Math.min(99, Number(product.stockQuantity)));
const showroomBands = [
  { title: 'Begin with botanicals.', copy: 'Explore the first six formulas in the Casa edit.', ids: [3, 1, 2, 4, 5, 6], tone: 'sage' },
  { title: 'Leaves, roots & seeds.', copy: 'A closer look at familiar ingredients from the collection.', ids: [8, 7, 9, 10, 11], tone: 'ivory' },
  { title: 'The pantry shelf.', copy: 'Everyday staples and capsules, gathered in one place.', ids: [14, 12, 13, 15, 29], tone: 'stone' },
  { title: 'For a care ritual.', copy: 'Skin care and oils for moments set aside for yourself.', ids: [23, 16, 17, 18, 22], tone: 'mint' },
  { title: 'Focused formulas.', copy: 'View the tablet range and ask our team about ingredients and suitability.', ids: [20, 19, 21], tone: 'ivory' },
  { title: 'Simple essentials.', copy: 'Soaps, ZamZam water and cupping equipment to explore.', ids: [27, 24, 25, 26, 28, 30], tone: 'sage' },
];
// Original catalog art is a mix of photos and vendor flyers. These crop windows
// show the photographed item instead of embedding each full promotional flyer.
function productStage(product, className = '', loading = 'lazy') {
  const crop = product.image && !String(product.image).includes(`product-${product.id}.`) ? { x: 0, y: 0, w: 1, h: 1, aspect: 1 } : stageCrops[product.id] || { x: 0, y: 0, w: 1, h: 1, aspect: 1 };
  const style = `--crop-img-w:${100 / crop.w}%;--crop-img-h:${100 / crop.h}%;--crop-left:${-100 * crop.x / crop.w}%;--crop-top:${-100 * crop.y / crop.h}%;--crop-aspect:${crop.aspect}`;
  return `<div class="shop-product-stage ${className}" data-product-id="${product.id}"><div class="shop-product-cutout" style="${style}"><img src="${escapeHtml(image(product))}" alt="${escapeHtml(product.name)}" loading="${loading}" onerror="this.closest('.shop-product-stage').classList.add('image-unavailable');this.remove()"></div><span class="image-unavailable-label">Image unavailable</span></div>`;
}

function readBag() {
  try {
    const saved = JSON.parse(localStorage.getItem(bagKey) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([id, quantity]) => products.some(product => product.id === Number(id)) && Number.isInteger(quantity) && quantity > 0 && quantity <= 99));
  } catch { return {}; }
}

export function shopPage(header, footer) {
  return `${header('products')}<main class="shop-page">
    <section class="catalog-hero"><div class="wrap"><span class="eyebrow">THE WELLNESS EDIT</span><h1>Wellbeing,<br><em>beyond the studio.</em></h1><p>Sunnah-inspired oils, herbs, ZamZam water and holistic essentials to support your daily ritual. Explore the collection, then ask our team about availability via WhatsApp.</p><div class="catalog-stat"><span>30 <small>CURATED PRODUCTS</small></span><span>07 <small>COLLECTIONS</small></span></div><a class="shop-hero-link" href="#shop-discover">Discover the collection <span aria-hidden="true">↓</span></a></div><div class="catalog-hero-art"><img src="/assets/catalog-hero.png" alt="Amber wellness jars and botanicals on pale stone"></div></section>
    <section class="shop-story wrap" aria-label="How to explore and enquire"><div class="shop-story-heading"><span class="eyebrow">YOUR JOURNEY</span><h2>Find what feels<br><em>right for you.</em></h2></div><ol><li><span>01</span><strong>Discover</strong><p>Search and explore seven collections.</p></li><li><span>02</span><strong>Take a closer look</strong><p>View details and add what interests you.</p></li><li><span>03</span><strong>Ask Casa Hijama</strong><p>Review your bag and send an enquiry on WhatsApp.</p></li></ol></section>
    <section class="shop-spotlight" aria-labelledby="shop-spotlight-title"><div class="wrap shop-spotlight-grid"><div class="shop-spotlight-copy"><span class="eyebrow">FROM THE COLLECTION / 01</span><h2 id="shop-spotlight-title">A little more<br><em>room to unwind.</em></h2><p>Meet Kalonji Massage Oil. Explore the product, then keep it in your bag while you discover the rest.</p><button type="button" class="underline-link shop-open-feature" data-shop-open="${heroProduct.id}">Explore Kalonji Massage Oil <span aria-hidden="true">↗</span></button></div><button type="button" class="shop-spotlight-visual" data-shop-open="${heroProduct.id}" aria-label="View ${escapeHtml(heroProduct.name)} details"><span class="shop-spotlight-orbit" aria-hidden="true"></span>${productStage(heroProduct, 'shop-spotlight-stage')}<span class="shop-spotlight-caption"><small>THE FEATURED EDIT</small><strong>${escapeHtml(heroProduct.name)}</strong><span>${escapeHtml(heroProduct.priceLabel)} · Explore ↗</span></span></button></div></section>
    <section class="catalog section-pad" id="shop-discover"><div class="wrap"><div class="catalog-intro"><span class="eyebrow">DISCOVER THE COLLECTION</span><h2>Choose your<br><em>everyday ritual.</em></h2><p>Every product can be added to your enquiry bag. Our team will confirm availability and the final price before an order is placed.</p><p class="shop-health-note">Catalog products are not treatments for aches or pain. Please ask a clinician about persistent symptoms and check suitability before using a supplement.</p></div><div class="shop-controls"><label class="shop-search-label" for="shop-search"><span>Search the collection</span><span class="shop-search-wrap"><span aria-hidden="true">⌕</span><input id="shop-search" type="search" placeholder="Try oils, soap, ZamZam…" autocomplete="off"><span class="shop-search-shortcut" aria-hidden="true">/</span></span></label><label class="sort-label">Sort <select id="sort-products"><option value="default">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="az">Name: A to Z</option></select></label></div><div class="filters" role="group" aria-label="Filter products">${categories.map(category => `<button type="button" data-category="${category}" class="filter ${category === 'all' ? 'active' : ''}" aria-pressed="${category === 'all'}">${labels[category]}</button>`).join('')}</div><div class="shop-result-row"><p class="result-count" role="status" aria-live="polite"></p><button class="shop-clear" type="button" hidden>Clear filters</button></div><div class="product-grid" id="product-grid"></div><div class="shop-empty" hidden><span aria-hidden="true">○</span><h3>No products found.</h3><p>Try a different search or return to the full collection.</p><button class="button button-primary shop-reset" type="button">Show all products <span aria-hidden="true">↗</span></button></div></div></section>
    <button class="shop-bag-trigger" type="button" aria-label="Open enquiry bag, 0 items"><span class="shop-bag-icon" aria-hidden="true">◒</span><span>Enquiry bag</span><strong class="shop-bag-count">0</strong></button><p class="shop-announcement sr-only" role="status" aria-live="polite"></p>
  </main><dialog class="product-dialog shop-product-dialog" aria-label="Product details"><button class="modal-close" type="button" aria-label="Close product details">×</button><div class="modal-content"></div></dialog><dialog class="shop-bag-dialog" aria-label="Enquiry bag"><div class="shop-bag-shell"><header class="shop-bag-header"><div><span class="eyebrow">YOUR WELLNESS EDIT</span><h2>Enquiry bag <span class="shop-bag-title-count">(0)</span></h2></div><button class="shop-bag-close" type="button" aria-label="Close enquiry bag">×</button></header><div class="shop-bag-body"></div><div class="shop-bag-footer"></div></div></dialog>${footer()}`;
}

export function initShop() {
  const grid = document.querySelector('#product-grid');
  if (!grid) return;
  const productDialog = document.querySelector('.shop-product-dialog');
  const bagDialog = document.querySelector('.shop-bag-dialog');
  const search = document.querySelector('#shop-search');
  const status = document.querySelector('.shop-announcement');
  let category = 'all';
  let sort = 'default';
  let bag = readBag();
  let focusReturn = null;
  let orderDraft = { name: '', phone: '', email: '', method: 'collection', address: '', notes: '', consent: false };
  let orderState = 'idle';
  let orderError = '';
  let completedOrder = null;
  let requestId = null;
  let quoteVersion = 0;
  let quoteReady = false;
  const invalidateOrder = () => { requestId = null; orderState = 'idle'; orderError = ''; completedOrder = null; };

  const orderMessage = entries => {
    const lines = entries.map(({ product, quantity }) => `- ${quantity} × ${product.name}${product.price == null ? ' (please confirm price)' : ` (${money(Number(product.price))} each)`}`);
    return `Assalamu alaikum Casa Hijama, I would like to request these products:\n\n${lines.join('\n')}\n\nName: ${orderDraft.name || 'Not provided'}\nPhone: ${orderDraft.phone || 'Not provided'}\nFulfillment: ${orderDraft.method === 'delivery' ? 'Delivery (please confirm cost)' : 'Collection'}\n\nPlease confirm stock, final prices and payment details. I understand this request is not yet a paid order.`;
  };
  const whatsappFallback = entries => `https://wa.me/${shopPhone}?text=${encodeURIComponent(orderMessage(entries))}`;
  const orderForm = () => `<section class="shop-order-section" aria-labelledby="shop-order-title"><span class="eyebrow">NEXT STEP</span><h3 id="shop-order-title">Request this order.</h3><p>We’ll save your request so the team can check stock and confirm the final amount. You can then continue the conversation on WhatsApp.</p><form class="shop-order-form"><div class="shop-order-fields"><label>Full name <input name="name" autocomplete="name" required value="${escapeHtml(orderDraft.name)}"></label><label>WhatsApp number <input name="phone" type="tel" autocomplete="tel" required value="${escapeHtml(orderDraft.phone)}"></label><label>Email (optional) <input name="email" type="email" autocomplete="email" value="${escapeHtml(orderDraft.email)}"></label><label>How would you like your order? <select name="method"><option value="collection"${orderDraft.method === 'collection' ? ' selected' : ''}>Collect at Casa Hijama</option><option value="delivery"${orderDraft.method === 'delivery' ? ' selected' : ''}>Ask about delivery</option></select></label><label class="shop-delivery-address"${orderDraft.method === 'delivery' ? '' : ' hidden'}>Delivery address or area <textarea name="address" rows="2" placeholder="Your area or address for a delivery quote">${escapeHtml(orderDraft.address)}</textarea></label><label class="shop-order-notes">Order notes (optional) <textarea name="notes" rows="2" placeholder="Product choices or collection questions">${escapeHtml(orderDraft.notes)}</textarea></label></div><label class="shop-order-consent"><input type="checkbox" name="consent" required${orderDraft.consent ? ' checked' : ''}><span>I understand this is a request. Stock, delivery and payment will be confirmed by Casa Hijama.</span></label><button class="button button-primary shop-order-submit" type="submit" disabled>${orderState === 'loading' ? 'Saving your request…' : 'Send order request'} <span aria-hidden="true">↗</span></button><p class="shop-order-feedback" role="status" aria-live="polite">${orderState === 'error' ? escapeHtml(orderError) : ''}</p></form></section>`;

  const announce = message => { status.textContent = ''; requestAnimationFrame(() => { status.textContent = message; }); };
  const saveBag = () => { try { localStorage.setItem(bagKey, JSON.stringify(bag)); } catch { /* Bag still works for this visit. */ } };
  const count = () => Object.values(bag).reduce((total, quantity) => total + quantity, 0);
  const filterProducts = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const matching = products.filter(product => (category === 'all' || product.cat === category) && `${product.name} ${product.cat} ${product.desc}`.toLocaleLowerCase().includes(query));
    if (sort === 'low') matching.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    if (sort === 'high') matching.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
    if (sort === 'az') matching.sort((a, b) => a.name.localeCompare(b.name));
    return matching;
  };
  const card = (product, featured = false) => `<article class="product-card${featured ? ' shop-feature-card' : ''}" style="--shop-index:${Math.min(7, products.indexOf(product))}"><div class="shop-card-stage"><button type="button" class="product-open" data-shop-open="${product.id}" aria-label="View ${escapeHtml(product.name)} details">${productStage(product, '', featured ? 'eager' : 'lazy')}</button><span class="shop-card-pill">${unavailable(product) ? 'UNAVAILABLE' : featured ? 'IN FOCUS' : 'CASA EDIT'}</span><button type="button" class="shop-card-add" data-shop-add="${product.id}" aria-label="${unavailable(product) ? 'Currently unavailable: ' : 'Add to enquiry bag: '}${escapeHtml(product.name)}"${unavailable(product) ? ' disabled' : ''}>${unavailable(product) ? 'Currently unavailable' : 'Add to enquiry bag'} <span aria-hidden="true">${unavailable(product) ? '×' : '+'}</span></button></div><div class="shop-card-info"><span class="product-category">${labels[product.cat] || 'Wellness'}</span><h3><button type="button" data-shop-open="${product.id}" aria-label="View ${escapeHtml(product.name)} details">${escapeHtml(product.name)}</button></h3><p>${escapeHtml(product.desc)}</p><div class="product-footer"><strong>${escapeHtml(product.priceLabel)}</strong><span aria-hidden="true">↗</span></div></div></article>`;
  const showroom = () => {
    const curatedIds = new Set(showroomBands.flatMap(band => band.ids));
    const bands = showroomBands.map(band => ({ ...band, items: band.ids.map(id => products.find(product => product.id === id)).filter(Boolean) })).filter(band => band.items.length);
    const additions = products.filter(product => !curatedIds.has(product.id));
    if (additions.length) bands.push({ title: 'New to Casa.', copy: 'Fresh additions to the collection, chosen for your everyday rituals.', tone: 'ivory', items: additions });
    return bands.map((band, index) => {
      const [featured, ...others] = band.items;
      return `<section class="shop-showroom-band shop-showroom-band--${band.tone}" aria-labelledby="shop-band-title-${index}"><div class="shop-band-heading"><div><span class="eyebrow">THE CASA COLLECTION / ${String(index + 1).padStart(2, '0')}</span><h3 id="shop-band-title-${index}">${band.title}</h3><p>${band.copy}</p></div><span class="shop-band-count">${band.items.length} ${band.items.length === 1 ? 'PRODUCT' : 'PRODUCTS'}</span></div><div class="shop-band-layout">${card(featured, true)}${others.length ? `<div class="shop-band-shelf"><div class="shop-band-shelf-head"><span>MORE TO EXPLORE</span><div class="shop-band-arrows"><button type="button" data-shop-scroll="prev" aria-label="Scroll ${band.title} products left">←</button><button type="button" data-shop-scroll="next" aria-label="Scroll ${band.title} products right">→</button></div></div><div class="shop-band-rail" tabindex="0" role="region" aria-label="${band.title} more products">${others.map(product => card(product)).join('')}</div></div>` : ''}</div></section>`;
    }).join('');
  };
  const renderProducts = () => {
    const matching = filterProducts();
    const curated = category === 'all' && !search.value.trim() && sort === 'default';
    grid.classList.toggle('has-showroom', curated);
    grid.innerHTML = curated ? showroom() : matching.map(product => card(product)).join('');
    document.querySelector('.result-count').textContent = `${matching.length} ${matching.length === 1 ? 'product' : 'products'} ${search.value.trim() || category !== 'all' ? 'found' : 'in the collection'}`;
    document.querySelector('.shop-empty').hidden = matching.length !== 0;
    document.querySelector('.shop-clear').hidden = !search.value.trim() && category === 'all';
  };
  const bagEntries = () => Object.entries(bag).map(([id, quantity]) => ({ product: products.find(product => product.id === Number(id)), quantity })).filter(entry => entry.product);
  const renderBag = () => {
    const currentQuote = ++quoteVersion;
    quoteReady = false;
    const entries = bagEntries();
    const itemCount = count();
    document.querySelector('.shop-bag-count').textContent = itemCount;
    document.querySelector('.shop-bag-trigger').setAttribute('aria-label', `Open enquiry bag, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`);
    document.querySelector('.shop-bag-title-count').textContent = `(${itemCount})`;
    const body = document.querySelector('.shop-bag-body');
    const footer = document.querySelector('.shop-bag-footer');
    if (completedOrder) {
      body.innerHTML = `<div class="shop-order-complete"><span class="eyebrow">REQUEST RECEIVED</span><h3>We have your order request.</h3><p>Reference <strong>${escapeHtml(completedOrder.reference)}</strong>. The Casa Hijama team will confirm stock, delivery and the amount before payment.</p><a class="button button-primary shop-whatsapp" href="${escapeHtml(completedOrder.whatsappUrl || whatsappFallback(completedOrder.entries))}" target="_blank" rel="noopener">Continue on WhatsApp <span aria-hidden="true">↗</span></a>${completedOrder.testCheckoutAccessToken ? `<a class="shop-payment-link" href="/order-payment?reference=${encodeURIComponent(completedOrder.reference)}&amp;access=${encodeURIComponent(completedOrder.testCheckoutAccessToken)}">Save private order status link ↗</a><p>Test checkout may appear there after the team confirms a fully priced collection order. Keep this private link for your own use.</p>` : ''}<p>Your order is not paid or confirmed yet. If WhatsApp does not open, use the link above again.</p></div>`;
      footer.innerHTML = '';
      return;
    }
    if (!entries.length) {
      body.innerHTML = `<div class="shop-bag-empty"><span aria-hidden="true">◒</span><h3>Begin with curiosity.</h3><p>Your bag is empty. Explore the collection and save products you would like to ask us about.</p><button type="button" class="button button-primary shop-continue">Explore products <span aria-hidden="true">↗</span></button></div>`;
      footer.innerHTML = '';
      return;
    }
    const selectedIds = new Set(entries.map(({ product }) => product.id));
    const related = [heroProduct, products.find(product => product.id === 24), products.find(product => product.id === 27)].filter(product => product && !selectedIds.has(product.id)).slice(0, 2);
    body.innerHTML = entries.map(({ product, quantity }) => `<article class="shop-bag-item">${productStage(product, 'shop-bag-stage')}<div><span class="product-category">${labels[product.cat] || 'Wellness'}</span><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.desc)}</p><strong>${escapeHtml(product.priceLabel)}</strong><div class="shop-bag-actions"><div class="shop-qty"><button type="button" data-shop-qty="${product.id}" data-direction="-1" aria-label="Remove one ${escapeHtml(product.name)}">−</button><span aria-label="Quantity ${quantity}">${quantity}</span><button type="button" data-shop-qty="${product.id}" data-direction="1" aria-label="Add one ${escapeHtml(product.name)}">+</button></div><button type="button" class="shop-remove" data-shop-remove="${product.id}" aria-label="Remove ${escapeHtml(product.name)} from bag">Remove</button></div></div></article>`).join('') + (related.length ? `<section class="shop-related" aria-label="Explore more products"><h3>Explore more</h3><div class="shop-related-grid">${related.map(product => `<article>${productStage(product, 'shop-related-stage')}<div><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(product.priceLabel)}</span><button type="button" data-shop-add="${product.id}" aria-label="Add ${escapeHtml(product.name)} to enquiry bag">Add <span aria-hidden="true">+</span></button></div></article>`).join('')}</div></section>` : '') + orderForm();
    const url = whatsappFallback(entries);
    footer.innerHTML = `<div class="shop-bag-total" role="status" aria-live="polite"><span>Checking current prices</span><strong>…</strong></div><p class="shop-quote-note">The team confirms stock, final prices and delivery costs before payment.</p><a class="shop-order-jump" href="#shop-order-title">Continue to order request ↓</a><a class="shop-fallback-link" href="${url}" target="_blank" rel="noopener">Prefer WhatsApp only? Send an enquiry ↗</a>`;
    fetch('/api/orders/quote', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: entries.map(({ product, quantity }) => ({ id: product.id, quantity })) }),
    }).then(async response => {
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.data) throw { status: response.status, message: result?.error?.message };
      return result.data;
    }).then(quote => {
      if (currentQuote !== quoteVersion) return;
      const hasKnownPrice = quote.items?.some(item => item.lineTotal != null);
      footer.querySelector('.shop-bag-total span').textContent = hasKnownPrice ? 'Current known-price subtotal' : 'Pricing';
      footer.querySelector('.shop-bag-total strong').textContent = hasKnownPrice ? money(Number(quote.knownSubtotal)) : 'To confirm';
      footer.querySelector('.shop-quote-note').textContent = quote.caveat || `${quote.hasUnknownPrices ? 'Items awaiting a price are excluded from the subtotal. ' : ''}Stock, final prices and delivery costs are confirmed before payment.`;
      quoteReady = true;
      const submit = body.querySelector('.shop-order-submit');
      if (submit && orderState !== 'loading') submit.disabled = false;
    }).catch(error => {
      if (currentQuote !== quoteVersion) return;
      footer.querySelector('.shop-bag-total span').textContent = 'Live quote unavailable';
      footer.querySelector('.shop-bag-total strong').textContent = 'To confirm';
      footer.querySelector('.shop-quote-note').textContent = error?.status === 409 || error?.status === 400 ? `${error.message || 'An item needs attention.'} Adjust your bag or ask our team on WhatsApp.` : 'We cannot verify current prices right now. Your request is an enquiry; the team will confirm stock, final prices and delivery before payment.';
      body.querySelector('.shop-order-feedback').textContent = 'Online request unavailable. Use the WhatsApp enquiry link below.';
    });
  };
  const add = id => {
    const product = products.find(item => item.id === Number(id));
    if (!product) return;
    if (unavailable(product)) { announce(`${product.name} is currently unavailable.`); return; }
    if ((bag[id] || 0) >= maxQuantity(product)) { announce(`Only ${maxQuantity(product)} ${product.name} available. Your bag already has that quantity.`); return; }
    invalidateOrder();
    bag[id] = Math.min(maxQuantity(product), (bag[id] || 0) + 1);
    saveBag(); renderBag(); announce(`${product.name} added to your enquiry bag. ${count()} items total.`);
    document.querySelector('.shop-bag-trigger').classList.remove('shop-bag-pop');
    requestAnimationFrame(() => document.querySelector('.shop-bag-trigger').classList.add('shop-bag-pop'));
  };
  const openProduct = (id, trigger) => {
    const product = products.find(item => item.id === Number(id));
    if (!product) return;
    focusReturn = trigger;
    productDialog.querySelector('.modal-content').innerHTML = `<div class="modal-image">${productStage(product, 'shop-detail-stage')}</div><div class="modal-text"><span class="eyebrow">${labels[product.cat] || 'Wellness'} / THE WELLNESS EDIT</span><h2>${escapeHtml(product.name)}</h2><p>${escapeHtml(product.desc)}</p><div class="shop-detail-bottom"><strong>${escapeHtml(product.priceLabel)}</strong><p>${unavailable(product) ? 'This product is currently unavailable. Ask our team when it may return.' : 'The team will confirm stock and final product details.'}</p><button class="button button-primary" type="button" data-shop-add="${product.id}"${unavailable(product) ? ' disabled' : ''}>${unavailable(product) ? 'Currently unavailable' : 'Add to enquiry bag'} <span aria-hidden="true">${unavailable(product) ? '×' : '+'}</span></button><button class="shop-detail-bag" type="button">View enquiry bag <span aria-hidden="true">↗</span></button></div></div>`;
    productDialog.showModal();
  };
  const openBag = trigger => {
    focusReturn = trigger;
    if (productDialog.open) productDialog.close();
    renderBag(); bagDialog.showModal();
  };
  const reset = () => {
    category = 'all'; sort = 'default'; search.value = '';
    document.querySelector('#sort-products').value = 'default';
    document.querySelectorAll('.filter').forEach(button => { const active = button.dataset.category === 'all'; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
    renderProducts(); search.focus();
  };

  document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => {
    category = button.dataset.category;
    document.querySelectorAll('.filter').forEach(item => { const active = item === button; item.classList.toggle('active', active); item.setAttribute('aria-pressed', String(active)); });
    renderProducts();
  }));
  search.addEventListener('input', renderProducts);
  document.querySelector('#sort-products').addEventListener('change', event => { sort = event.target.value; renderProducts(); });
  document.querySelector('.shop-clear').addEventListener('click', reset);
  document.querySelector('.shop-reset').addEventListener('click', reset);
  document.addEventListener('keydown', event => { if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && !productDialog.open && !bagDialog.open) { event.preventDefault(); search.focus(); } });
  document.querySelector('.shop-page').addEventListener('click', event => {
    const scrollButton = event.target.closest('[data-shop-scroll]');
    if (scrollButton) { const rail = scrollButton.closest('.shop-band-shelf').querySelector('.shop-band-rail'); rail.scrollBy({ left: (scrollButton.dataset.shopScroll === 'next' ? 1 : -1) * Math.max(rail.clientWidth * .75, 220), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); return; }
    const addButton = event.target.closest('[data-shop-add]');
    if (addButton) { add(addButton.dataset.shopAdd); return; }
    const openButton = event.target.closest('[data-shop-open]');
    if (openButton) openProduct(openButton.dataset.shopOpen, openButton);
  });
  document.querySelector('.shop-bag-trigger').addEventListener('click', event => openBag(event.currentTarget));
  productDialog.addEventListener('click', event => {
    const addButton = event.target.closest('[data-shop-add]');
    if (addButton) { add(addButton.dataset.shopAdd); productDialog.close(); openBag(document.querySelector('.shop-bag-trigger')); return; }
    if (event.target.closest('.modal-close')) productDialog.close();
    if (event.target.closest('.shop-detail-bag')) openBag(document.querySelector('.shop-bag-trigger'));
    if (event.target === productDialog) productDialog.close();
  });
  bagDialog.addEventListener('input', event => {
    const field = event.target.closest('.shop-order-form [name]');
    if (!field) return;
    orderDraft[field.name] = field.type === 'checkbox' ? field.checked : field.value;
    if (field.name === 'method') {
      bagDialog.querySelector('.shop-delivery-address').hidden = field.value !== 'delivery';
      bagDialog.querySelector('textarea[name="address"]').required = field.value === 'delivery';
    }
  });
  bagDialog.addEventListener('change', event => {
    const field = event.target.closest('.shop-order-form [name]');
    if (!field) return;
    orderDraft[field.name] = field.type === 'checkbox' ? field.checked : field.value;
    if (field.name === 'method') {
      bagDialog.querySelector('.shop-delivery-address').hidden = field.value !== 'delivery';
      bagDialog.querySelector('textarea[name="address"]').required = field.value === 'delivery';
    }
  });
  bagDialog.addEventListener('submit', async event => {
    if (!event.target.matches('.shop-order-form')) return;
    event.preventDefault();
    if (!quoteReady) { announce('Your bag is still checking current prices and availability. Please try again in a moment.'); return; }
    const form = event.target;
    if (!form.reportValidity() || orderState === 'loading') return;
    const entries = bagEntries();
    if (!entries.length) return;
    const fields = new FormData(form);
    orderDraft = {
      name: String(fields.get('name') || '').trim(), phone: String(fields.get('phone') || '').trim(),
      email: String(fields.get('email') || '').trim(), method: String(fields.get('method') || 'collection'),
      address: String(fields.get('address') || '').trim(), notes: String(fields.get('notes') || '').trim(), consent: fields.get('consent') === 'on',
    };
    requestId ||= crypto.randomUUID();
    orderState = 'loading';
    const button = form.querySelector('.shop-order-submit');
    button.disabled = true;
    button.firstChild.textContent = 'Saving your request… ';
    const feedback = form.querySelector('.shop-order-feedback');
    feedback.textContent = 'Saving your request…';
    try {
      const response = await fetch('/api/orders/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, customer: { name: orderDraft.name, phone: orderDraft.phone, email: orderDraft.email }, fulfillment: { method: orderDraft.method, address: orderDraft.address }, items: entries.map(({ product, quantity }) => ({ id: product.id, quantity })), notes: orderDraft.notes, consent: true }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.data?.reference) throw new Error(result?.error?.message || 'We could not save your request online.');
      const providedUrl = String(result.data.whatsappUrl || '');
      completedOrder = { reference: result.data.reference, whatsappUrl: /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(providedUrl) ? providedUrl : whatsappFallback(entries), testCheckoutAccessToken: typeof result.data.testCheckoutAccessToken === 'string' ? result.data.testCheckoutAccessToken : '', entries };
      bag = {}; saveBag(); orderState = 'idle'; requestId = null;
      renderBag();
      bagDialog.querySelector('.shop-bag-body').scrollTop = 0;
      announce(`Order request ${result.data.reference} saved. Continue on WhatsApp to speak with Casa Hijama.`);
    } catch (error) {
      orderState = 'error';
      orderError = error instanceof TypeError ? 'We could not reach the order service.' : error.message || 'We could not save your request.';
      button.disabled = false;
      button.firstChild.textContent = 'Try saving again ';
      feedback.textContent = `${orderError} No online order was saved. `;
      const link = document.createElement('a');
      link.href = whatsappFallback(entries); link.target = '_blank'; link.rel = 'noopener';
      link.textContent = 'Send an enquiry on WhatsApp instead ↗';
      feedback.append(link);
    }
  });
  bagDialog.addEventListener('click', event => {
    if (event.target.closest('.shop-bag-close') || event.target === bagDialog) { bagDialog.close(); return; }
    if (event.target.closest('.shop-order-jump')) { event.preventDefault(); bagDialog.querySelector('.shop-order-section')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); bagDialog.querySelector('.shop-order-form input[name=name]')?.focus({ preventScroll: true }); return; }
    if (event.target.closest('.shop-continue')) { bagDialog.close(); document.querySelector('#shop-discover').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); search.focus({ preventScroll: true }); return; }
    const relatedAdd = event.target.closest('[data-shop-add]');
    if (relatedAdd) { add(relatedAdd.dataset.shopAdd); bagDialog.querySelector('.shop-bag-close').focus(); return; }
    const remove = event.target.closest('[data-shop-remove]');
    if (remove) { const name = products.find(product => product.id === Number(remove.dataset.shopRemove))?.name; invalidateOrder(); delete bag[remove.dataset.shopRemove]; saveBag(); renderBag(); bagDialog.querySelector('.shop-bag-close').focus(); announce(`${name} removed from your enquiry bag.`); return; }
    const quantity = event.target.closest('[data-shop-qty]');
    if (quantity) { const id = quantity.dataset.shopQty; const direction = quantity.dataset.direction; const product = products.find(item => item.id === Number(id)); if (!product) return; const limit = maxQuantity(product); if (Number(direction) > 0 && (bag[id] || 0) >= limit) { announce(`Only ${limit} ${product.name} available. Your bag already has that quantity.`); return; } invalidateOrder(); bag[id] = Math.min(limit, (bag[id] || 0) + Number(direction)); if (bag[id] <= 0) delete bag[id]; saveBag(); renderBag(); (bag[id] ? bagDialog.querySelector(`[data-shop-qty="${id}"][data-direction="${direction}"]`) : bagDialog.querySelector('.shop-bag-close'))?.focus(); announce(`Enquiry bag updated. ${count()} items total.`); }
  });
  productDialog.addEventListener('close', () => { if (focusReturn?.isConnected && !bagDialog.open) focusReturn.focus(); });
  bagDialog.addEventListener('close', () => { if (focusReturn?.isConnected) focusReturn.focus(); });
  refreshBagLinks = renderBag;
  renderProducts(); renderBag();
  fetch('/api/catalog', { headers: { Accept: 'application/json' } }).then(async response => {
    if (!response.ok) throw new Error('Catalog service unavailable');
    const result = await response.json();
    if (!Array.isArray(result.data?.products)) throw new Error('Invalid catalog data');
    products = result.data.products.map(product => ({ ...product, id: Number(product.id), price: product.price == null ? null : Number(product.price) }));
    const catalogCount = document.querySelector('.catalog-stat span:first-child');
    if (catalogCount) catalogCount.innerHTML = `${products.length} <small>CURATED PRODUCTS</small>`;
    heroProduct = products.find(product => product.id === 23);
    const spotlight = document.querySelector('.shop-spotlight');
    if (spotlight) {
      spotlight.hidden = !heroProduct;
      if (heroProduct) {
        spotlight.querySelector('.shop-spotlight-copy p').textContent = `Meet ${heroProduct.name}. Explore the product, then keep it in your bag while you discover the rest.`;
        spotlight.querySelector('.shop-spotlight-caption strong').textContent = heroProduct.name;
        spotlight.querySelector('.shop-spotlight-caption span').textContent = `${heroProduct.priceLabel} · Explore ↗`;
        spotlight.querySelector('.shop-spotlight-stage').outerHTML = productStage(heroProduct, 'shop-spotlight-stage');
      }
    }
    bag = Object.fromEntries(Object.entries(bag).map(([id, quantity]) => {
      const product = products.find(item => item.id === Number(id));
      return product && !unavailable(product) ? [id, Math.min(quantity, maxQuantity(product))] : [id, 0];
    }).filter(([, quantity]) => quantity > 0));
    saveBag(); renderProducts(); renderBag();
  }).catch(() => {
    const note = document.createElement('p');
    note.className = 'shop-catalog-fallback'; note.textContent = 'Live stock information is unavailable. You can still explore the collection and enquire on WhatsApp.';
    document.querySelector('.catalog-intro')?.append(note);
  });
}
