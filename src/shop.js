import stageCrops from './shop-crops.json';
import { needsFreshPackPhoto, needsProductFactCheck, packPhotoWithheld } from '../shared/product-media-truth.mjs';
import { spotlightIneligibility, selectSpotlightProduct } from '../shared/product-spotlight.mjs';
import './shop.css';

let categories = [{ slug: 'all', label: 'All products', description: '' }];
let labels = { all: 'All products' };
let products = [];
let shoppingIntents = [];
const image = product => {
  const candidate = String(product.image || '');
  if (candidate.startsWith('/assets/') || /^\/api\/media\/[1-9]\d*\/[a-f0-9]{64}\.webp$/.test(candidate) || /^https:\/\//i.test(candidate)) return candidate;
  return `${import.meta.env.BASE_URL}assets/product-${product.id}.${[24, 25].includes(product.id) ? 'png' : 'jpg'}`;
};
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const newPrivateStatusSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
const privateStatusLink = (path, reference, secret) => {
  if (!secret || !/^CHO-\d{6,20}$/.test(String(reference))) return '';
  try {
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin || url.pathname !== '/order-status' || url.searchParams.get('reference') !== reference) return '';
    return `${url.pathname}${url.search}#status=${encodeURIComponent(secret)}`;
  } catch { return ''; }
};
const money = value => `R${Number(value).toFixed(2)}`;
const bagKey = 'casa-hijama-bag';
const pendingOrderKey = 'casa-hijama-pending-order-v1';
const expiredOrderKey = 'casa-hijama-expired-order-v1';
const pendingOrderTtlMs = 60 * 60 * 1000; // Same-tab recovery for one hour.
let shopPhone = '27838738292';
let refreshBagLinks = null;
export function setShopWhatsappPhone(value) {
  if (!/^\d{8,15}$/.test(String(value))) return;
  shopPhone = String(value);
  refreshBagLinks?.();
}
let heroProduct = null;
const unavailable = product => product.stockStatus === 'unavailable' || (product.stockQuantity != null && Number(product.stockQuantity) <= 0);
const stockLabel = product => {
  if (unavailable(product)) return 'UNAVAILABLE';
  if (product.stockStatus === 'low' || (product.stockQuantity != null && Number(product.stockQuantity) <= 3)) return 'LOW STOCK';
  return product.stockQuantity == null ? 'ASK ABOUT STOCK' : 'IN STOCK';
};
const stockNote = product => {
  if (unavailable(product)) return 'This product is currently unavailable. Ask our team when it may return.';
  if (stockLabel(product) === 'LOW STOCK') return 'Low stock. The team will confirm availability before an order is placed.';
  if (product.stockQuantity == null) return 'Stock is not tracked online. Ask the team to confirm availability.';
  return 'The team will confirm stock and final product details.';
};
const maxQuantity = product => product.stockQuantity == null ? 99 : Math.max(0, Math.min(99, Number(product.stockQuantity)));
// Original catalog art is a mix of photos and vendor flyers. These crop windows
// show the photographed item instead of embedding each full promotional flyer.
export function productStage(product, className = '', loading = 'lazy', priority = 'auto') {
  const factCheck = needsProductFactCheck(product);
  if (factCheck || needsFreshPackPhoto(product)) {
    return `<div class="shop-product-stage shop-product-stage--review ${className}" data-product-id="${product.id}" role="img" aria-label="${factCheck ? 'Product photo pending size confirmation' : 'Current pack photo being updated'}"><span class="shop-review-art" aria-hidden="true"><span></span></span><span class="shop-review-caption">${factCheck ? 'Pack photo<br>being checked' : 'Pack photo<br>being updated'}</span></div>`;
  }
  const isCustomImage = Boolean(product.image && !String(product.image).includes(`product-${product.id}.`));
  const crop = isCustomImage ? { x: 0, y: 0, w: 1, h: 1, aspect: 1 } : stageCrops[product.id] || { x: 0, y: 0, w: 1, h: 1, aspect: 1 };
  const style = `--crop-img-w:${100 / crop.w}%;--crop-img-h:${100 / crop.h}%;--crop-left:${-100 * crop.x / crop.w}%;--crop-top:${-100 * crop.y / crop.h}%;--crop-aspect:${crop.aspect}`;
  return `<div class="shop-product-stage ${isCustomImage ? 'shop-product-stage--custom' : ''} ${className}" data-product-id="${product.id}"><div class="shop-product-cutout" style="${style}"><img src="${escapeHtml(image(product))}" alt="${escapeHtml(product.photoAlt || product.name)}" loading="${loading}" ${priority === 'low' ? 'fetchpriority="low" ' : ''}decoding="async" onerror="this.closest('.shop-product-stage').classList.add('image-unavailable');this.remove()"></div><span class="image-unavailable-label">Image unavailable</span></div>`;
}

// Every photo except withheld pack photos. If all are withheld, the main one, which shows as a placeholder.
const productPhotos = product => {
  const photos = product.images?.length ? product.images : [{ url: product.image, alt: product.photoAlt }];
  const visible = photos.filter(photo => !packPhotoWithheld({ ...product, image: photo.url }));
  return visible.length ? visible : photos.slice(0, 1);
};
const photoStage = (product, { url, alt }) => productStage({ ...product, image: url, photoAlt: alt }, 'shop-detail-stage', 'eager');
function productGallery(product) {
  const photos = productPhotos(product);
  if (photos.length < 2) return photoStage(product, photos[0]);
  return `<div class="shop-gallery-stage">${photoStage(product, photos[0])}</div><div class="shop-gallery-bar"><button type="button" data-gallery-step="-1" aria-label="Previous photo">←</button><span class="shop-gallery-place" role="status">Photo 1 of ${photos.length}</span><button type="button" data-gallery-step="1" aria-label="Next photo">→</button></div><div class="shop-gallery-thumbs" role="group" aria-label="Product photos">${photos.map((photo, index) => `<button type="button" data-gallery-photo="${index}" aria-label="Show photo ${index + 1}: ${escapeHtml(photo.alt)}" aria-pressed="${index === 0}"><img src="${escapeHtml(image({ ...product, image: photo.url }))}" alt=""></button>`).join('')}</div>`;
}

function readBag() {
  try {
    const saved = JSON.parse(localStorage.getItem(bagKey) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([id, quantity]) => /^\d{1,9}$/.test(id) && Number.isInteger(quantity) && quantity > 0 && quantity <= 99));
  } catch { return {}; }
}

export function shopPage(header, footer) {
  return `${header('products')}<main class="shop-page">
    <section class="catalog-hero"><div class="wrap"><span class="eyebrow">THE WELLNESS EDIT</span><h1>Wellbeing,<br><em>beyond the studio.</em></h1><p>Sunnah-inspired oils, herbs, ZamZam water and holistic essentials to support your daily ritual. Explore the collection, then ask our team about availability via WhatsApp.</p><div class="catalog-stat" role="status" aria-live="polite"><span>— <small>CURATED PRODUCTS</small></span><span>— <small>COLLECTIONS</small></span></div><a class="shop-hero-link" href="#shop-discover">Discover the collection <span aria-hidden="true">↓</span></a></div><div class="catalog-hero-art"><img src="/assets/catalog-hero.webp" alt="Amber wellness jars and botanicals on pale stone" fetchpriority="high" decoding="async"></div></section>
    <section class="shop-story wrap" aria-label="How to explore and enquire"><div class="shop-story-heading"><span class="eyebrow">YOUR JOURNEY</span><h2>Find what feels<br><em>right for you.</em></h2></div><ol><li><span>01</span><strong>Discover</strong><p>Search and explore the current collection.</p></li><li><span>02</span><strong>Take a closer look</strong><p>View details and add what interests you.</p></li><li><span>03</span><strong>Ask Casa Hijama</strong><p>Review your bag and send an enquiry on WhatsApp.</p></li></ol></section>
    <section class="shop-spotlight" aria-labelledby="shop-spotlight-title" hidden><div class="wrap shop-spotlight-grid"><div class="shop-spotlight-copy"><span class="eyebrow">FROM THE COLLECTION / 01</span><h2 id="shop-spotlight-title">A little more<br><em>room to unwind.</em></h2><p></p><button type="button" class="underline-link shop-open-feature" data-shop-open=""></button></div><button type="button" class="shop-spotlight-visual" data-shop-open="" aria-label="Product details"><span class="shop-spotlight-orbit" aria-hidden="true"></span><span class="shop-spotlight-caption"><small>THE FEATURED EDIT</small><strong></strong><span></span></span></button></div></section>
    <section class="catalog section-pad" id="shop-discover"><div class="wrap"><div class="catalog-intro"><span class="eyebrow">DISCOVER THE COLLECTION</span><h2>Choose your<br><em>everyday ritual.</em></h2><p>Every product can be added to your enquiry bag. Our team will confirm availability and the final price before an order is placed.</p><p class="shop-health-note">Catalog products are not treatments for aches or pain. Please ask a clinician about persistent symptoms and check suitability before using a supplement.</p><button type="button" class="button shop-product-help" data-product-help>Need help choosing? Ask our team <span aria-hidden="true">↗</span></button></div><div class="shop-need" hidden><p class="shop-need-title">Shop by need <small>Optional Casa choices, not medical advice</small></p><div class="shop-need-options" role="group" aria-label="Shop by need"></div><button type="button" class="shop-clear-need" hidden>Clear need</button></div><div class="shop-controls"><label class="shop-search-label" for="shop-search"><span>Search the collection</span><span class="shop-search-wrap"><span aria-hidden="true">⌕</span><input id="shop-search" type="search" placeholder="Try oils, soap, ZamZam…" autocomplete="off"><span class="shop-search-shortcut" aria-hidden="true">/</span></span></label><label class="sort-label">Sort <select id="sort-products"><option value="default">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="az">Name: A to Z</option></select></label></div><div class="filters" role="group" aria-label="Filter products"><button type="button" data-category="all" class="filter active" aria-pressed="true">All products</button></div><div class="shop-result-row"><p class="result-count" role="status" aria-live="polite"></p><button class="shop-clear" type="button" hidden>Clear filters</button></div><div class="shop-load-error" role="alert" hidden><div><h3>We can’t load the collection right now.</h3><p>Current products and stock are unavailable. Please try again or ask Casa Hijama about a product.</p></div><div class="shop-load-actions"><button class="button button-primary shop-load-retry" type="button">Retry collection <span aria-hidden="true">↻</span></button><button class="button shop-load-contact" type="button">Ask about products <span aria-hidden="true">↗</span></button></div></div><div class="product-grid" id="product-grid"></div><div class="shop-empty" hidden><span aria-hidden="true">○</span><h3>No products found.</h3><p>Try a different search or return to the full collection.</p><button class="button button-primary shop-reset" type="button">Show all products <span aria-hidden="true">↗</span></button><button class="button button-primary shop-empty-contact" type="button" hidden>Ask about products <span aria-hidden="true">↗</span></button></div></div></section>
    <button class="shop-bag-trigger" type="button" aria-label="Open enquiry bag, 0 items"><span class="shop-bag-icon" aria-hidden="true">◒</span><span>Enquiry bag</span><strong class="shop-bag-count">0</strong></button><p class="shop-announcement sr-only" role="status" aria-live="polite"></p>
  </main><dialog class="product-dialog shop-product-dialog" aria-label="Product details"><button class="modal-close" type="button" aria-label="Close product details">×</button><div class="modal-content"></div></dialog><dialog class="shop-bag-dialog" aria-label="Enquiry bag"><div class="shop-bag-shell"><header class="shop-bag-header"><div><span class="eyebrow">YOUR WELLNESS EDIT</span><h2>Enquiry bag <span class="shop-bag-title-count">(0)</span></h2></div><button class="shop-bag-close" type="button" aria-label="Close enquiry bag">×</button></header><div class="shop-bag-body"></div><div class="shop-bag-footer"></div></div></dialog>${footer()}`;
}

export function initShop() {
  const grid = document.querySelector('#product-grid');
  if (!grid) return;
  const productDialog = document.querySelector('.shop-product-dialog');
  const bagDialog = document.querySelector('.shop-bag-dialog');
  const bagTrigger = document.querySelector('.shop-bag-trigger');
  const contactActions = document.createElement('div');
  contactActions.className = 'shop-contact-actions';
  document.querySelector('.shop-controls').after(contactActions);
  contactActions.append(bagTrigger, document.querySelector('.enquiry-fab'));
  const search = document.querySelector('#shop-search');
  const status = document.querySelector('.shop-announcement');
  let category = 'all';
  let shoppingNeed = null;
  let sort = 'default';
  let catalogReady = false;
  let catalogError = false;
  let bag = readBag();
  let focusReturn = null;
  let orderDraft = { name: '', phone: '', email: '', method: 'collection', address: '', notes: '', consent: false };
  let orderState = 'idle';
  let orderError = '';
  let completedOrder = null;
  let pendingOrder = null;
  let pendingExpired = false;
  let quoteVersion = 0;
  let quoteReady = false;
  const clearPendingOrder = () => { pendingOrder = null; try { sessionStorage.removeItem(pendingOrderKey); } catch { /* In-memory recovery remains available. */ } };
  const clearExpiredMarker = () => { pendingExpired = false; try { sessionStorage.removeItem(expiredOrderKey); } catch { /* UI remains current in this tab. */ } };
  const markPendingExpired = () => { pendingExpired = true; try { sessionStorage.setItem(expiredOrderKey, '1'); } catch { /* UI remains current in this tab. */ } };
  const readPendingOrder = () => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingOrderKey) || 'null');
      if (!saved) return null;
      if (saved.version !== 1 || !Number.isFinite(saved.createdAt) || !saved.payload?.requestId || !Array.isArray(saved.payload.items)) { sessionStorage.removeItem(pendingOrderKey); return null; }
      if (saved.createdAt > Date.now() || Date.now() - saved.createdAt > pendingOrderTtlMs) { sessionStorage.removeItem(pendingOrderKey); markPendingExpired(); return null; }
      return saved;
    } catch { return null; }
  };
  pendingOrder = readPendingOrder();
  const bagNames = new Map((pendingOrder?.displayItems || []).map(item => [Number(item.id), String(item.name)]));
  if (!pendingOrder) { try { pendingExpired ||= sessionStorage.getItem(expiredOrderKey) === '1'; } catch { /* No storage access. */ } }
  const savePendingOrder = attempt => { pendingOrder = attempt; try { sessionStorage.setItem(pendingOrderKey, JSON.stringify(attempt)); } catch { /* Retry stays available until this tab unloads. */ } };
  const expirePendingOrder = () => {
    if (pendingOrder && orderState !== 'loading' && Date.now() - pendingOrder.createdAt > pendingOrderTtlMs) {
      clearPendingOrder(); markPendingExpired(); orderError = '';
    }
  };
  const invalidateOrder = () => { if (!pendingOrder) { orderState = 'idle'; orderError = ''; } completedOrder = null; };
  const sameBagAsAttempt = attempt => {
    const submitted = Object.fromEntries(attempt.payload.items.map(item => [String(item.id), item.quantity]));
    return JSON.stringify(Object.entries(submitted).sort()) === JSON.stringify(Object.entries(bag).sort());
  };

  const orderMessage = (entries, draft = orderDraft) => {
    const lines = entries.map(({ product, quantity }) => `- ${quantity} × ${product.name}${product.price == null ? ' (please confirm price)' : ` (${money(Number(product.price))} each)`}`);
    return `Assalamu alaikum Casa Hijama, I would like to request these products:\n\n${lines.join('\n')}\n\nName: ${draft.name || 'Not provided'}\nPhone: ${draft.phone || 'Not provided'}\nFulfillment: ${draft.method === 'delivery' ? 'Delivery (please confirm cost)' : 'Collection'}\n\nPlease confirm stock, final prices and payment details. I understand this request is not yet a paid order.`;
  };
  const whatsappFallback = (entries, draft) => `https://wa.me/${shopPhone}?text=${encodeURIComponent(orderMessage(entries, draft))}`;
  const recoveryPanel = () => !pendingOrder && !pendingExpired ? '' : `<div class="shop-order-recovery" aria-labelledby="shop-recovery-title"><span class="eyebrow">${orderState === 'loading' ? 'CHECKING REQUEST' : pendingOrder ? 'REQUEST STATUS UNKNOWN' : 'RECOVERY WINDOW ENDED'}</span><h3 id="shop-recovery-title">${orderState === 'loading' ? 'Checking your request…' : pendingOrder ? 'Your request may already be saved.' : 'Your earlier request may have been saved.'}</h3><p class="shop-recovery-message" role="status" aria-live="polite">${escapeHtml(orderState === 'loading' ? 'Waiting for a saved reference. Please keep this window open.' : orderError || (pendingOrder ? 'We did not receive a saved reference. Check the original request before sending another.' : 'The one-hour retry window has ended. Please contact Casa Hijama to check before sending a new request.'))}</p>${pendingOrder ? `<div class="shop-pending-items"><strong>Original items being checked</strong><ul>${pendingOrder.payload.items.map(item => `<li>${escapeHtml(item.quantity)} × ${escapeHtml(pendingOrder.displayItems?.find(display => Number(display.id) === Number(item.id))?.name || `Product #${item.id}`)}</li>`).join('')}</ul></div>${orderState === 'loading' ? '' : `<button class="button button-primary shop-order-retry" type="button">Check original request <span aria-hidden="true">↗</span></button><p class="shop-recovery-note">This checks the exact request already sent, even if your bag or details have changed. It does not start a new order.</p>`}` : ''}${orderState === 'loading' ? '' : `<div class="shop-new-request"><label><input type="checkbox" class="shop-duplicate-ack"> I understand the earlier request may already be saved. Start a separate request with my current bag and details.</label><button type="button" class="shop-start-new" disabled>Start a separate request</button></div><a class="shop-recovery-contact" href="https://wa.me/${shopPhone}" target="_blank" rel="noopener">Contact Casa Hijama to check ↗</a>`}</div>`;
  const recoveryFooter = () => `<div class="shop-pending-footer" role="status" aria-live="polite"><strong>${orderState === 'loading' ? 'Checking your request…' : 'Your earlier request may be saved.'}</strong><p>${pendingExpired ? 'The retry window ended. Contact Casa Hijama before sending another request.' : 'Check the original request before sending another.'}</p>${pendingOrder && orderState !== 'loading' ? '<button type="button" class="button button-primary shop-footer-retry">Check original request ↗</button>' : ''}</div>`;
  const orderForm = () => `<section class="shop-order-section" aria-labelledby="shop-order-title"><span class="eyebrow">NEXT STEP</span><h3 id="shop-order-title">Request this order.</h3><p>We’ll save your request so the team can check stock and confirm the final amount. You can then continue the conversation on WhatsApp.</p><form class="shop-order-form"><div class="shop-order-fields"><label>Full name <input name="name" autocomplete="name" required value="${escapeHtml(orderDraft.name)}"${orderState === 'loading' ? ' disabled' : ''}></label><label>WhatsApp number <input name="phone" type="tel" autocomplete="tel" required value="${escapeHtml(orderDraft.phone)}"${orderState === 'loading' ? ' disabled' : ''}></label><label>Email (optional) <input name="email" type="email" autocomplete="email" value="${escapeHtml(orderDraft.email)}"${orderState === 'loading' ? ' disabled' : ''}></label><label>How would you like your order? <select name="method"${orderState === 'loading' ? ' disabled' : ''}><option value="collection"${orderDraft.method === 'collection' ? ' selected' : ''}>Collect at Casa Hijama</option><option value="delivery"${orderDraft.method === 'delivery' ? ' selected' : ''}>Ask about delivery</option></select></label><label class="shop-delivery-address"${orderDraft.method === 'delivery' ? '' : ' hidden'}>Delivery address or area <textarea name="address" rows="2" placeholder="Your area or address for a delivery quote"${orderState === 'loading' ? ' disabled' : ''}>${escapeHtml(orderDraft.address)}</textarea></label><label class="shop-order-notes">Order notes (optional) <textarea name="notes" rows="2" placeholder="Product choices or collection questions"${orderState === 'loading' ? ' disabled' : ''}>${escapeHtml(orderDraft.notes)}</textarea></label></div><label class="shop-order-consent"><input type="checkbox" name="consent" required${orderDraft.consent ? ' checked' : ''}${orderState === 'loading' ? ' disabled' : ''}><span>I understand this is a request. Stock, delivery and payment will be confirmed by Casa Hijama.</span></label><button class="button button-primary shop-order-submit" type="submit" disabled>${orderState === 'loading' ? 'Saving your request…' : pendingOrder ? 'Check original request first' : 'Send order request'} <span aria-hidden="true">↗</span></button><p class="shop-order-feedback" role="status" aria-live="polite">${!pendingOrder && orderState === 'error' ? escapeHtml(orderError) : ''}</p></form></section>`;

  const announce = message => { status.textContent = ''; requestAnimationFrame(() => { status.textContent = message; }); };
  const saveBag = () => { try { localStorage.setItem(bagKey, JSON.stringify(bag)); } catch { /* Bag still works for this visit. */ } };
  const count = () => Object.values(bag).reduce((total, quantity) => total + quantity, 0);
  const filterProducts = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const matching = products.filter(product => (category === 'all' || product.cat === category) &&
      (!shoppingNeed || product.shoppingGuidance?.some(match => match.intentId === shoppingNeed)) &&
      `${product.name} ${product.cat} ${product.desc}`.toLocaleLowerCase().includes(query));
    if (sort === 'low') matching.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    if (sort === 'high') matching.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
    if (sort === 'az') matching.sort((a, b) => a.name.localeCompare(b.name));
    return matching;
  };
  const card = (product, featured = false) => {
    const review = needsProductFactCheck(product);
    const explanation = shoppingNeed ? product.shoppingGuidance?.find(item => item.intentId === shoppingNeed)?.explanation : '';
    return `<article class="product-card${featured ? ' shop-feature-card' : ''}" style="--shop-index:${Math.min(7, products.indexOf(product))}"><div class="shop-card-stage"><button type="button" class="product-open" data-shop-open="${product.id}" aria-label="View ${escapeHtml(product.name)} details">${productStage(product, '', 'lazy', 'low')}</button><span class="shop-card-pill">${stockLabel(product)}</span><button type="button" class="shop-card-add" ${review ? `data-product-help="${product.id}" aria-label="Ask Casa Hijama to confirm ${escapeHtml(product.name)} details"` : `data-shop-add="${product.id}" aria-label="${unavailable(product) ? 'Currently unavailable: ' : 'Add to enquiry bag: '}${escapeHtml(product.name)}"${unavailable(product) ? ' disabled' : ''}`}>${review ? 'Ask Casa Hijama' : unavailable(product) ? 'Currently unavailable' : 'Add to enquiry bag'} <span aria-hidden="true">${review ? '↗' : unavailable(product) ? '×' : '+'}</span></button></div><div class="shop-card-info"><span class="product-category">${labels[product.cat] || 'Wellness'}</span><h3><button type="button" data-shop-open="${product.id}" aria-label="View ${escapeHtml(product.name)} details">${escapeHtml(product.name)}</button></h3><p>${escapeHtml(review ? 'The pack size and current price need confirmation from our team.' : product.desc)}</p>${explanation ? `<p class="shop-guidance-reason"><strong>Why Casa shows this:</strong> ${escapeHtml(explanation)}</p>` : ''}<div class="product-footer"><strong>${escapeHtml(review ? 'Ask for current details' : product.priceLabel)}</strong><span aria-hidden="true">↗</span></div></div></article>`;
  };
  const showroom = () => {
    const tones = ['sage', 'ivory', 'stone', 'mint'];
    const bands = categories.slice(1).map((item, index) => ({
      title: item.label, copy: item.description || `Explore ${item.label.toLowerCase()} in the Casa collection.`,
      tone: tones[index % tones.length], items: products.filter(product => product.cat === item.slug),
    })).filter(band => band.items.length);
    return bands.map((band, index) => {
      const [featured, ...others] = band.items;
      return `<section class="shop-showroom-band shop-showroom-band--${band.tone}" aria-labelledby="shop-band-title-${index}"><div class="shop-band-heading"><div><span class="eyebrow">THE CASA COLLECTION / ${String(index + 1).padStart(2, '0')}</span><h3 id="shop-band-title-${index}">${band.title}</h3><p>${band.copy}</p></div><span class="shop-band-count">${band.items.length} ${band.items.length === 1 ? 'PRODUCT' : 'PRODUCTS'}</span></div><div class="shop-band-layout">${card(featured, true)}${others.length ? `<div class="shop-band-shelf"><div class="shop-band-shelf-head"><span>MORE TO EXPLORE</span><div class="shop-band-arrows"><button type="button" data-shop-scroll="prev" aria-label="Scroll ${band.title} products left">←</button><button type="button" data-shop-scroll="next" aria-label="Scroll ${band.title} products right">→</button></div></div><div class="shop-band-rail" tabindex="0" role="region" aria-label="${band.title} more products">${others.map(product => card(product)).join('')}</div></div>` : ''}</div></section>`;
    }).join('');
  };
  const renderProducts = () => {
    if (!catalogReady) { document.querySelector('.result-count').textContent = catalogError ? 'Current products could not be loaded.' : 'Loading the current collection…'; document.querySelector('.shop-empty').hidden = true; return; }
    const matching = filterProducts();
    const curated = !shoppingNeed && category === 'all' && !search.value.trim() && sort === 'default';
    grid.classList.toggle('has-showroom', curated);
    grid.classList.toggle('has-single-result', !curated && matching.length === 1);
    grid.innerHTML = curated ? showroom() : matching.map(product => card(product)).join('');
    document.querySelector('.result-count').textContent = `${matching.length} ${matching.length === 1 ? 'product' : 'products'} ${search.value.trim() || category !== 'all' || shoppingNeed ? 'found' : 'in the collection'}`;
    const empty = document.querySelector('.shop-empty');
    empty.hidden = matching.length !== 0;
    const noCatalogue = products.length === 0;
    empty.querySelector('h3').textContent = noCatalogue ? 'The collection is being updated.' : 'No products found.';
    empty.querySelector('p').textContent = noCatalogue ? 'Ask Casa Hijama about current products while the collection is refreshed.' : shoppingNeed ? 'No currently available products match this need, category and search. Clear the need, clear all filters, or ask Casa Hijama.' : 'Try a different search or return to the full collection.';
    empty.querySelector('.shop-reset').hidden = noCatalogue;
    empty.querySelector('.shop-empty-contact').hidden = !noCatalogue && !shoppingNeed;
    document.querySelector('.shop-clear').hidden = !search.value.trim() && category === 'all' && !shoppingNeed;
    document.querySelector('.shop-clear-need').hidden = !shoppingNeed;
  };
  const bagEntries = () => Object.entries(bag).map(([id, quantity]) => ({ product: products.find(product => product.id === Number(id)) || { id: Number(id), name: bagNames.get(Number(id)) || `Product #${id}`, desc: 'This item is no longer in the current collection. You can remove it from your bag.', priceLabel: 'Availability to confirm', stockStatus: 'unavailable', stockQuantity: 0, missing: true }, quantity }));
  const renderBag = () => {
    expirePendingOrder();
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
      body.innerHTML = `<div class="shop-order-complete"><span class="eyebrow">REQUEST RECEIVED</span><h3>We have your order request.</h3><p>Reference <strong>${escapeHtml(completedOrder.reference)}</strong>. The Casa Hijama team will confirm stock, delivery and the amount before payment.</p><a class="button button-primary shop-whatsapp" href="${escapeHtml(completedOrder.whatsappUrl || whatsappFallback(completedOrder.entries))}" target="_blank" rel="noopener">Continue on WhatsApp <span aria-hidden="true">↗</span></a>${completedOrder.privateStatusUrl ? `<a class="shop-payment-link" href="${escapeHtml(completedOrder.privateStatusUrl)}">Save your private order status link ↗</a><p>Keep this link private. It lets you return to the request and any final quote Casa Hijama sends.</p>` : ''}${completedOrder.testCheckoutAccessToken ? `<a class="shop-payment-link" href="/order-payment?reference=${encodeURIComponent(completedOrder.reference)}&amp;access=${encodeURIComponent(completedOrder.testCheckoutAccessToken)}">View test checkout status ↗</a><p>Test checkout may appear only after the team confirms a fully priced collection order.</p>` : ''}<p>Your order is not paid or confirmed yet. If WhatsApp does not open, use the link above again.</p>${itemCount ? `<button class="shop-view-current-bag" type="button">View your current bag (${itemCount}) ↗</button><p>Items changed after your earlier request remain in your bag. Sending them starts a separate request.</p>` : ''}</div>`;
      footer.innerHTML = '';
      return;
    }
    if (!entries.length) {
      body.innerHTML = `${recoveryPanel()}<div class="shop-bag-empty"><span aria-hidden="true">◒</span><h3>Begin with curiosity.</h3><p>Your bag is empty. Explore the collection and save products you would like to ask us about.</p><button type="button" class="button button-primary shop-continue">Explore products <span aria-hidden="true">↗</span></button></div>`;
      footer.innerHTML = pendingOrder || pendingExpired ? recoveryFooter() : '';
      return;
    }
    const selectedIds = new Set(entries.map(({ product }) => product.id));
    const related = [heroProduct, products.find(product => product.id === 24), products.find(product => product.id === 27)].filter(product => product && !selectedIds.has(product.id) && !needsProductFactCheck(product)).slice(0, 2);
    body.innerHTML = recoveryPanel() + entries.map(({ product, quantity }) => `<article class="shop-bag-item">${product.missing ? '<div class="shop-bag-stage shop-bag-unavailable-art" aria-hidden="true">○</div>' : productStage(product, 'shop-bag-stage')}<div><span class="product-category">${product.missing ? 'CURRENTLY UNAVAILABLE' : labels[product.cat] || 'Wellness'}</span><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.desc)}</p><strong>${escapeHtml(product.priceLabel)}</strong><div class="shop-bag-actions"><div class="shop-qty"><button type="button" data-shop-qty="${product.id}" data-direction="-1" aria-label="Remove one ${escapeHtml(product.name)}">−</button><span aria-label="Quantity ${quantity}">${quantity}</span><button type="button" data-shop-qty="${product.id}" data-direction="1" aria-label="Add one ${escapeHtml(product.name)}"${unavailable(product) ? ' disabled' : ''}>+</button></div><button type="button" class="shop-remove" data-shop-remove="${product.id}" aria-label="Remove ${escapeHtml(product.name)} from bag">Remove</button></div></div></article>`).join('') + (related.length ? `<section class="shop-related" aria-label="Explore more products"><h3>Explore more</h3><div class="shop-related-grid">${related.map(product => `<article>${productStage(product, 'shop-related-stage')}<div><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(product.priceLabel)}</span><button type="button" data-shop-add="${product.id}" aria-label="Add ${escapeHtml(product.name)} to enquiry bag">Add <span aria-hidden="true">+</span></button></div></article>`).join('')}</div></section>` : '') + orderForm();
    if (pendingOrder || pendingExpired) { footer.innerHTML = recoveryFooter(); return; }
    const url = whatsappFallback(entries);
    footer.innerHTML = `<div class="shop-bag-total" role="status" aria-live="polite"><span>Checking current prices</span><strong>…</strong></div><p class="shop-quote-note">The team confirms stock, final prices and delivery costs before payment.</p><a class="shop-order-jump" href="#shop-order-title">Continue to order request ↓</a><a class="shop-fallback-link" href="${url}" target="_blank" rel="noopener">Prefer WhatsApp only? Send an enquiry ↗</a>`;
    if (entries.some(({ product }) => unavailable(product) || needsProductFactCheck(product))) {
      footer.querySelector('.shop-bag-total span').textContent = 'Bag needs attention';
      footer.querySelector('.shop-bag-total strong').textContent = 'To confirm';
      footer.querySelector('.shop-quote-note').textContent = entries.some(({ product }) => needsProductFactCheck(product))
        ? 'A pack size needs checking. Remove that item before starting a new order request, or ask our team about it.'
        : 'An item is no longer available. Remove it before starting a new request. You can still check an earlier request above.';
      return;
    }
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
      if (submit && orderState !== 'loading' && !pendingOrder && !pendingExpired) submit.disabled = false;
    }).catch(error => {
      if (currentQuote !== quoteVersion) return;
      footer.querySelector('.shop-bag-total span').textContent = 'Live quote unavailable';
      footer.querySelector('.shop-bag-total strong').textContent = 'To confirm';
      footer.querySelector('.shop-quote-note').textContent = error?.status === 409 || error?.status === 400 ? `${error.message || 'An item needs attention.'} Adjust your bag or ask our team on WhatsApp.` : 'We cannot verify current prices right now. Your request is an enquiry; the team will confirm stock, final prices and delivery before payment.';
      const feedback = body.querySelector('.shop-order-feedback');
      if (feedback && !pendingOrder && !pendingExpired && orderState !== 'error') feedback.textContent = 'Online request unavailable. Use the WhatsApp enquiry link below.';
    });
  };
  const add = id => {
    if (orderState === 'loading') { announce('Please wait while we check your request.'); return; }
    const product = products.find(item => item.id === Number(id));
    if (!product) return;
    if (needsProductFactCheck(product)) { announce(`Please ask Casa Hijama to confirm the pack size of ${product.name}.`); openProductEnquiry(product.name); return; }
    if (unavailable(product)) { announce(`${product.name} is currently unavailable.`); return; }
    if ((bag[id] || 0) >= maxQuantity(product)) { announce(`Only ${maxQuantity(product)} ${product.name} available. Your bag already has that quantity.`); return; }
    invalidateOrder();
    bag[id] = Math.min(maxQuantity(product), (bag[id] || 0) + 1);
    saveBag(); renderBag(); announce(`${product.name} added to your enquiry bag. ${count()} ${count() === 1 ? 'item' : 'items'} total.`);
    document.querySelector('.shop-bag-trigger').classList.remove('shop-bag-pop');
    requestAnimationFrame(() => document.querySelector('.shop-bag-trigger').classList.add('shop-bag-pop'));
  };
  const openProduct = (id, trigger) => {
    const product = products.find(item => item.id === Number(id));
    if (!product) return;
    focusReturn = trigger;
    const review = needsProductFactCheck(product);
    productDialog.querySelector('.modal-content').innerHTML = `<div class="modal-image" data-gallery-product="${product.id}">${productGallery(product)}</div><div class="modal-text"><span class="eyebrow">${labels[product.cat] || 'Wellness'} / THE WELLNESS EDIT</span><h2>${escapeHtml(product.name)}</h2><p>${escapeHtml(review ? 'Casa Hijama is checking the pack size of this product. Please ask the team to confirm the current pack and price before ordering.' : product.desc)}</p>${shoppingNeed && product.shoppingGuidance?.some(item => item.intentId === shoppingNeed) ? `<p class="shop-guidance-reason"><strong>Why Casa shows this:</strong> ${escapeHtml(product.shoppingGuidance.find(item => item.intentId === shoppingNeed).explanation)}</p>` : ''}<div class="shop-detail-bottom"><strong>${escapeHtml(review ? 'Ask for current details' : product.priceLabel)}</strong><p>${stockNote(product)}</p>${review ? `<p>The team can confirm the exact product with you.</p><button class="button button-primary" type="button" data-product-help="${product.id}">Ask Casa Hijama about this pack <span aria-hidden="true">↗</span></button>` : `<button class="button button-primary" type="button" data-shop-add="${product.id}"${unavailable(product) ? ' disabled' : ''}>${unavailable(product) ? 'Currently unavailable' : 'Add to enquiry bag'} <span aria-hidden="true">${unavailable(product) ? '×' : '+'}</span></button>`}<button class="shop-detail-bag" type="button">View enquiry bag <span aria-hidden="true">↗</span></button>${review ? '' : `<button class="shop-detail-help" type="button" data-product-help="${product.id}">Ask the team about this product ↗</button>`}</div></div>`;
    productDialog.showModal();
  };
  const openBag = trigger => {
    focusReturn = trigger;
    if (productDialog.open) productDialog.close();
    renderBag(); bagDialog.showModal();
    if (pendingOrder || pendingExpired) bagDialog.querySelector('.shop-bag-body').scrollTop = 0;
  };
  const reset = () => {
    category = 'all'; sort = 'default'; shoppingNeed = null; search.value = '';
    document.querySelector('#sort-products').value = 'default';
    document.querySelectorAll('.filter').forEach(button => { const active = button.dataset.category === 'all'; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
    renderShoppingNeeds(); renderProducts(); search.focus();
  };

  const renderShoppingNeeds = () => {
    const wrap = document.querySelector('.shop-need');
    wrap.hidden = shoppingIntents.length === 0;
    wrap.querySelector('.shop-need-options').innerHTML = shoppingIntents.map(item => `<button type="button" class="shop-need-option" data-shopping-need="${item.id}" aria-pressed="${shoppingNeed === item.id}" title="${escapeHtml(item.intro)}">${escapeHtml(item.label)}</button>`).join('');
  };
  document.querySelector('.shop-need-options').addEventListener('click', event => {
    const button = event.target.closest('[data-shopping-need]');
    if (!button) return;
    shoppingNeed = Number(button.dataset.shoppingNeed);
    renderShoppingNeeds(); renderProducts();
  });
  document.querySelector('.shop-clear-need').addEventListener('click', () => {
    shoppingNeed = null; renderShoppingNeeds(); renderProducts();
    document.querySelector('.shop-need-title').scrollIntoView({ block: 'nearest' });
  });

  const renderFilters = () => {
    document.querySelector('.filters').innerHTML = categories.map(item => `<button type="button" data-category="${escapeHtml(item.slug)}" class="filter ${category === item.slug ? 'active' : ''}" aria-pressed="${category === item.slug}">${escapeHtml(item.label)}</button>`).join('');
  };
  document.querySelector('.filters').addEventListener('click', event => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    category = button.dataset.category;
    document.querySelectorAll('.filter').forEach(item => { const active = item === button; item.classList.toggle('active', active); item.setAttribute('aria-pressed', String(active)); });
    renderProducts();
  });
  search.addEventListener('input', renderProducts);
  document.querySelector('#sort-products').addEventListener('change', event => { sort = event.target.value; renderProducts(); });
  document.querySelector('.shop-clear').addEventListener('click', reset);
  document.querySelector('.shop-reset').addEventListener('click', reset);
  const openProductEnquiry = (productName = '') => document.querySelector('.enquiry-fab')?.dispatchEvent(new CustomEvent('casa:open-product-enquiry', { detail: { productName, shoppingNeedLabel: shoppingIntents.find(item => item.id === shoppingNeed)?.label || '' } }));
  document.querySelector('.shop-empty-contact').addEventListener('click', () => openProductEnquiry());
  document.addEventListener('keydown', event => { if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && !productDialog.open && !bagDialog.open) { event.preventDefault(); search.focus(); } });
  document.querySelector('.shop-page').addEventListener('click', event => {
    const help = event.target.closest('[data-product-help]');
    if (help) { openProductEnquiry(products.find(item => item.id === Number(help.dataset.productHelp))?.name || ''); return; }
    const scrollButton = event.target.closest('[data-shop-scroll]');
    if (scrollButton) { const rail = scrollButton.closest('.shop-band-shelf').querySelector('.shop-band-rail'); rail.scrollBy({ left: (scrollButton.dataset.shopScroll === 'next' ? 1 : -1) * Math.max(rail.clientWidth * .75, 220), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); return; }
    const addButton = event.target.closest('[data-shop-add]');
    if (addButton) { add(addButton.dataset.shopAdd); return; }
    const openButton = event.target.closest('[data-shop-open]');
    if (openButton) openProduct(openButton.dataset.shopOpen, openButton);
  });
  document.querySelector('.shop-bag-trigger').addEventListener('click', event => openBag(event.currentTarget));
  productDialog.addEventListener('click', event => {
    const help = event.target.closest('[data-product-help]');
    if (help) { productDialog.close(); openProductEnquiry(products.find(item => item.id === Number(help.dataset.productHelp))?.name || ''); return; }
    const addButton = event.target.closest('[data-shop-add]');
    if (addButton) { add(addButton.dataset.shopAdd); productDialog.close(); openBag(document.querySelector('.shop-bag-trigger')); return; }
    if (event.target.closest('.modal-close')) productDialog.close();
    const chosen = event.target.closest('[data-gallery-photo], [data-gallery-step]');
    if (chosen) {
      const frame = chosen.closest('[data-gallery-product]');
      const product = products.find(item => item.id === Number(frame.dataset.galleryProduct));
      const photos = productPhotos(product);
      const thumbs = [...frame.querySelectorAll('[data-gallery-photo]')];
      const shown = thumbs.findIndex(button => button.getAttribute('aria-pressed') === 'true');
      const index = chosen.dataset.galleryPhoto === undefined ? (shown + Number(chosen.dataset.galleryStep) + photos.length) % photos.length : Number(chosen.dataset.galleryPhoto);
      frame.querySelector('.shop-gallery-stage').innerHTML = photoStage(product, photos[index]);
      frame.querySelector('.shop-gallery-place').textContent = `Photo ${index + 1} of ${photos.length}`;
      thumbs.forEach((button, place) => button.setAttribute('aria-pressed', String(place === index)));
      return;
    }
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
    if (event.target.matches('.shop-duplicate-ack')) {
      bagDialog.querySelector('.shop-start-new').disabled = !event.target.checked || orderState === 'loading';
      return;
    }
    const field = event.target.closest('.shop-order-form [name]');
    if (!field) return;
    orderDraft[field.name] = field.type === 'checkbox' ? field.checked : field.value;
    if (field.name === 'method') {
      bagDialog.querySelector('.shop-delivery-address').hidden = field.value !== 'delivery';
      bagDialog.querySelector('textarea[name="address"]').required = field.value === 'delivery';
    }
  });
  const sendAttempt = async attempt => {
    if (orderState === 'loading') return;
    orderState = 'loading'; orderError = '';
    renderBag();
    announce('Checking your order request.');
    try {
      const response = await fetch('/api/orders/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(attempt.payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const code = result?.error?.code;
        const definite = response.status === 400 && code === 'INVALID_INPUT';
        const mismatch = response.status === 409 && code === 'REQUEST_ID_REUSED';
        if (definite || mismatch) {
          orderState = 'error';
          orderError = mismatch
            ? 'This request could not be recovered. Contact Casa Hijama to check it before starting another request.'
            : `${result?.error?.message || 'Please review your request.'} This request was not saved. Update your details or bag and try again.`;
          if (definite) clearPendingOrder();
          renderBag(); announce(orderError);
          bagDialog.querySelector('.shop-order-feedback, .shop-recovery-message')?.scrollIntoView({ block: 'nearest' });
          return;
        }
        throw new Error('The order service did not confirm whether your request was saved.');
      }
      if (typeof result?.data?.reference !== 'string' || !/^CHO-\d{6,}$/.test(result.data.reference)) throw new Error('The order service did not return a valid saved reference.');
      const providedUrl = String(result.data.whatsappUrl || '');
      const attemptEntries = attempt.payload.items.map(({ id, quantity }) => ({ product: products.find(product => product.id === Number(id)) || { id, name: `Product ${id}`, price: null }, quantity }));
      completedOrder = { reference: result.data.reference, whatsappUrl: /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(providedUrl) ? providedUrl : whatsappFallback(attemptEntries, { name: attempt.payload.customer.name, phone: attempt.payload.customer.phone, method: attempt.payload.fulfillment.method }), privateStatusUrl: privateStatusLink(result.data.privateStatusPath, result.data.reference, attempt.payload.statusSecret), testCheckoutAccessToken: typeof result.data.testCheckoutAccessToken === 'string' ? result.data.testCheckoutAccessToken : '', entries: attemptEntries };
      if (sameBagAsAttempt(attempt)) { bag = {}; saveBag(); }
      clearPendingOrder(); clearExpiredMarker(); orderState = 'idle'; orderError = '';
      renderBag();
      bagDialog.querySelector('.shop-bag-body').scrollTop = 0;
      announce(`Order request ${result.data.reference} saved. Continue on WhatsApp to speak with Casa Hijama.`);
    } catch {
      orderState = 'uncertain';
      orderError = 'We cannot tell whether your request was saved. Check the original request using the button below. Do not send another until you have checked with Casa Hijama.';
      renderBag(); announce(orderError);
      bagDialog.querySelector('.shop-order-retry')?.focus({ preventScroll: true });
      bagDialog.querySelector('.shop-order-recovery')?.scrollIntoView({ block: 'nearest' });
    }
  };
  bagDialog.addEventListener('submit', async event => {
    if (!event.target.matches('.shop-order-form')) return;
    event.preventDefault();
    expirePendingOrder();
    if (pendingExpired) renderBag();
    if (pendingOrder || pendingExpired || orderState === 'loading') return;
    if (!quoteReady) { announce('Your bag is still checking current prices and availability. Please try again in a moment.'); return; }
    const form = event.target;
    if (!form.reportValidity()) return;
    const entries = bagEntries();
    if (!entries.length) return;
    const fields = new FormData(form);
    orderDraft = {
      name: String(fields.get('name') || '').trim(), phone: String(fields.get('phone') || '').trim(),
      email: String(fields.get('email') || '').trim(), method: String(fields.get('method') || 'collection'),
      address: String(fields.get('address') || '').trim(), notes: String(fields.get('notes') || '').trim(), consent: fields.get('consent') === 'on',
    };
    const payload = { requestId: crypto.randomUUID(), statusSecret: newPrivateStatusSecret(), customer: { name: orderDraft.name, phone: orderDraft.phone, email: orderDraft.email }, fulfillment: { method: orderDraft.method, address: orderDraft.address }, items: entries.map(({ product, quantity }) => ({ id: product.id, quantity })), notes: orderDraft.notes, consent: true };
    const displayItems = entries.map(({ product, quantity }) => ({ id: product.id, name: product.name, quantity }));
    displayItems.forEach(item => bagNames.set(item.id, item.name));
    const attempt = { version: 1, createdAt: Date.now(), payload, displayItems };
    savePendingOrder(attempt);
    await sendAttempt(attempt);
  });
  bagDialog.addEventListener('click', event => {
    if (event.target.closest('.shop-bag-close') || event.target === bagDialog) { bagDialog.close(); return; }
    if (event.target.closest('.shop-view-current-bag')) { completedOrder = null; renderBag(); bagDialog.querySelector('.shop-bag-body').scrollTop = 0; announce('Your current bag is ready to review. Sending it starts a separate request.'); return; }
    if (event.target.closest('.shop-order-retry, .shop-footer-retry')) {
      expirePendingOrder();
      if (!pendingOrder) { renderBag(); announce('The one-hour retry window has ended. Contact Casa Hijama to check your earlier request.'); return; }
      if (orderState !== 'loading') sendAttempt(pendingOrder);
      return;
    }
    if (event.target.closest('.shop-start-new')) {
      if (orderState === 'loading' || !event.target.closest('.shop-order-recovery')?.querySelector('.shop-duplicate-ack')?.checked) return;
      clearPendingOrder(); clearExpiredMarker(); orderState = 'idle'; orderError = '';
      renderBag(); announce('You can send a separate request. The earlier request may still exist.');
      bagDialog.querySelector('.shop-order-form input[name=name]')?.focus();
      return;
    }
    if (event.target.closest('.shop-order-jump')) { event.preventDefault(); bagDialog.querySelector('.shop-order-section')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); bagDialog.querySelector('.shop-order-form input[name=name]')?.focus({ preventScroll: true }); return; }
    if (event.target.closest('.shop-continue')) { bagDialog.close(); document.querySelector('#shop-discover').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); search.focus({ preventScroll: true }); return; }
    const relatedAdd = event.target.closest('[data-shop-add]');
    if (relatedAdd) { add(relatedAdd.dataset.shopAdd); bagDialog.querySelector('.shop-bag-close').focus(); return; }
    const remove = event.target.closest('[data-shop-remove]');
    if (remove) { if (orderState === 'loading') return; const name = products.find(product => product.id === Number(remove.dataset.shopRemove))?.name; invalidateOrder(); delete bag[remove.dataset.shopRemove]; saveBag(); renderBag(); bagDialog.querySelector('.shop-bag-close').focus(); announce(`${name} removed from your enquiry bag.`); return; }
    const quantity = event.target.closest('[data-shop-qty]');
    if (quantity) { if (orderState === 'loading') return; const id = quantity.dataset.shopQty; const direction = quantity.dataset.direction; const product = products.find(item => item.id === Number(id)); if (!product) return; const limit = maxQuantity(product); if (Number(direction) > 0 && (bag[id] || 0) >= limit) { announce(`Only ${limit} ${product.name} available. Your bag already has that quantity.`); return; } invalidateOrder(); bag[id] = Math.min(limit, (bag[id] || 0) + Number(direction)); if (bag[id] <= 0) delete bag[id]; saveBag(); renderBag(); (bag[id] ? bagDialog.querySelector(`[data-shop-qty="${id}"][data-direction="${direction}"]`) : bagDialog.querySelector('.shop-bag-close'))?.focus(); announce(`Enquiry bag updated. ${count()} ${count() === 1 ? 'item' : 'items'} total.`); }
  });
  productDialog.addEventListener('close', () => { if (focusReturn?.isConnected && !bagDialog.open) focusReturn.focus(); });
  bagDialog.addEventListener('close', () => {
    if (focusReturn?.isConnected && getComputedStyle(focusReturn).visibility !== 'hidden') { focusReturn.focus(); return; }
    const title = catalogIntro.querySelector('h2');
    title.tabIndex = -1;
    title.focus();
  });
  refreshBagLinks = renderBag;
  let catalogLoading = false;
  const loadCatalog = async () => {
    if (catalogLoading) return;
    catalogLoading = true;
    catalogReady = false;
    catalogError = false;
    document.querySelector('.shop-need').hidden = true;
    grid.innerHTML = '';
    document.querySelector('.shop-spotlight').hidden = true;
    document.querySelector('.shop-load-error').hidden = true;
    document.querySelectorAll('.catalog-stat > span').forEach(stat => { stat.textContent = '—'; });
    renderProducts();
    try {
    const response = await fetch('/api/catalog', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!response.ok) throw new Error('Catalog service unavailable');
    const result = await response.json();
    if (!Array.isArray(result.data?.products)) throw new Error('Invalid catalog data');
    products = result.data.products.map(product => ({ ...product, id: Number(product.id), price: product.price == null ? null : Number(product.price) }));
    shoppingIntents = Array.isArray(result.data.shoppingIntents) ? result.data.shoppingIntents.filter(item => item.active && Number.isInteger(Number(item.id))) : [];
    if (!shoppingIntents.some(item => item.id === shoppingNeed)) shoppingNeed = null;
    renderShoppingNeeds();
    const savedCategories = Array.isArray(result.data.categories)
      ? result.data.categories.filter(item => item?.active && typeof item.slug === 'string' && typeof item.label === 'string')
      : [...new Set(products.map(item => item.cat).filter(Boolean))].map(slug => ({ slug, label: slug[0].toUpperCase() + slug.slice(1), description: '' }));
    categories = [{ slug: 'all', label: 'All products', description: '' }, ...savedCategories];
    labels = Object.fromEntries(categories.map(item => [item.slug, item.label]));
    if (!categories.some(item => item.slug === category)) category = 'all';
    renderFilters();
    catalogReady = true;
    catalogError = false;
    const stats = document.querySelectorAll('.catalog-stat > span');
    if (stats[0]) stats[0].innerHTML = `${products.length} <small>CURATED PRODUCTS</small>`;
    if (stats[1]) stats[1].innerHTML = `${new Set(products.map(product => product.cat).filter(Boolean)).size} <small>COLLECTIONS</small>`;
    heroProduct = selectSpotlightProduct(products);
    const spotlight = document.querySelector('.shop-spotlight');
    if (spotlight) {
      spotlight.hidden = !heroProduct;
      if (heroProduct) {
        const reveal = spotlight.querySelector('.shop-spotlight-grid');
        reveal.classList.add('reveal');
        if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) reveal.classList.add('in-view');
        else new IntersectionObserver((entries, observer) => {
          if (entries.some(entry => entry.isIntersecting)) { reveal.classList.add('in-view'); observer.disconnect(); }
        }, { threshold: .12 }).observe(reveal);
        spotlight.querySelector('.shop-spotlight-copy p').textContent = `Meet ${heroProduct.name}. Explore the product, then keep it in your bag while you discover the rest.`;
        const copyAction = spotlight.querySelector('.shop-open-feature');
        copyAction.dataset.shopOpen = String(heroProduct.id);
        copyAction.innerHTML = `Explore ${escapeHtml(heroProduct.name)} <span aria-hidden="true">↗</span>`;
        const visualAction = spotlight.querySelector('.shop-spotlight-visual');
        visualAction.dataset.shopOpen = String(heroProduct.id);
        visualAction.setAttribute('aria-label', `View ${heroProduct.name} details`);
        spotlight.querySelector('.shop-spotlight-caption strong').textContent = heroProduct.name;
        spotlight.querySelector('.shop-spotlight-caption span').textContent = `${heroProduct.priceLabel} · Explore ↗`;
        spotlight.querySelector('.shop-spotlight-stage')?.remove();
        spotlight.querySelector('.shop-spotlight-orbit').insertAdjacentHTML('afterend', productStage(heroProduct, 'shop-spotlight-stage', 'lazy', 'low'));
      }
    }
    if (!pendingOrder && !pendingExpired) bag = Object.fromEntries(Object.entries(bag).map(([id, quantity]) => {
      const product = products.find(item => item.id === Number(id));
      return product && !unavailable(product) ? [id, Math.min(quantity, maxQuantity(product))] : [id, 0];
    }).filter(([, quantity]) => quantity > 0));
    saveBag(); renderProducts(); renderBag();
    const requestedProduct = Number(new URLSearchParams(window.location.search).get('product'));
    if (requestedProduct && products.some(product => product.id === requestedProduct)) {
      const trigger = grid.querySelector(`[data-shop-open="${requestedProduct}"]`);
      if (trigger) { trigger.scrollIntoView({ block: 'center' }); openProduct(requestedProduct, trigger); }
    }
    } catch {
    products = [];
    catalogError = true;
    grid.innerHTML = '';
    document.querySelector('.result-count').textContent = 'Current products could not be loaded.';
    document.querySelector('.shop-empty').hidden = true;
    document.querySelector('.shop-load-error').hidden = false;
    renderBag();
    } finally {
      catalogLoading = false;
    }
  };
  document.querySelector('.shop-load-retry').addEventListener('click', () => loadCatalog());
  document.querySelector('.shop-load-contact').addEventListener('click', () => openProductEnquiry());
  renderProducts(); renderBag();
  loadCatalog();
}
