import './admin.css';
import { mountContentEditor } from './content-editor.js';
import { mountOperations, operationsPage } from './admin-operations.js';

const sections = [
  ['dashboard', 'Overview', '◫'],
  ['orders', 'Orders', '◈'],
  ['enquiries', 'Enquiries', '✉'],
  ['body-checkins', 'Body check-ins', '◉'],
  ['bookings', 'Appointments', '◷'],
  ['notifications', 'Notifications', '✉'],
  ['products', 'Products', '▦'],
  ['availability', 'Booking setup', '◌'],
  ['content', 'Website content', '▤'],
  ['settings', 'Site settings', '⚙'],
  ['accounts', 'Team accounts', '♙'],
  ['operations', 'Records & activity', '≡'],
  ['security', 'My password', '◇'],
];

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const money = value => value == null ? 'Price to confirm' : `R${Number(value).toLocaleString('en-ZA')}`;
const dateTime = value => value ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' }) : '—';
const phoneLink = (phone, message) => `https://wa.me/${String(phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;

export function adminPage() {
  const superPortal = location.pathname.replace(/\/$/, '') === '/super-admin';
  return `<header class="admin-topbar"><a class="admin-brand" href="/" aria-label="Casa Hijama home"><span class="admin-brand-mark">CH<span>·</span></span><span>CASA HIJAMA<small>${superPortal ? 'SUPER ADMIN' : 'STUDIO MANAGEMENT'}</small></span></a><div class="admin-topbar-actions"><a href="/" class="admin-public-link">View website <span aria-hidden="true">↗</span></a><button class="theme-toggle admin-theme-toggle" type="button" aria-label="Switch theme">◐</button></div></header><main id="admin-root" class="admin-page"><div class="admin-loading" role="status"><span class="admin-loading-mark" aria-hidden="true">CH</span><p>Opening your workspace…</p></div></main>`;
}

export function initAdmin() {
  const root = document.querySelector('#admin-root');
  if (!root) return;
  const portalRole = location.pathname.replace(/\/$/, '') === '/super-admin' ? 'SUPER_ADMIN' : 'STAFF';
  const superPortal = portalRole === 'SUPER_ADMIN';
  const visibleSections = sections.filter(([id]) => !['accounts', 'operations'].includes(id) || superPortal);
  const state = { admin: null, csrfToken: '', view: 'dashboard', payload: {}, selectedProductId: null, rescheduledBookingId: null, closedDatesDraft: [], bootstrapAvailable: false, notice: '', noticeType: 'success' };
  let loadSequence = 0;

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.method && options.method !== 'GET' && state.csrfToken ? { 'X-CSRF-Token': state.csrfToken } : {}),
        ...options.headers,
      },
      ...options,
    });
    let body;
    try { body = await response.json(); } catch { body = {}; }
    if (!response.ok) {
      const error = new Error(body.error?.message || (response.status === 503 ? 'The CMS database is unavailable. Please try again shortly.' : `Request failed (${response.status}).`));
      error.status = response.status;
      error.code = body.error?.code;
      error.details = body.error?.details;
      throw error;
    }
    return body.data ?? body;
  }

  function notice(message, type = 'success') {
    state.notice = message;
    state.noticeType = type;
    const target = root.querySelector('.admin-feedback');
    if (target) {
      target.textContent = message;
      target.dataset.type = type;
      target.hidden = !message;
    }
  }

  function renderLogin(message = '') {
    root.innerHTML = `<section class="admin-login-wrap"><div class="admin-login-copy"><span class="admin-kicker">${superPortal ? 'CASA HIJAMA / SUPER ADMIN' : 'A PRIVATE SPACE FOR THE CASA TEAM'}</span><h1>${superPortal ? 'Lead with<br><em>clarity.</em>' : 'Care behind<br><em>the scenes.</em>'}</h1><p>${superPortal ? 'Manage team access and oversee the studio from one secure space.' : 'Manage your collection, appointment requests and everyday studio details in one place.'}</p><div class="admin-login-note"><span aria-hidden="true">✳</span><span>${superPortal ? 'This entrance is reserved for the owner or authorised Super Admin.' : 'Only authorised Casa Hijama staff can enter this workspace.'}</span></div></div><form class="admin-login-card" data-admin-form="login"><span class="admin-kicker">${superPortal ? 'SUPER ADMIN ACCESS' : 'STAFF ACCESS'}</span><h2>Sign in.</h2><p>Use your ${superPortal ? 'Super Admin' : 'staff'} account to continue.</p><label>Email address<input name="email" type="email" autocomplete="username" required placeholder="you@casahijema.com"></label><label>Password<span class="admin-password-wrap"><input name="password" type="password" autocomplete="current-password" required minlength="8" placeholder="Your password"><button type="button" data-admin-action="toggle-field" aria-label="Show password">Show</button></span></label><p class="admin-login-error" role="alert">${escapeHtml(message)}</p><button class="admin-primary" type="submit">Open ${superPortal ? 'Super Admin' : 'staff'} workspace <span aria-hidden="true">↗</span></button>${superPortal && state.bootstrapAvailable ? '<button type="button" class="admin-setup-link" data-admin-action="show-setup">Set up the first Super Admin →</button>' : ''}<a href="/" class="admin-back-link">← Return to website</a></form></section>`;
    root.querySelector('input[name=email]')?.focus({ preventScroll: true });
  }

  function renderSetup(message = '') {
    root.innerHTML = `<section class="admin-login-wrap"><div class="admin-login-copy"><span class="admin-kicker">FIRST TIME SETUP</span><h1>A calm place<br><em>to manage care.</em></h1><p>Create the first Super Admin account using the one-time setup code configured in GoDaddy hosting.</p><div class="admin-login-note"><span aria-hidden="true">✳</span><span>After the first account is created, this setup form closes automatically.</span></div></div><form class="admin-login-card" data-admin-form="bootstrap"><span class="admin-kicker">CASA HIJAMA SUPER ADMIN</span><h2>Create owner access.</h2><p>Choose the details you will use to sign in.</p><label>Your name<input name="displayName" autocomplete="name" required maxlength="100" placeholder="Your name"></label><label>Email address<input name="email" type="email" autocomplete="email" required placeholder="you@casahijema.com"></label><label>Password<span class="admin-password-wrap"><input name="password" type="password" autocomplete="new-password" required minlength="12" placeholder="At least 12 characters"><button type="button" data-admin-action="toggle-field" aria-label="Show password">Show</button></span></label><label>One-time setup code<span class="admin-password-wrap"><input name="setupToken" type="password" autocomplete="off" required placeholder="From GoDaddy hosting settings"><button type="button" data-admin-action="toggle-field" aria-label="Show setup code">Show</button></span></label><p class="admin-login-error" role="alert">${escapeHtml(message)}</p><button class="admin-primary" type="submit">Create Super Admin <span aria-hidden="true">↗</span></button><button type="button" class="admin-setup-link" data-admin-action="show-login">I already have an account</button></form></section>`;
    root.querySelector('input[name=displayName]')?.focus({ preventScroll: true });
  }

  async function showLogin(message = '') {
    loadSequence += 1;
    state.bootstrapAvailable = false;
    if (superPortal) {
      try { state.bootstrapAvailable = Boolean((await api('/api/admin/bootstrap-status')).available); }
      catch { state.bootstrapAvailable = false; }
    }
    renderLogin(message);
    if (message.startsWith('Password updated.')) root.querySelector('.admin-login-error')?.classList.add('admin-login-success');
  }

  function shell(content) {
    const name = state.admin?.displayName || state.admin?.email?.split('@')[0] || 'Casa team';
    root.innerHTML = `<div class="admin-shell"><aside class="admin-sidebar"><div class="admin-sidebar-heading"><span class="admin-kicker">${superPortal ? 'SUPER ADMIN' : 'THE CASA WORKSPACE'}</span><strong>${superPortal ? 'Studio control' : 'Studio overview'}</strong></div><nav aria-label="Admin sections">${visibleSections.map(([id, label, icon]) => `<button type="button" class="admin-nav-item${state.view === id ? ' is-current' : ''}" data-admin-view="${id}" ${state.view === id ? 'aria-current="page"' : ''}><span aria-hidden="true">${icon}</span>${label}</button>`).join('')}</nav><button type="button" class="admin-mobile-signout" data-admin-action="logout">Sign out ↗</button><div class="admin-sidebar-bottom"><span class="admin-avatar" aria-hidden="true">${escapeHtml(name.slice(0, 1).toUpperCase())}</span><span class="admin-person"><strong>${escapeHtml(name)}</strong><small>${superPortal ? 'Super Admin' : 'Casa Hijama team'}</small></span><button type="button" class="admin-signout" data-admin-action="logout">Sign out</button></div></aside><div class="admin-main"><div class="admin-main-top"><span class="admin-kicker">CASA HIJAMA / ${escapeHtml(visibleSections.find(([id]) => id === state.view)?.[1].toUpperCase() || 'WORKSPACE')}</span><span class="admin-today">${new Date().toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', weekday: 'long', day: 'numeric', month: 'long' })}</span></div><div class="admin-feedback" role="status" aria-live="polite" data-type="${state.noticeType}" ${state.notice ? '' : 'hidden'}>${escapeHtml(state.notice)}</div>${content}</div></div>`;
  }

  function empty(title, body) {
    return `<div class="admin-empty"><span aria-hidden="true">✳</span><h3>${title}</h3><p>${body}</p></div>`;
  }

  function openingHours(settings) {
    try { return typeof settings.opening_hours === 'string' ? JSON.parse(settings.opening_hours || '{}') : (settings.opening_hours || {}); }
    catch { return {}; }
  }

  function todayIso() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  function maxClosureDate(today) {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 60);
    return date.toISOString().slice(0, 10);
  }

  function emailWorkerHealth(status) {
    if (status?.loadError) return { ready: false, reason: `Could not verify the email worker: ${status.loadError}` };
    if (!status?.enabled) return { ready: false, reason: 'Email worker is off. Confirmation and reminder emails will not be sent.' };
    if (status.lastErrorCode) return { ready: false, reason: `Email worker reported ${status.lastErrorCode}. Review Notifications before opening live booking.` };
    if (status.late) return { ready: false, reason: 'Email jobs are running late. Review Notifications before opening live booking.' };
    const lastRun = String(status.lastRunAt || '');
    const utcRun = /(?:Z|[+-]\d\d:\d\d)$/.test(lastRun) ? lastRun : `${lastRun.replace(' ', 'T')}Z`;
    const age = Date.now() - new Date(utcRun).getTime();
    if (!Number.isFinite(age) || age > 5 * 60 * 1000) return { ready: false, reason: 'Email worker has not run recently. Confirm it is running before opening live booking.' };
    return { ready: true, reason: 'Email worker is running. Gateway acceptance does not prove inbox receipt.' };
  }

  function renderDashboard(data, settings, notifications) {
    const hasHours = Object.values(openingHours(settings)).some(windows => Array.isArray(windows) && windows.length);
    const configured = Boolean(settings.booking_enabled);
    const worker = emailWorkerHealth(notifications);
    const live = configured && worker.ready;
    const heading = live ? 'Live booking is open.' : configured ? 'Live booking is paused.' : 'Live booking is off.';
    const summary = live ? 'Visitors can request available slots within your saved hours.' : configured ? `Visitors cannot request online slots while booking email needs attention. ${worker.reason}` : hasHours ? 'Your hours are saved. Review treatments, therapists and closed dates, then switch on live requests when ready.' : 'No weekly hours are saved yet. Visitors can send their preferred date and time as an enquiry while you set up the calendar.';
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">GOOD TO SEE YOU</span><h1>Today at Casa.</h1><p>Everything your team needs to keep care moving.</p></div><a class="admin-soft-link" href="/" target="_blank" rel="noopener">View live website ↗</a></section><section class="admin-booking-state ${live ? 'is-live' : 'is-closed'}"><div><span class="admin-kicker">BOOKING SETUP</span><h2>${heading}</h2><p>${escapeHtml(summary)}</p></div><button type="button" class="admin-outline" data-admin-view="availability">Open Booking setup ↗</button></section><div class="admin-stat-grid"><button type="button" data-admin-view="orders" class="admin-stat-card"><span>ORDER REQUESTS</span><strong>${Number(data.pendingOrders || 0)}</strong><small>Waiting for your reply <b>↗</b></small></button><button type="button" data-admin-view="bookings" class="admin-stat-card admin-stat-card--sage"><span>APPOINTMENTS</span><strong>${Number(data.pendingBookings || 0)}</strong><small>Awaiting confirmation <b>↗</b></small></button><button type="button" data-admin-view="products" class="admin-stat-card admin-stat-card--warm"><span>LOW STOCK</span><strong>${Number(data.lowStock || 0)}</strong><small>Products to review <b>↗</b></small></button></div><section class="admin-next-card"><div><span class="admin-kicker">YOUR DAILY FLOW</span><h2>A considered rhythm.</h2><p>Review new requests, confirm the details with each client, then keep the collection and calendar current for the next visitor.</p></div><ol><li><span>01</span>Review orders and confirm stock</li><li><span>02</span>Approve appointment requests</li><li><span>03</span>Review Booking setup before opening live slots</li></ol></section>`);
  }

  function productForm(product) {
    const p = product || {};
    return `<form class="admin-edit-form" data-admin-form="product" data-id="${p.id ?? ''}"><div class="admin-form-head"><span class="admin-kicker">${p.id ? `PRODUCT ${p.id}` : 'NEW PRODUCT'}</span><h2>${p.id ? 'Edit product' : 'Add product'}</h2></div><label>Product name<input name="name" required maxlength="160" value="${escapeHtml(p.name)}"></label><div class="admin-form-row"><label>Category<select name="cat">${['supplements','oils','skincare','tablets','soaps','zamzam','equipment'].map(cat => `<option value="${cat}" ${p.cat === cat ? 'selected' : ''}>${cat[0].toUpperCase() + cat.slice(1)}</option>`).join('')}</select></label><label>Price (ZAR)<input name="price" type="number" min="0" step="0.01" value="${p.price ?? ''}" placeholder="Leave blank to confirm"></label></div><label>Short description<textarea name="desc" rows="4" maxlength="700">${escapeHtml(p.desc)}</textarea></label><label>Image path or URL<input name="image" value="${escapeHtml(p.image)}" placeholder="/assets/product-1.jpg"></label><div class="admin-form-row"><label>Stock status<select name="stockStatus"><option value="available" ${p.stockStatus === 'available' ? 'selected' : ''}>Available</option><option value="low" ${p.stockStatus === 'low' ? 'selected' : ''}>Low stock</option><option value="unavailable" ${p.stockStatus === 'unavailable' ? 'selected' : ''}>Unavailable</option></select></label><label>Quantity on hand<input name="stockQuantity" type="number" min="0" step="1" value="${p.stockQuantity ?? ''}" placeholder="Not tracked"></label></div><div class="admin-check-row"><label><input name="active" type="checkbox" ${p.active !== false ? 'checked' : ''}> Visible in shop</label><label><input name="featured" type="checkbox" ${p.featured ? 'checked' : ''}> Featured</label></div><button class="admin-primary" type="submit">Save product <span aria-hidden="true">↗</span></button></form>`;
  }

  function renderProducts(items) {
    const selected = items.find(item => item.id === state.selectedProductId) || items[0];
    state.selectedProductId = selected?.id ?? null;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">THE WELLNESS EDIT</span><h1>Your collection.</h1><p>Keep prices and product details accurate for every visitor.</p></div><button class="admin-outline" type="button" data-admin-action="new-product">+ Add product</button></section><div class="admin-split"><section class="admin-list-panel"><div class="admin-list-head"><strong>${items.length} products</strong><span>Choose an item to edit</span></div><div class="admin-product-list">${items.map(item => `<button type="button" class="admin-product-row${state.selectedProductId === item.id ? ' is-selected' : ''}" data-product-id="${item.id}"><span class="admin-product-thumb">${item.image ? `<img src="${escapeHtml(item.image)}" alt="">` : '✳'}</span><span class="admin-product-meta"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.cat)} · ${money(item.price)}</small></span><span class="admin-product-state ${item.active === false ? 'is-off' : ''}">${item.active === false ? 'Hidden' : item.stockStatus === 'out' ? 'Sold out' : 'Live'}</span></button>`).join('')}</div></section><section class="admin-detail-panel">${productForm(selected)}</section></div>`);
    root.querySelectorAll('.admin-product-row').forEach((row, index) => {
      const product = items[index];
      if (product?.active !== false && (product?.stockStatus === 'unavailable' || product?.availableQuantity === 0)) {
        row.querySelector('.admin-product-state').textContent = 'Sold out';
      }
    });
    const stockInput = root.querySelector('.admin-edit-form input[name="stockQuantity"]');
    if (stockInput && selected?.id) {
      const held = Number(selected.reservedQuantity || 0);
      const unheld = selected.stockQuantity == null ? 'Stock is otherwise not tracked' : `${Number(selected.availableQuantity || 0)} units not held`;
      const saleState = selected.active === false ? 'Hidden from the shop' : selected.stockStatus === 'unavailable' ? 'Marked unavailable in the shop' : selected.stockQuantity == null ? 'Confirm availability before accepting an order' : `${Number(selected.availableQuantity || 0)} available to new customers`;
      const summary = `${held} held for confirmed orders · ${unheld} · ${saleState}`;
      stockInput.insertAdjacentHTML('afterend', `<small class="admin-stock-note">${summary}</small>`);
    }
  }

  function statusOptions(current, options) {
    return options.map(([value, label]) => `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`).join('');
  }

  function renderOrders(items) {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">PRODUCT ORDERS</span><h1>Every request,<br><em>considered.</em></h1><p>Confirm stock, the final amount and collection or delivery with each client.</p></div><span class="admin-count-chip">${items.length} requests</span></section><div class="admin-record-list">${items.length ? items.map(order => `<article class="admin-record"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(order.reference || `Order #${order.id}`)}</span><h2>${escapeHtml(order.customerName || 'Customer')}</h2><p>${escapeHtml(order.customerPhone || '')} · ${dateTime(order.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((order.status || 'requested').toLowerCase())}">${escapeHtml(order.status || 'REQUESTED')}</span></div><div class="admin-record-summary"><span>${(order.items || []).map(item => `${escapeHtml(item.productName)} × ${Number(item.quantity) || 1}`).join(' · ') || 'Items to review'}</span><strong>${money(order.knownSubtotal)}${order.hasUnknownPrices ? ' + quote items' : ''}</strong></div><p class="admin-record-detail">${escapeHtml(order.fulfillmentMethod || 'Collection')}${order.deliveryAddress ? ` · ${escapeHtml(order.deliveryAddress)}` : ''}${order.notes ? ` · ${escapeHtml(order.notes)}` : ''}</p><form data-admin-form="order" data-id="${order.id}" class="admin-record-actions"><label>Status<select name="status">${statusOptions(order.status, [['REQUESTED','Requested'],['CONFIRMED','Confirmed'],['AWAITING_PAYMENT','Awaiting payment'],['PAID','Paid'],['FULFILLED','Fulfilled'],['CANCELLED','Cancelled']])}</select></label><label>Payment link<input name="paymentLink" type="url" value="${escapeHtml(order.paymentLink || '')}" placeholder="Add after confirming total"></label><button class="admin-outline" type="submit">Save</button><a class="admin-soft-link" href="${phoneLink(order.customerPhone, `Assalamu alaikum, this is Casa Hijama about your order ${order.reference || ''}.`)}" target="_blank" rel="noopener">WhatsApp ↗</a></form></article>`).join('') : empty('No order requests yet.', 'New requests from the shop will appear here for your team to review.')}</div>`);
    items.forEach(order => {
      if (!order.providerPayment) return;
      const form = root.querySelector(`form[data-admin-form="order"][data-id="${Number(order.id)}"]`);
      if (!form) return;
      const note = document.createElement('p');
      note.className = 'admin-record-detail';
      note.textContent = `Hosted test checkout: ${order.providerPayment.state.replaceAll('_', ' ').toLowerCase()} · ${money(order.providerPayment.amount)}${order.providerPayment.issue ? ` · Review: ${order.providerPayment.issue.replaceAll('_', ' ').toLowerCase()}` : ''}. Payment is verified by a signed provider notice; manual Paid and Cancelled are locked while checkout is active.`;
      form.before(note);
    });
    const allowed = { REQUESTED: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['AWAITING_PAYMENT', 'CANCELLED'], AWAITING_PAYMENT: ['PAID', 'CANCELLED'], PAID: ['FULFILLED'], FULFILLED: [], CANCELLED: [] };
    items.forEach(order => {
      const form = root.querySelector(`form[data-admin-form="order"][data-id="${Number(order.id)}"]`);
      if (!form) return;
      form.dataset.currentStatus = order.status;
      const select = form.elements.status;
      const activeHosted = ['CREATING', 'READY', 'EXPIRY_REVIEW'].includes(order.providerPayment?.state);
      [...select.options].forEach(option => { option.disabled = (option.value !== order.status && !allowed[order.status]?.includes(option.value)) || (option.value === 'PAID' && (activeHosted || order.hasUnknownPrices || order.fulfillmentMethod === 'delivery') && order.status !== 'PAID') || (option.value === 'CANCELLED' && activeHosted); });
      const evidence = document.createElement('div');
      evidence.className = 'admin-payment-evidence';
      evidence.innerHTML = `<p><strong>${money(order.knownSubtotal)} item subtotal.</strong> For collection, the recorded amount must match this total. Check the provider or bank before recording payment. This is a staff entry, not automatic payment verification.</p><label>Received through<select name="paymentMethod"><option value="">Choose method</option><option value="CARD_LINK">Card or payment link</option><option value="EFT">EFT</option><option value="CASH">Cash</option><option value="OTHER">Other</option></select></label><label>Amount received (ZAR)<input name="paymentAmount" type="number" min="0.01" max="9999999.99" step="0.01" placeholder="0.00"></label><label>Provider or bank reference<input name="paymentReference" maxlength="80" placeholder="Transaction reference"></label>`;
      form.querySelector('button[type="submit"]').before(evidence);
      const toggle = () => {
        const recording = select.value === 'PAID' && order.status !== 'PAID';
        evidence.hidden = !recording;
        evidence.querySelectorAll('select, input').forEach(field => { field.required = recording; });
      };
      select.addEventListener('change', toggle);
      toggle();
      if (['PAID', 'FULFILLED'].includes(order.status)) {
        const note = document.createElement('p');
        note.className = 'admin-payment-status-note';
        note.textContent = 'Payment status is staff-managed. Check the provider or bank before fulfilment.';
        form.before(note);
      }
      if (order.manualPayment) {
        const note = document.createElement('p');
        note.className = 'admin-payment-status-note';
        note.textContent = `Staff record: ${order.manualPayment.method} · ZAR ${order.manualPayment.amount} · ${order.manualPayment.reference} · ${dateTime(order.manualPayment.recordedAt)}. Gateway verification was not performed.`;
        form.before(note);
      }
      if (order.hasUnknownPrices) {
        const note = document.createElement('p');
        note.className = 'admin-payment-status-note';
        note.textContent = 'This order includes a price-on-request item. Paid status is unavailable until a final-price workflow is added.';
        form.before(note);
      }
      if (order.fulfillmentMethod === 'delivery') {
        const note = document.createElement('p');
        note.className = 'admin-payment-status-note';
        note.textContent = 'Delivery needs a final total that includes its charge. Paid status is unavailable until the delivery quote workflow is added.';
        form.before(note);
      }
    });
  }

  function renderEnquiries(items) {
    const categories = { consultation: 'Consultation', availability: 'Availability', products: 'Products', bookings: 'Bookings', other: 'Other' };
    const ordered = [...items].sort((a, b) => ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[a.status] ?? 3) - ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[b.status] ?? 3));
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">WHATSAPP ENQUIRIES</span><h1>Every conversation<br><em>starts somewhere.</em></h1><p>Review saved enquiries, follow up with each person, and mark progress. WhatsApp opens only when you choose it; no message is sent automatically.</p></div><span class="admin-count-chip">${items.length} enquiries</span></section><div class="admin-record-list">${ordered.length ? ordered.map(item => `<article class="admin-record admin-enquiry"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(item.reference || `Enquiry #${item.id}`)} · ${escapeHtml(categories[item.category] || item.category || 'General')}</span><h2>${escapeHtml(item.name || 'Visitor')}</h2><p>${escapeHtml(item.email || 'No email')}${item.phone ? ` · ${escapeHtml(item.phone)}` : ''} · ${dateTime(item.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((item.status || 'new').toLowerCase())}">${escapeHtml(item.status || 'NEW')}</span></div><p class="admin-enquiry-message">${escapeHtml(item.message || 'No additional message.')}</p><form data-admin-form="enquiry" data-id="${Number(item.id)}" class="admin-record-actions"><label>Follow-up status<select name="status" required>${statusOptions(item.status, [['NEW','New'],['CONTACTED','Contacted'],['RESOLVED','Resolved']])}</select></label><button class="admin-outline" type="submit">Save status</button>${item.phone ? `<a class="admin-soft-link" href="${escapeHtml(phoneLink(item.phone, `Assalamu alaikum, this is Casa Hijama about your enquiry ${item.reference || ''}.`))}" target="_blank" rel="noopener">Reply on WhatsApp ↗</a>` : ''}${item.email ? `<a class="admin-soft-link" href="mailto:${escapeHtml(item.email)}?subject=${encodeURIComponent(`Casa Hijama enquiry ${item.reference || ''}`)}">Reply by email ↗</a>` : ''}</form></article>`).join('') : empty('No enquiries yet.', 'Messages saved through the website will appear here for the Casa team.')}</div>`);
  }

  function notificationTime(value) {
    if (!value) return '—';
    const textValue = String(value);
    return dateTime(/(?:Z|[+-]\d\d:\d\d)$/.test(textValue) ? textValue : `${textValue.replace(' ', 'T')}Z`);
  }

  function renderNotifications(data) {
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];
    const health = emailWorkerHealth(data);
    const attention = jobs.filter(job => job.status === 'FAILED' || job.status === 'UNKNOWN');
    const lateShown = jobs.filter(job => {
      if (!['PENDING', 'FAILED'].includes(job.status) || !job.dueAt) return false;
      const due = String(job.dueAt);
      const utcDue = /(?:Z|[+-]\d\d:\d\d)$/.test(due) ? due : `${due.replace(' ', 'T')}Z`;
      return Date.now() - new Date(utcDue).getTime() > 5 * 60 * 1000;
    }).length;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">CASA EMAILS</span><h1>Notifications.</h1><p>See whether appointment and booking-enquiry emails were handed to the gateway and review failures before they are reissued.</p></div><button type="button" class="admin-outline" data-admin-view="availability">Booking setup ↗</button></section><section class="admin-worker-state ${health.ready ? 'is-ready' : 'is-warning'}"><div><span class="admin-kicker">EMAIL WORKER</span><h2>${health.ready ? 'Running' : 'Action needed'}</h2><p>${escapeHtml(health.reason)}</p><p>Last run: ${notificationTime(data.lastRunAt)}${data.oldestDueAgeSeconds != null ? ` · Oldest due job: ${Math.max(0, Math.round(Number(data.oldestDueAgeSeconds) / 60))} minutes` : ''}</p></div><span class="admin-status ${health.ready ? 'admin-status--confirmed' : 'admin-status--cancelled'}">${data.enabled ? 'ENABLED' : 'OFF'}</span></section><div class="admin-notification-summary"><strong>${attention.length}</strong><span>Failed or uncertain jobs in the latest ${jobs.length} shown</span></div><div class="admin-record-list">${jobs.length ? jobs.map(job => `<article class="admin-record admin-notification-record"><div class="admin-record-top"><div><span class="admin-reference">EMAIL JOB ${Number(job.id)} · ${escapeHtml(job.event || '')}</span><h2>${escapeHtml(job.recipientRole === 'STAFF' ? 'Casa team' : 'Visitor')} ${escapeHtml(job.event === 'REQUEST' ? 'request notice' : job.event === 'CONFIRM' ? 'confirmation' : job.event === 'ENQUIRY' ? 'booking enquiry notice' : 'reminder')}</h2><p>${escapeHtml(job.recipientEmail || '')} · Due ${notificationTime(job.dueAt)}</p></div><span class="admin-status admin-status--${escapeHtml(String(job.status || '').toLowerCase())}">${escapeHtml(job.status === 'ACCEPTED' ? 'GATEWAY ACCEPTED' : job.status || 'UNKNOWN')}</span></div><div class="admin-notification-meta"><span>Attempts: ${Number(job.attempts) || 0}</span>${job.lastErrorCode ? `<span>Issue: ${escapeHtml(job.lastErrorCode)}</span>` : ''}${job.gatewayMessageId ? `<span>Gateway ID: ${escapeHtml(job.gatewayMessageId)}</span>` : ''}</div>${job.event === 'ENQUIRY' ? '<button type="button" class="admin-soft-link" data-admin-view="enquiries">View enquiries ↗</button>' : `<button type="button" class="admin-soft-link admin-booking-detail-trigger" data-admin-action="view-notification-booking" data-id="${Number(job.bookingId)}">View linked appointment ↗</button>`}<div class="admin-notification-booking-detail" role="status"></div>${job.status === 'FAILED' || job.status === 'UNKNOWN' ? `<form class="admin-notification-reissue" data-admin-form="notification-reissue" data-id="${Number(job.id)}" data-status="${escapeHtml(job.status)}">${job.status === 'UNKNOWN' ? '<label><input type="checkbox" name="acknowledgeDuplicateRisk" required> This email may already have been accepted. I understand reissuing it may send a duplicate.</label>' : '<p>A definite failure can be reissued after reviewing the linked appointment.</p>'}<button type="submit" class="admin-outline">Reissue email</button><p class="admin-section-feedback" role="alert" hidden></p></form>` : ''}</article>`).join('') : empty('No booking emails yet.', 'Notification jobs will appear here after online appointment requests are saved.')}</div>`);
    root.querySelector('.admin-notification-summary')?.insertAdjacentHTML('beforeend', `<strong>${lateShown}</strong><span>Late due jobs in the latest ${jobs.length} shown</span>`);
    if (superPortal) {
      const testSends = Array.isArray(data.testSends) ? data.testSends : [];
      root.querySelector('.admin-notification-summary')?.insertAdjacentHTML('afterend', `<section class="admin-panel admin-email-test"><div class="admin-panel-heading"><span class="admin-kicker">SUPER ADMIN / CONTROLLED TEST</span><h2>Check the email path</h2><p>Send a real test email to the Casa inbox or an approved test address. The server checks the recipient allowlist. A gateway acceptance still needs an inbox check.</p></div><form data-admin-form="notification-test-send" class="admin-account-form"><label>Approved test recipient<input name="recipient" type="email" autocomplete="off" placeholder="casahijama.cpt@gmail.com" required></label><label class="admin-email-test-ack"><input name="acknowledgeExternalSend" type="checkbox" required> I understand this sends a real test email to the address above.</label><button class="admin-outline" type="submit">Send test email</button><p class="admin-section-feedback" role="alert" hidden></p></form><div class="admin-email-test-history"><strong>Recent test sends</strong>${testSends.length ? `<ul>${testSends.slice(0, 10).map(item => `<li><span>${escapeHtml(item.recipientEmail || '')} · ${notificationTime(item.createdAt)}</span><b>${escapeHtml(item.status === 'ACCEPTED' ? 'Gateway accepted' : item.status || 'UNKNOWN')}</b>${item.lastErrorCode ? `<small>${escapeHtml(item.lastErrorCode)}</small>` : ''}</li>`).join('')}</ul>` : '<p>No controlled test emails yet.</p>'}</div></section>`);
      const expiredReceipt = item => {
        const raw = String(item.receiptExpiresAt || '');
        const utc = /(?:Z|[+-]\d\d:\d\d)$/.test(raw) ? raw : `${raw.replace(' ', 'T')}Z`;
        return !raw || !Number.isFinite(Date.parse(utc)) || Date.parse(utc) <= Date.now();
      };
      const pendingProofs = testSends.filter(item => !item.receiptVerifiedAt && !expiredReceipt(item)).slice(0, 5);
      const expiredProofs = testSends.filter(item => !item.receiptVerifiedAt && expiredReceipt(item)).slice(0, 5);
      const verifiedProofs = testSends.filter(item => item.receiptVerifiedAt).slice(0, 5);
      root.querySelector('.admin-email-test-history')?.insertAdjacentHTML('beforeend', `<div class="admin-inbox-proofs"><h3>Inbox receipt</h3><p>Gateway acceptance does not prove delivery. Open the approved inbox and enter the code from the test email within 30 minutes. The code is sent only to the approved inbox; this screen cannot retrieve it for you.</p>${verifiedProofs.length ? `<ul>${verifiedProofs.map(item => `<li><strong>${escapeHtml(item.recipientEmail)}</strong> · Inbox verified ${notificationTime(item.receiptVerifiedAt)}</li>`).join('')}</ul>` : '<p>No inbox receipt verified yet.</p>'}${pendingProofs.map(item => `<form data-admin-form="notification-inbox-verify" data-id="${Number(item.id)}" class="admin-account-form"><label>Code for test #${Number(item.id)} sent to ${escapeHtml(item.recipientEmail)}<input name="code" inputmode="text" autocomplete="one-time-code" maxlength="12" pattern="[A-Fa-f0-9]{12}" placeholder="12-character code" required></label><button class="admin-outline" type="submit">Verify inbox receipt</button><p class="admin-section-feedback" role="alert" hidden></p></form>`).join('')}</div>`);
      if (expiredProofs.length) root.querySelector('.admin-inbox-proofs')?.insertAdjacentHTML('beforeend', `<p>${expiredProofs.length} test code${expiredProofs.length === 1 ? ' has' : 's have'} expired. Send a new controlled test email above to verify those inboxes.</p>`);
    }
  }

  function renderBodyCheckins(items) {
    const areas = { neck: 'Neck & shoulders', upper_back: 'Upper back', lower_back: 'Lower back' };
    const questions = [['duration', 'How long'], ['symptoms', 'What to discuss'], ['goal', 'Goal'], ['safety', 'Safety context']];
    const ordered = [...items].sort((a, b) => ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[a.status] ?? 3) - ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[b.status] ?? 3));
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">PRIVATE BODY CHECK-INS</span><h1>Listen before<br><em>the visit.</em></h1><p>These notes contain personal health context. Use them only to respond to the visitor about their enquiry, and let a clinician assess persistent or worsening symptoms.</p></div><span class="admin-count-chip">${items.length} check-ins</span></section><div class="admin-record-list">${ordered.length ? ordered.map(item => `<article class="admin-record admin-body-checkin"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(item.reference || `Check-in #${item.id}`)} · ${escapeHtml(areas[item.region] || item.region || 'Body area')}</span><h2>${escapeHtml(`${item.firstName || ''} ${item.surname || ''}`.trim() || 'Visitor')}</h2><p>${escapeHtml(item.email || '')} · ${escapeHtml(item.phone || '')} · ${dateTime(item.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((item.status || 'NEW').toLowerCase())}">${escapeHtml(item.status || 'NEW')}</span></div><dl class="admin-checkin-answers">${questions.map(([key, label]) => `<div><dt>${label}</dt><dd>${escapeHtml(item.answers?.[key] || 'Not provided')}</dd></div>`).join('')}</dl><form data-admin-form="body-checkin" data-id="${Number(item.id)}" class="admin-record-actions"><label>Follow-up status<select name="status" required>${statusOptions(item.status, [['NEW','New'],['CONTACTED','Contacted'],['RESOLVED','Resolved']])}</select></label><button class="admin-outline" type="submit">Save status</button><a class="admin-soft-link" href="${escapeHtml(phoneLink(item.phone, `Assalamu alaikum, this is Casa Hijama about your check-in ${item.reference || ''}. Please let us know a good time to talk.`))}" target="_blank" rel="noopener">Contact on WhatsApp ↗</a></form></article>`).join('') : empty('No body check-ins yet.', 'Visitors who send their body-area notes will appear here for follow-up.')}</div>`);
  }

  function bookingMessage(booking) {
    const appointment = `${booking.serviceName || 'your treatment'} on ${booking.date || 'the agreed date'} at ${booking.time || 'the agreed time'}`;
    const reference = booking.reference ? ` (${booking.reference})` : '';
    if (booking.status === 'CONFIRMED') return `Assalamu alaikum, this is Casa Hijama. Your appointment${reference} for ${appointment} is confirmed. Please reply if you have any questions.`;
    if (booking.status === 'REJECTED' || booking.status === 'CANCELLED') return `Assalamu alaikum, this is Casa Hijama about your appointment request${reference} for ${appointment}. We are unable to keep this booking. Please reply so we can discuss another time.`;
    return `Assalamu alaikum, this is Casa Hijama about your appointment request${reference} for ${appointment}. Please reply so we can confirm the details together.`;
  }

  function bookingActions(booking) {
    const whatsappLink = `<a class="admin-soft-link" href="${escapeHtml(phoneLink(booking.phone, bookingMessage(booking)))}" target="_blank" rel="noopener">Message client on WhatsApp ↗</a>`;
    const transitions = booking.status === 'REQUESTED' ? [['CONFIRMED', 'Confirm'], ['REJECTED', 'Reject'], ['CANCELLED', 'Cancel']] : booking.status === 'CONFIRMED' ? [['CANCELLED', 'Cancel appointment']] : [];
    if (!transitions.length) return `<div class="admin-record-actions"><span class="admin-closed-note">This request is closed.</span>${whatsappLink}</div>`;
    return `<form data-admin-form="booking" data-id="${booking.id}" class="admin-record-actions"><label>Change status<select name="status" required><option value="">Choose action</option>${statusOptions('', transitions)}</select></label><button class="admin-outline" type="submit">Save status</button>${whatsappLink}</form>`;
  }

  function bookingSchedule(booking, services, therapists, today) {
    if (!['REQUESTED', 'CONFIRMED'].includes(booking.status) || String(booking.date || '') < today) return '';
    const serviceOptions = services.filter(service => service.active !== false || Number(service.id) === Number(booking.serviceId));
    const therapistOptions = therapists.filter(therapist => therapist.active !== false || Number(therapist.id) === Number(booking.therapistId));
    if (!serviceOptions.length || !therapistOptions.length) return '';
    return `<details class="admin-reschedule"><summary>Edit treatment or time</summary><form data-admin-form="booking-schedule" data-id="${booking.id}" class="admin-schedule-form"><div class="admin-form-row"><label>Treatment<select name="serviceId" required>${serviceOptions.map(service => `<option value="${Number(service.id)}" ${Number(service.id) === Number(booking.serviceId) ? 'selected' : ''}>${escapeHtml(service.name)}${service.active === false ? ' (not offered)' : ''}</option>`).join('')}</select></label><label>Therapist<select name="therapistId" required>${therapistOptions.map(therapist => `<option value="${Number(therapist.id)}" ${Number(therapist.id) === Number(booking.therapistId) ? 'selected' : ''}>${escapeHtml(therapist.name)}${therapist.active === false ? ' (unavailable)' : ''}</option>`).join('')}</select></label></div><div class="admin-form-row"><label>Date<input name="date" type="date" min="${today}" value="${escapeHtml(booking.date)}" required></label><label>Start time<input name="time" type="time" step="900" value="${escapeHtml(String(booking.time || '').slice(0, 5))}" required></label></div><p class="admin-schedule-help">Saving checks the new slot against treatment length and the gap after it. A conflict will stop the change. Please confirm changes with the client; no message is sent automatically.</p><p class="admin-schedule-feedback" role="alert" hidden></p><button class="admin-outline" type="submit">Save appointment change</button></form></details>`;
  }

  function renderBookings(items, services, therapists) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const ordered = [...items].sort((a, b) => ({ REQUESTED: 0, CONFIRMED: 1, REJECTED: 2, CANCELLED: 3 }[a.status] ?? 4) - ({ REQUESTED: 0, CONFIRMED: 1, REJECTED: 2, CANCELLED: 3 }[b.status] ?? 4));
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">STUDIO CALENDAR</span><h1>Upcoming care.</h1><p>Review, reschedule and confirm requests with each client. Changes to a confirmed appointment return it to Requested until your team confirms it again.</p></div><button type="button" class="admin-outline" data-admin-view="availability">Manage availability ↗</button></section><div class="admin-record-list">${ordered.length ? ordered.map(booking => `<article class="admin-record"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(booking.reference || `Booking #${booking.id}`)}</span><h2>${escapeHtml(booking.name || 'Client')}</h2><p>${escapeHtml(booking.phone || '')} · ${escapeHtml(booking.date || '')} at ${escapeHtml(booking.time || '')}</p></div><span class="admin-status admin-status--${escapeHtml((booking.status || 'requested').toLowerCase())}">${escapeHtml(booking.status || 'REQUESTED')}</span></div><div class="admin-record-summary"><span>${escapeHtml(booking.serviceName || 'Treatment')} · ${escapeHtml(booking.therapistName || 'Therapist to assign')}</span><strong>${booking.people || 1} ${Number(booking.people) === 1 ? 'person' : 'people'}</strong></div>${booking.notes ? `<p class="admin-record-detail">${escapeHtml(booking.notes)}</p>` : ''}${Number(state.rescheduledBookingId) === Number(booking.id) ? '<p class="admin-schedule-saved" role="status">Appointment changed. It is pending confirmation. Please tell the client the new details, then confirm the request.</p>' : ''}${bookingSchedule(booking, services, therapists, today)}${bookingActions(booking)}</article>`).join('') : empty('The calendar is clear.', 'Appointment requests will appear here when clients choose a slot.')}</div>`);
  }

  function renderClosedDatesList() {
    const target = root.querySelector('.admin-closed-list');
    if (!target) return;
    target.innerHTML = state.closedDatesDraft.length ? state.closedDatesDraft.map(date => `<li><time datetime="${escapeHtml(date)}">${escapeHtml(date)}</time><button type="button" data-admin-action="remove-closed-date" data-date="${escapeHtml(date)}" aria-label="Remove closure on ${escapeHtml(date)}">Remove</button></li>`).join('') : '<li class="admin-closed-empty">No one-off closures added.</li>';
  }

  function dayWindowDraft(row) {
    return [...row.querySelectorAll('.admin-window-row')].map(item => [item.querySelector('[data-window-start]').value, item.querySelector('[data-window-end]').value]);
  }

  function renderDayWindows(row, windows) {
    const index = Number(row.dataset.dayIndex);
    const open = row.querySelector(`input[name="day-${index}"]`).checked;
    const pairs = windows.length ? windows.slice(0, 3) : [['', '']];
    row.querySelector('.admin-day-windows').innerHTML = pairs.map(([start, end], windowIndex) => `<div class="admin-window-row"><label>From<input name="open-${index}-${windowIndex}" data-window-start type="time" value="${escapeHtml(start || '')}" ${open ? 'required' : 'disabled'}></label><label>Until<input name="close-${index}-${windowIndex}" data-window-end type="time" value="${escapeHtml(end || '')}" ${open ? 'required' : 'disabled'}></label>${pairs.length > 1 ? `<button class="admin-window-remove" type="button" data-admin-action="remove-window" data-window-index="${windowIndex}" aria-label="Remove time window ${windowIndex + 1}">Remove</button>` : ''}</div>`).join('') + (pairs.length < 3 ? '<button class="admin-window-add" type="button" data-admin-action="add-window">+ Add time window</button>' : '');
  }

  function markBookingDraft(form) {
    if (!form) return;
    form.dataset.dirty = 'true';
    const stateLabel = form.querySelector('.admin-section-state');
    if (stateLabel) stateLabel.textContent = 'Unsaved changes';
  }

  function savedBookingSection(form, message) {
    form.dataset.dirty = 'false';
    const stateLabel = form.querySelector('.admin-section-state');
    if (stateLabel) stateLabel.textContent = message || 'Saved';
    const feedback = form.querySelector('.admin-section-feedback');
    if (feedback) { feedback.hidden = true; feedback.textContent = ''; }
  }

  function showBookingSectionError(form, error) {
    const feedback = form.querySelector('.admin-section-feedback');
    if (!feedback) return;
    feedback.textContent = error.message;
    const affected = error.details?.affectedBookings;
    if (Array.isArray(affected) && affected.length) {
      const list = document.createElement('ul');
      for (const item of affected) {
        const entry = document.createElement('li');
        const link = document.createElement('button');
        link.type = 'button'; link.className = 'admin-conflict-booking'; link.dataset.adminAction = 'view-affected-booking'; link.dataset.id = String(item.id);
        link.textContent = `${item.reference || `Booking #${item.id}`} — ${item.date || ''} ${item.time || ''}`.trim();
        entry.append(link);
        list.append(entry);
      }
      feedback.append(list);
      const detail = document.createElement('div'); detail.className = 'admin-conflict-detail'; detail.setAttribute('role', 'status'); feedback.append(detail);
      const action = document.createElement('button');
      action.type = 'button'; action.className = 'admin-outline'; action.dataset.adminView = 'bookings'; action.textContent = 'Review appointments ↗';
      feedback.append(action);
    }
    feedback.hidden = false;
    const stateLabel = form.querySelector('.admin-section-state');
    if (stateLabel) stateLabel.textContent = 'Not saved';
  }

  function upgradeBookingSetup(hours, services, therapists, live, notificationStatus) {
    const outer = root.querySelector('form.admin-booking-setup');
    if (!outer) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'admin-booking-setup';
    while (outer.firstChild) wrapper.append(outer.firstChild);
    outer.replaceWith(wrapper);
    wrapper.querySelector('.admin-setup-feedback')?.remove();
    wrapper.querySelector('.admin-setup-submit')?.remove();
    const sectionSpecs = [
      [wrapper.querySelector('.admin-two-columns > .admin-panel:first-child'), 'weekly-hours', 'Save weekly hours'],
      [wrapper.querySelector('.admin-two-columns > .admin-panel:last-child'), 'closed-dates', 'Save closed dates'],
      [wrapper.querySelector('.admin-live-panel'), 'live-booking', 'Save live booking switch'],
    ];
    for (const [section, kind, label] of sectionSpecs) {
      const form = document.createElement('form');
      form.className = `${section.className} admin-booking-section`;
      form.dataset.adminForm = kind;
      form.dataset.dirty = 'false';
      while (section.firstChild) form.append(section.firstChild);
      form.insertAdjacentHTML('beforeend', `<p class="admin-section-state" role="status">Saved settings loaded</p><div class="admin-section-feedback" role="alert" hidden></div><button class="admin-primary admin-section-save" type="submit">${label} <span aria-hidden="true">↗</span></button>`);
      section.replaceWith(form);
    }
    for (const form of root.querySelectorAll('.admin-setup-resources form')) form.insertAdjacentHTML('beforeend', '<div class="admin-section-feedback" role="alert" hidden></div>');
    for (let index = 0; index < 7; index += 1) {
      const row = wrapper.querySelector(`.admin-setup-day input[name="day-${index}"]`)?.closest('.admin-setup-day');
      if (!row) continue;
      row.dataset.dayIndex = String(index);
      row.querySelectorAll(':scope > label:not(.admin-day-switch)').forEach(label => label.remove());
      const container = document.createElement('div'); container.className = 'admin-day-windows'; row.append(container);
      renderDayWindows(row, Array.isArray(hours[index]) ? hours[index] : []);
    }
    const hasService = services.some(service => service.active !== false);
    const hasTherapist = therapists.some(therapist => therapist.active !== false);
    const worker = emailWorkerHealth(notificationStatus);
    state.bookingPrereqs = { hasService, hasTherapist, hasHours: Object.values(hours).some(windows => Array.isArray(windows) && windows.length), workerHealthy: worker.ready };
    const liveForm = wrapper.querySelector('form[data-admin-form=live-booking]');
    liveForm.insertAdjacentHTML('afterbegin', `<div class="admin-worker-warning ${worker.ready ? 'is-ready' : 'is-warning'}" role="status"><strong>${worker.ready ? 'Booking email worker ready' : 'Booking email worker needs attention'}</strong><p>${escapeHtml(worker.reason)}</p><button type="button" class="admin-soft-link" data-admin-view="notifications">Review Notifications ↗</button></div>`);
    liveForm.querySelector('.admin-panel-heading').insertAdjacentHTML('beforeend', `<p class="admin-live-prereq">${[!hasService && 'an active treatment', !hasTherapist && 'an active therapist', !state.bookingPrereqs.hasHours && 'saved weekly hours'].filter(Boolean).length ? `To open live slots, add ${[!hasService && 'an active treatment', !hasTherapist && 'an active therapist', !state.bookingPrereqs.hasHours && 'saved weekly hours'].filter(Boolean).join(', ')}.` : 'Treatments, therapists and weekly hours are ready.'}</p>`);
    if (!live && !(hasService && hasTherapist && state.bookingPrereqs.hasHours && worker.ready)) liveForm.querySelector('input[name=booking_enabled]').disabled = true;
  }

  function renderAvailability(services, therapists, settings, notificationStatus) {
    const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const hours = openingHours(settings);
    const today = todayIso();
    state.closedDatesDraft = Array.isArray(settings.closed_dates) ? [...new Set(settings.closed_dates)].sort() : [];
    const live = Boolean(settings.booking_enabled);
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">APPOINTMENT CALENDAR</span><h1>Booking setup.</h1><p>Choose treatments and therapists, set weekly opening days, add one-off closures, then explicitly open live slot requests.</p></div><span class="admin-status ${live ? 'admin-status--confirmed' : 'admin-status--cancelled'}">${live ? 'LIVE BOOKING OPEN' : 'LIVE BOOKING OFF'}</span></section><ol class="admin-setup-steps"><li><span>01</span>Treatments and team</li><li><span>02</span>Weekly hours</li><li><span>03</span>One-off closures</li><li><span>04</span>Open live requests</li></ol><div class="admin-two-columns admin-setup-resources"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">01 / TREATMENTS</span><h2>Session and studio gap</h2><p>The studio gap after each treatment defaults to 60 minutes and is separate from the treatment length. You can change it in 15-minute steps. Conflicting changes are rejected.</p></div>${services.map(service => `<form class="admin-compact-form" data-admin-form="service" data-id="${service.id}"><label>Service name<input name="name" value="${escapeHtml(service.name)}" required></label><div class="admin-form-row"><label>Session length (minutes)<input name="durationMinutes" type="number" min="15" step="15" value="${service.durationMinutes ?? 60}" required></label><label>Gap after session (minutes)<input name="bufferMinutes" type="number" min="0" step="15" value="${service.bufferMinutes ?? 60}" required></label></div><div class="admin-form-tail"><label><input name="active" type="checkbox" ${service.active !== false ? 'checked' : ''}> Offered</label><button class="admin-outline" type="submit">Save treatment</button></div></form>`).join('')}</section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">01 / YOUR TEAM</span><h2>Therapists</h2><p>Only active therapists appear as choices for new appointment requests.</p></div>${therapists.map(therapist => `<form class="admin-compact-form" data-admin-form="therapist" data-id="${therapist.id}"><label>Therapist name<input name="name" value="${escapeHtml(therapist.name)}" required></label><div class="admin-form-tail"><label><input name="active" type="checkbox" ${therapist.active !== false ? 'checked' : ''}> Accepting requests</label><button class="admin-outline" type="submit">Save therapist</button></div></form>`).join('')}</section></div><form class="admin-booking-setup" data-admin-form="booking-setup"><div class="admin-two-columns"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">02 / WEEKLY SCHEDULE</span><h2>Open days and hours</h2><p>Switch a day off to close it every week. Switch it on and enter both times to accept slots. We have not assumed your hours.</p></div><div class="admin-hours-list">${days.map((day, index) => { const window = hours[index]?.[0] || []; const open = window.length === 2; return `<div class="admin-hours-row admin-setup-day" data-day-state="${open ? 'open' : 'off'}"><label class="admin-day-switch"><input name="day-${index}" type="checkbox" ${open ? 'checked' : ''}><span>${day}</span><small class="admin-day-state">${open ? 'Open' : 'Off'}</small></label><label>From<input name="open-${index}" type="time" value="${escapeHtml(window[0] || '')}" ${open ? 'required' : 'disabled'}></label><label>Until<input name="close-${index}" type="time" value="${escapeHtml(window[1] || '')}" ${open ? 'required' : 'disabled'}></label></div>`; }).join('')}</div></section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">03 / EXCEPTIONS</span><h2>One-off closed dates</h2><p>Close a specific day without changing your weekly rhythm. Choose today or a date within the next 60 days, then save the setup.</p></div><div class="admin-closed-add"><label>Closed date<input name="newClosedDate" type="date" min="${today}" max="${maxClosureDate(today)}"></label><button class="admin-outline" type="button" data-admin-action="add-closed-date">Add date</button></div><p class="admin-closed-draft" role="status" aria-live="polite"></p><ul class="admin-closed-list"></ul><p class="admin-form-guidance">Removing a date here also needs Save closed dates. Existing appointments are protected; a closure that affects them will be blocked with details.</p></section></div><section class="admin-panel admin-live-panel"><div class="admin-panel-heading"><span class="admin-kicker">04 / GO LIVE</span><h2>Live slot requests</h2><p>Review your treatment lengths, therapist list and weekly hours first. Visitors will see only days that are open and not closed above.</p></div><label class="admin-enable-booking"><input name="booking_enabled" type="checkbox" ${live ? 'checked' : ''}><span><strong>Open live slot requests</strong><small>${live ? 'Currently on. Switch off and save to return to preferred-date enquiries.' : 'Currently off. Saving your hours alone will keep live slots closed.'}</small></span></label></section><p class="admin-setup-feedback" role="alert" hidden></p><div class="admin-setup-submit"><button class="admin-primary" type="submit">Save booking setup <span aria-hidden="true">↗</span></button><button class="admin-outline" type="button" data-admin-view="bookings">Review appointments ↗</button></div></form>`);
    renderClosedDatesList();
    upgradeBookingSetup(hours, services, therapists, live, notificationStatus);
  }

  function renderSettings(settings) {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">CASA DETAILS</span><h1>Site settings.</h1><p>Edit the words and WhatsApp number visitors see across the website. Calendar hours and closures are in Booking setup.</p></div><button type="button" class="admin-outline" data-admin-view="availability">Booking setup ↗</button></section><form class="admin-settings-form admin-settings-form--content" data-admin-form="settings"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">CONTACT</span><h2>WhatsApp and content</h2></div><label>WhatsApp number, with country code<input name="whatsapp_phone" inputmode="tel" value="${escapeHtml(settings.whatsapp_phone || '')}" placeholder="27838738292" required></label><label>Public contact email (booking notices still go to Casa Gmail)<input name="contact_email" type="email" value="${escapeHtml(settings.contact_email || 'casahijama.cpt@gmail.com')}" required></label><label>Home headline<input name="home_hero_title" value="${escapeHtml(settings.home_hero_title || '')}" maxlength="140"></label><label>Home introduction<textarea name="home_hero_body" rows="3" maxlength="400">${escapeHtml(settings.home_hero_body || '')}</textarea></label><label>Shop introduction<textarea name="shop_intro" rows="3" maxlength="400">${escapeHtml(settings.shop_intro || '')}</textarea></label></section><div class="admin-settings-submit"><button class="admin-primary" type="submit">Save site settings <span aria-hidden="true">↗</span></button></div></form>`);
    const teamFields = document.createElement('section');
    teamFields.className = 'admin-team-fields';
    teamFields.innerHTML = `<div class="admin-panel-heading"><span class="admin-kicker">PEOPLE YOU TALK TO</span><h2>Conversation section</h2><p>These captions describe the visitor journey. Portraits are illustrative until Casa provides staff photos.</p></div><label>Section title (use | for the teal second line)<input name="team_title" required maxlength="140" value="${escapeHtml(settings.team_title || 'The people | you talk to.')}"></label><label>Introduction<textarea name="team_body" required rows="3" maxlength="500">${escapeHtml(settings.team_body || '')}</textarea></label>${[1,2,3,4,5].map(index => `<label>Card ${index} caption<input name="team_caption_${index}" required maxlength="100" value="${escapeHtml(settings[`team_caption_${index}`] || '')}"></label>`).join('')}`;
    root.querySelector('.admin-settings-form .admin-panel').append(teamFields);
  }

  function renderAccounts(users) {
    const staff = users.filter(user => user.role === 'STAFF');
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">SUPER ADMIN / TEAM ACCESS</span><h1>People with access.</h1><p>Create staff sign-ins and update their access when the team changes. Passwords are set here and shared by your own secure channel.</p></div><span class="admin-count-chip">${staff.length} staff accounts</span></section><div class="admin-accounts-layout"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">NEW ACCOUNT</span><h2>Add a staff member</h2><p>Staff can manage day-to-day bookings, products and availability. Only a Super Admin can manage accounts.</p></div><form class="admin-account-form" data-admin-form="create-staff"><label>Name<input name="displayName" autocomplete="name" maxlength="100" required></label><label>Email address<input name="email" type="email" autocomplete="off" required></label><label>Temporary password<span class="admin-password-wrap"><input name="password" type="password" autocomplete="new-password" minlength="12" required placeholder="At least 12 characters"><button type="button" data-admin-action="toggle-field" aria-label="Show temporary password">Show</button></span></label><p class="admin-form-guidance">No invitation is sent automatically. Share the temporary password privately and ask the person to change it after signing in.</p><button class="admin-primary" type="submit">Create staff account <span aria-hidden="true">↗</span></button></form></section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">CURRENT ACCESS</span><h2>Staff accounts</h2></div><div class="admin-account-list">${staff.length ? staff.map(user => `<form class="admin-account-card" data-admin-form="staff-account" data-id="${Number(user.id)}"><div class="admin-account-card-head"><strong>${escapeHtml(user.displayName || user.email)}</strong><span class="admin-status ${user.active ? 'admin-status--confirmed' : 'admin-status--cancelled'}">${user.active ? 'ACTIVE' : 'PAUSED'}</span></div><div class="admin-form-row"><label>Name<input name="displayName" value="${escapeHtml(user.displayName)}" maxlength="100" required></label><label>Email<input name="email" type="email" value="${escapeHtml(user.email)}" required></label></div><label>Reset password (optional)<span class="admin-password-wrap"><input name="password" type="password" autocomplete="new-password" minlength="12" placeholder="Leave blank to keep current password"><button type="button" data-admin-action="toggle-field" aria-label="Show replacement password">Show</button></span></label><label class="admin-account-active"><input name="active" type="checkbox" ${user.active ? 'checked' : ''}> Staff access active</label><button class="admin-outline" type="submit">Save account</button></form>`).join('') : empty('No staff accounts yet.', 'Add the first staff member using the form beside this list.')}</div></section></div>`);
  }

  function renderSecurity() {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">ACCOUNT SECURITY</span><h1>Your password.</h1><p>Update the password for ${escapeHtml(state.admin?.email || 'your account')}. For security, you will sign in again after saving.</p></div></section><section class="admin-panel admin-security-panel"><div class="admin-panel-heading"><span class="admin-kicker">CHANGE PASSWORD</span><h2>Keep your sign-in private.</h2></div><form class="admin-account-form" data-admin-form="change-password"><label>Current password<span class="admin-password-wrap"><input name="currentPassword" type="password" autocomplete="current-password" required><button type="button" data-admin-action="toggle-field" aria-label="Show current password">Show</button></span></label><label>New password<span class="admin-password-wrap"><input name="newPassword" type="password" autocomplete="new-password" minlength="12" required placeholder="At least 12 characters"><button type="button" data-admin-action="toggle-field" aria-label="Show new password">Show</button></span></label><label>Confirm new password<span class="admin-password-wrap"><input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required><button type="button" data-admin-action="toggle-field" aria-label="Show confirmed password">Show</button></span></label><p class="admin-schedule-feedback" role="alert" hidden></p><button class="admin-primary" type="submit">Update password <span aria-hidden="true">↗</span></button></form></section>`);
  }

  function renderRequiredPasswordChange() {
    root.innerHTML = `<section class="admin-required-password"><div class="admin-required-copy"><span class="admin-kicker">FIRST SIGN-IN / ACCOUNT SECURITY</span><h1>Make this<br><em>account yours.</em></h1><p>Replace the temporary password before entering the ${superPortal ? 'Super Admin' : 'staff'} workspace. You will sign in again with the new password.</p><div class="admin-login-note"><span aria-hidden="true">✳</span><span>Your workspace stays locked until this step is complete.</span></div></div><form class="admin-login-card admin-required-card" data-admin-form="change-password"><span class="admin-kicker">REQUIRED PASSWORD CHANGE</span><h2>Choose a new password.</h2><p>Use a unique password with at least 12 characters.</p><label>Temporary password<span class="admin-password-wrap"><input name="currentPassword" type="password" autocomplete="current-password" required><button type="button" data-admin-action="toggle-field" aria-label="Show temporary password">Show</button></span></label><label>New password<span class="admin-password-wrap"><input name="newPassword" type="password" autocomplete="new-password" minlength="12" required><button type="button" data-admin-action="toggle-field" aria-label="Show new password">Show</button></span></label><label>Confirm new password<span class="admin-password-wrap"><input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required><button type="button" data-admin-action="toggle-field" aria-label="Show confirmed password">Show</button></span></label><p class="admin-schedule-feedback" role="alert" hidden></p><button class="admin-primary" type="submit">Save new password <span aria-hidden="true">↗</span></button><button class="admin-setup-link" type="button" data-admin-action="logout">Sign out instead</button></form></section>`;
    root.querySelector('input[name=currentPassword]')?.focus({ preventScroll: true });
  }

  function renderError(message) {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">TEMPORARY INTERRUPTION</span><h1>We could not load this view.</h1><p>${escapeHtml(message)}</p></div><button type="button" class="admin-outline" data-admin-action="retry">Try again ↗</button></section>`);
  }

  async function load(view, restoreNavigationFocus = false) {
    if (state.admin?.mustChangePassword) { renderRequiredPasswordChange(); return; }
    if (['accounts', 'operations'].includes(view) && !superPortal) return;
    const sequence = ++loadSequence;
    const stale = new Error('A newer admin view is loading.');
    const current = async promise => {
      const value = await promise;
      if (sequence !== loadSequence) throw stale;
      return value;
    };
    state.view = view;
    state.notice = '';
    shell(`<div class="admin-loading" role="status"><span class="admin-loading-mark" aria-hidden="true">CH</span><p>Loading ${escapeHtml(sections.find(([id]) => id === view)?.[1].toLowerCase() || 'workspace')}…</p></div>`);
    try {
      if (view === 'dashboard') {
        const [dashboard, settings, notifications] = await current(Promise.all([api('/api/admin/dashboard'), api('/api/admin/settings'), api('/api/admin/notifications').catch(error => ({ loadError: error.message }))]));
        renderDashboard(dashboard, settings.settings || {}, notifications);
      }
      else if (view === 'products') {
        state.payload.products = (await current(api('/api/admin/products'))).products || [];
        renderProducts(state.payload.products);
      }
      else if (view === 'orders') renderOrders((await current(api('/api/admin/orders'))).orders || []);
      else if (view === 'enquiries') renderEnquiries((await current(api('/api/admin/enquiries'))).enquiries || []);
      else if (view === 'notifications') renderNotifications(await current(api('/api/admin/notifications')));
      else if (view === 'body-checkins') renderBodyCheckins((await current(api('/api/admin/body-checkins'))).checkins || []);
      else if (view === 'bookings') {
        const [bookings, services, therapists] = await current(Promise.all([api('/api/admin/bookings'), api('/api/admin/services'), api('/api/admin/therapists')]));
        renderBookings(bookings.bookings || [], services.services || [], therapists.therapists || []);
      }
      else if (view === 'availability') {
        const [services, therapists, settings, notifications] = await current(Promise.all([api('/api/admin/services'), api('/api/admin/therapists'), api('/api/admin/settings'), api('/api/admin/notifications').catch(error => ({ enabled: false, loadError: error.message, jobs: [] }))]));
        renderAvailability(services.services || [], therapists.therapists || [], settings.settings || {}, notifications);
      } else if (view === 'settings') renderSettings((await current(api('/api/admin/settings'))).settings || {});
      else if (view === 'content') await mountContentEditor(root, (...args) => current(api(...args)), shell, notice);
      else if (view === 'accounts') renderAccounts((await current(api('/api/admin/users'))).users || []);
      else if (view === 'operations') { shell(operationsPage()); mountOperations(root, state.csrfToken); }
      else if (view === 'security') renderSecurity();
    } catch (error) {
      if (sequence !== loadSequence || error === stale) return;
      if (error.status === 401) { state.admin = null; await showLogin('Your session ended. Please sign in again.'); }
      else renderError(error.message);
    } finally {
      if (restoreNavigationFocus && state.admin && sequence === loadSequence) {
        root.querySelector(`.admin-sidebar nav [data-admin-view="${view}"]`)?.focus();
      }
    }
  }

  function hasUnsavedBookingDraft() {
    return state.view === 'availability' && Boolean(root.querySelector('.admin-booking-section[data-dirty="true"]'));
  }

  window.addEventListener('beforeunload', event => {
    if (!hasUnsavedBookingDraft()) return;
    event.preventDefault();
    event.returnValue = '';
  });

  root.addEventListener('click', async event => {
    const view = event.target.closest('[data-admin-view]');
    if (view) {
      if (hasUnsavedBookingDraft() && !window.confirm('You have unsaved Booking setup changes. Leave without saving them?')) return;
      await load(view.dataset.adminView, true); return;
    }
    const product = event.target.closest('[data-product-id]');
    if (product) { state.selectedProductId = Number(product.dataset.productId); renderProducts(state.payload.products || []); return; }
    const action = event.target.closest('[data-admin-action]')?.dataset.adminAction;
    if (action === 'toggle-field') {
      const input = event.target.closest('.admin-password-wrap')?.querySelector('input');
      if (input) { input.type = input.type === 'password' ? 'text' : 'password'; event.target.textContent = input.type === 'password' ? 'Show' : 'Hide'; event.target.setAttribute('aria-label', `${input.type === 'password' ? 'Show' : 'Hide'} ${input.name.replace(/([A-Z])/g, ' $1').toLowerCase()}`); event.target.setAttribute('aria-pressed', String(input.type === 'text')); }
    }
    if (action === 'new-product') { state.selectedProductId = null; root.querySelector('.admin-detail-panel').innerHTML = productForm(null); root.querySelector('input[name=name]')?.focus(); }
    if (action === 'add-closed-date') {
      const field = root.querySelector('.admin-booking-setup input[name=newClosedDate]');
      const feedback = root.querySelector('.admin-closed-draft');
      if (!field || !feedback) return;
      if (!field.value) { feedback.textContent = 'Choose a date to close.'; field.focus(); return; }
      if (!field.reportValidity()) return;
      if (state.closedDatesDraft.includes(field.value)) { feedback.textContent = 'That date is already in the closure list.'; return; }
      if (state.closedDatesDraft.length >= 60) { feedback.textContent = 'You can save up to 60 closed dates. Remove one before adding another.'; return; }
      state.closedDatesDraft.push(field.value);
      state.closedDatesDraft.sort();
      renderClosedDatesList();
      markBookingDraft(field.closest('form'));
      feedback.textContent = `${field.value} added. Save closed dates to apply this closure.`;
      field.value = '';
    }
    if (action === 'remove-closed-date') {
      state.closedDatesDraft = state.closedDatesDraft.filter(date => date !== event.target.closest('[data-date]')?.dataset.date);
      renderClosedDatesList();
      markBookingDraft(root.querySelector('form[data-admin-form=closed-dates]'));
      const feedback = root.querySelector('.admin-closed-draft');
      if (feedback) feedback.textContent = 'Closure removed from the list. Save closed dates to apply the change.';
    }
    if (action === 'add-window' || action === 'remove-window') {
      const row = event.target.closest('.admin-setup-day');
      if (!row) return;
      const windows = dayWindowDraft(row);
      if (action === 'add-window' && windows.length < 3) windows.push(['', '']);
      if (action === 'remove-window' && windows.length > 1) windows.splice(Number(event.target.dataset.windowIndex), 1);
      renderDayWindows(row, windows);
      markBookingDraft(row.closest('form'));
      if (action === 'add-window') row.querySelector('.admin-window-row:last-of-type input')?.focus();
    }
    if (action === 'view-affected-booking') {
      const detail = event.target.closest('.admin-section-feedback')?.querySelector('.admin-conflict-detail');
      if (!detail) return;
      detail.textContent = 'Loading appointment details…';
      try {
        const result = await api(`/api/admin/bookings/${event.target.dataset.id}`);
        const booking = result.booking || result;
        detail.innerHTML = `<strong>${escapeHtml(booking.reference || `Booking #${booking.id}`)}</strong><span>${escapeHtml(booking.name || 'Client')} · ${escapeHtml(booking.serviceName || 'Treatment')} · ${escapeHtml(booking.date || '')} at ${escapeHtml(booking.time || '')} · ${escapeHtml(booking.status || '')}</span>${booking.phone ? `<a class="admin-soft-link" href="${escapeHtml(phoneLink(booking.phone, bookingMessage(booking)))}" target="_blank" rel="noopener">Contact client on WhatsApp ↗</a>` : ''}`;
      } catch (error) { detail.textContent = `Could not load this appointment: ${error.message}`; }
    }
    if (action === 'view-notification-booking') {
      const detail = event.target.closest('.admin-notification-record')?.querySelector('.admin-notification-booking-detail');
      if (!detail) return;
      detail.textContent = 'Loading appointment details…';
      try {
        const result = await api(`/api/admin/bookings/${event.target.dataset.id}`);
        const booking = result.booking || result;
        detail.innerHTML = `<strong>${escapeHtml(booking.reference || `Booking #${booking.id}`)}</strong><span>${escapeHtml(booking.name || 'Client')} · ${escapeHtml(booking.serviceName || 'Treatment')} · ${escapeHtml(booking.date || '')} at ${escapeHtml(booking.time || '')} · ${escapeHtml(booking.status || '')}</span>${booking.phone ? `<a class="admin-soft-link" href="${escapeHtml(phoneLink(booking.phone, bookingMessage(booking)))}" target="_blank" rel="noopener">Contact client on WhatsApp ↗</a>` : ''}`;
      } catch (error) { detail.textContent = `Could not load this appointment: ${error.message}`; }
    }
    if (action === 'show-setup' && superPortal) renderSetup();
    if (action === 'show-login') await showLogin();
    if (action === 'retry') await load(state.view);
    if (action === 'logout') {
      loadSequence += 1;
      try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch { /* Clear local state even if the server is unavailable. */ }
      state.admin = null; state.csrfToken = ''; await showLogin();
    }
  });

  root.addEventListener('change', event => {
    const toggle = event.target.closest('.admin-setup-day input[type=checkbox]');
    if (!toggle) return;
    const row = toggle.closest('.admin-setup-day');
    row.dataset.dayState = toggle.checked ? 'open' : 'off';
    row.querySelector('.admin-day-state').textContent = toggle.checked ? 'Open' : 'Off';
    row.querySelectorAll('input[type=time]').forEach(input => { input.disabled = !toggle.checked; input.required = toggle.checked; });
    markBookingDraft(row.closest('form'));
  });

  root.addEventListener('input', event => {
    const form = event.target.closest('form[data-admin-form=weekly-hours], form[data-admin-form=live-booking]');
    if (form) markBookingDraft(form);
  });

  root.addEventListener('submit', async event => {
    const form = event.target.closest('[data-admin-form]');
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const kind = form.dataset.adminForm;
    const button = form.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    try {
      if (kind === 'login') {
        const credentials = new FormData(form);
        const data = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: String(credentials.get('email') || '').trim(), password: String(credentials.get('password') || ''), expectedRole: portalRole }) });
        if (data.admin?.role !== portalRole) throw new Error(`This account cannot enter the ${superPortal ? 'Super Admin' : 'staff'} portal.`);
        state.admin = data.admin; state.csrfToken = data.csrfToken;
        if (data.admin.mustChangePassword) renderRequiredPasswordChange(); else await load('dashboard');
      } else if (kind === 'bootstrap') {
        if (!superPortal) throw new Error('First account setup is only available in the Super Admin portal.');
        const credentials = new FormData(form);
        const email = String(credentials.get('email') || '').trim();
        const password = String(credentials.get('password') || '');
        await api('/api/admin/bootstrap', { method: 'POST', body: JSON.stringify({ setupToken: String(credentials.get('setupToken') || ''), email, password, displayName: String(credentials.get('displayName') || '').trim() }) });
        const data = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password, expectedRole: 'SUPER_ADMIN' }) });
        state.admin = data.admin; state.csrfToken = data.csrfToken;
        if (data.admin.mustChangePassword) renderRequiredPasswordChange(); else await load('dashboard');
      } else if (kind === 'create-staff') {
        if (!superPortal) return;
        const data = new FormData(form);
        await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ displayName: String(data.get('displayName') || '').trim(), email: String(data.get('email') || '').trim(), password: String(data.get('password') || ''), role: 'STAFF', active: true }) });
        await load('accounts'); notice('Staff account created. Share the temporary password privately; no invitation was sent.');
      } else if (kind === 'staff-account') {
        if (!superPortal) return;
        const data = new FormData(form);
        const password = String(data.get('password') || '');
        await api(`/api/admin/users/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ displayName: String(data.get('displayName') || '').trim(), email: String(data.get('email') || '').trim(), active: data.has('active'), ...(password ? { password } : {}) }) });
        await load('accounts'); notice(password ? 'Staff account and password saved. Tell the staff member privately; no message was sent.' : 'Staff account saved.');
      } else if (kind === 'change-password') {
        const data = new FormData(form);
        if (data.get('newPassword') !== data.get('confirmPassword')) {
          const feedback = form.querySelector('.admin-schedule-feedback');
          if (feedback) { feedback.textContent = 'The new passwords do not match.'; feedback.hidden = false; }
          return;
        }
        await api('/api/admin/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: String(data.get('currentPassword') || ''), newPassword: String(data.get('newPassword') || '') }) });
        state.admin = null; state.csrfToken = '';
        await showLogin('Password updated. Please sign in again.');
      } else if (kind === 'product') {
        const data = new FormData(form);
        const payload = { name: String(data.get('name')).trim(), cat: data.get('cat'), desc: String(data.get('desc') || '').trim(), price: data.get('price') === '' ? null : Number(data.get('price')), image: String(data.get('image') || '').trim(), stockStatus: data.get('stockStatus'), stockQuantity: data.get('stockQuantity') === '' ? null : Number(data.get('stockQuantity')), active: data.has('active'), featured: data.has('featured') };
        const id = form.dataset.id;
        await api(id ? `/api/admin/products/${id}` : '/api/admin/products', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
        state.selectedProductId = id ? Number(id) : null; await load('products'); notice('Product saved. The public collection will use the updated details.');
      } else if (kind === 'order') {
        const data = new FormData(form);
        const paymentEvidence = data.get('status') === 'PAID' && form.dataset.currentStatus !== 'PAID'
          ? { method: data.get('paymentMethod'), amount: Number(data.get('paymentAmount')).toFixed(2), reference: data.get('paymentReference') }
          : undefined;
        await api(`/api/admin/orders/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: data.get('status'), paymentLink: String(data.get('paymentLink') || '').trim(), paymentEvidence }) });
        await load('orders'); notice('Order updated. Remember to tell the customer about the next step.');
      } else if (kind === 'enquiry') {
        const status = String(new FormData(form).get('status') || '');
        await api(`/api/admin/enquiries/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        await load('enquiries'); notice('Enquiry status saved. Please reply to the visitor directly; no message was sent automatically.');
      } else if (kind === 'notification-reissue') {
        const requestId = form.dataset.requestId || crypto.randomUUID();
        form.dataset.requestId = requestId;
        const acknowledgeDuplicateRisk = new FormData(form).has('acknowledgeDuplicateRisk');
        await api(`/api/admin/notifications/${form.dataset.id}/reissue`, { method: 'POST', body: JSON.stringify({ requestId, acknowledgeDuplicateRisk }) });
        await load('notifications'); notice('An audited email reissue was queued. Check its new job status here; gateway acceptance does not prove inbox receipt.');
      } else if (kind === 'notification-test-send') {
        if (!superPortal) return;
        const requestId = form.dataset.requestId || crypto.randomUUID();
        form.dataset.requestId = requestId;
        const recipient = String(new FormData(form).get('recipient') || '').trim();
        await api('/api/admin/notifications/test-send', { method: 'POST', body: JSON.stringify({ requestId, recipient, acknowledgeExternalSend: true }) });
        await load('notifications'); notice('Controlled test email submitted. Check the gateway status and the recipient inbox separately.');
      } else if (kind === 'notification-inbox-verify') {
        if (!superPortal) return;
        const code = String(new FormData(form).get('code') || '').trim().toUpperCase();
        await api(`/api/admin/notifications/test-sends/${form.dataset.id}/verify`, { method: 'POST', body: JSON.stringify({ code }) });
        await load('notifications'); notice('Inbox receipt verified. This proves the test email reached that approved inbox; booking confirmations and reminders still need their own end-to-end check.');
      } else if (kind === 'body-checkin') {
        const status = String(new FormData(form).get('status') || '');
        await api(`/api/admin/body-checkins/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        await load('body-checkins'); notice('Check-in status saved. Contact the visitor directly; no message was sent automatically.');
      } else if (kind === 'booking') {
        await api(`/api/admin/bookings/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: new FormData(form).get('status') }) });
        state.rescheduledBookingId = null;
        await load('bookings'); notice('Appointment status saved. Use the WhatsApp link on the appointment to tell the client; no message was sent automatically.');
      } else if (kind === 'booking-schedule') {
        const data = new FormData(form);
        const updated = await api(`/api/admin/bookings/${form.dataset.id}/schedule`, { method: 'PATCH', body: JSON.stringify({ serviceId: Number(data.get('serviceId')), therapistId: Number(data.get('therapistId')), date: String(data.get('date')), time: String(data.get('time')) }) });
        if (updated.changed === false) { notice('No appointment details changed.'); return; }
        state.rescheduledBookingId = Number(form.dataset.id);
        await load('bookings'); notice('Appointment changed and returned to Requested. Please confirm the new details with the client; no message was sent automatically.');
      } else if (kind === 'service' || kind === 'therapist') {
        if (hasUnsavedBookingDraft()) { showBookingSectionError(form, new Error('Save your weekly hours, closed dates or live switch changes before updating this treatment or therapist.')); return; }
        const data = new FormData(form);
        const payload = kind === 'service' ? { name: String(data.get('name')).trim(), durationMinutes: Number(data.get('durationMinutes')), bufferMinutes: Number(data.get('bufferMinutes')), active: data.has('active') } : { name: String(data.get('name')).trim(), active: data.has('active') };
        const saved = await api(`/api/admin/${kind === 'service' ? 'services' : 'therapists'}/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        await load('availability'); notice(kind === 'service' ? `Treatment saved. Future availability uses its updated length and gap.${saved.clientUpdateNeeded ? ` ${Number(saved.adjustedFutureBookings) || 0} future appointment(s) have an updated end time; please tell affected clients. No message was sent automatically.` : ''}` : 'Therapist saved.');
      } else if (kind === 'weekly-hours') {
        const opening_hours = {};
        for (let day = 0; day < 7; day += 1) {
          const row = form.querySelector(`.admin-setup-day[data-day-index="${day}"]`);
          opening_hours[day] = row.querySelector(`input[name="day-${day}"]`).checked ? dayWindowDraft(row) : [];
        }
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ opening_hours }) });
        state.bookingPrereqs.hasHours = Object.values(opening_hours).some(windows => windows.length);
        const liveForm = root.querySelector('form[data-admin-form=live-booking]');
        if (liveForm) {
          const canOpen = state.bookingPrereqs.hasService && state.bookingPrereqs.hasTherapist && state.bookingPrereqs.hasHours && state.bookingPrereqs.workerHealthy;
          const liveControl = liveForm.querySelector('input[name=booking_enabled]');
          if (!liveControl.checked) liveControl.disabled = !canOpen;
          liveForm.querySelector('.admin-live-prereq').textContent = canOpen ? 'Treatments, therapists, weekly hours and booking email are ready.' : 'To open live slots, save weekly hours and make sure an active treatment, therapist and email worker are available.';
        }
        savedBookingSection(form, 'Weekly hours saved'); notice('Weekly opening days and all time windows saved. Live booking stays in its current state.');
      } else if (kind === 'closed-dates') {
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ closed_dates: state.closedDatesDraft }) });
        savedBookingSection(form, 'Closed dates saved');
        const draft = form.querySelector('.admin-closed-draft');
        if (draft) draft.textContent = 'Closed dates saved. Future slots now follow this list.';
        notice('One-off closed dates saved. Existing appointments were not moved.');
      } else if (kind === 'live-booking') {
        if (root.querySelector('form[data-admin-form=weekly-hours][data-dirty="true"], form[data-admin-form=closed-dates][data-dirty="true"]')) {
          showBookingSectionError(form, new Error('Save your weekly hours and closed dates first, then choose whether to open live requests.'));
          return;
        }
        const live = new FormData(form).has('booking_enabled');
        if (live) {
          const worker = emailWorkerHealth(await api('/api/admin/notifications'));
          state.bookingPrereqs.workerHealthy = worker.ready;
          const warning = form.querySelector('.admin-worker-warning');
          if (warning) { warning.className = `admin-worker-warning ${worker.ready ? 'is-ready' : 'is-warning'}`; warning.querySelector('strong').textContent = worker.ready ? 'Booking email worker ready' : 'Booking email worker needs attention'; warning.querySelector('p').textContent = worker.reason; }
          if (!worker.ready) { showBookingSectionError(form, new Error(`Live booking remains off. ${worker.reason}`)); return; }
        }
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ booking_enabled: live }) });
        savedBookingSection(form, live ? 'Live booking is open' : 'Live booking is off');
        const badge = root.querySelector('.admin-page-heading > .admin-status');
        if (badge) { badge.textContent = live ? 'LIVE BOOKING OPEN' : 'LIVE BOOKING OFF'; badge.className = `admin-status ${live ? 'admin-status--confirmed' : 'admin-status--cancelled'}`; }
        form.querySelector('.admin-enable-booking small').textContent = live ? 'Currently on. Switch off and save to return to preferred-date enquiries.' : 'Currently off. Saving your hours alone will keep live slots closed.';
        notice(live ? 'Live slot requests are open using the saved weekly hours and closures.' : 'Live slot requests are off. Visitors can still send preferred-date enquiries.');
      } else if (kind === 'settings') {
        const data = new FormData(form);
        const teamCaptions = Object.fromEntries([1, 2, 3, 4, 5].map(index => [`team_caption_${index}`, String(data.get(`team_caption_${index}`) || '').trim()]));
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ whatsapp_phone: String(data.get('whatsapp_phone')).replace(/\D/g, ''), contact_email: String(data.get('contact_email') || '').trim(), home_hero_title: data.get('home_hero_title'), home_hero_body: data.get('home_hero_body'), shop_intro: data.get('shop_intro'), team_title: String(data.get('team_title') || '').trim(), team_body: String(data.get('team_body') || '').trim(), ...teamCaptions }) });
        await load('settings'); notice('Site settings saved.');
      }
    } catch (error) {
      if (kind === 'login' || kind === 'bootstrap') root.querySelector('.admin-login-error').textContent = error.message;
      else {
        notice(error.message, 'error');
        if (['weekly-hours', 'closed-dates', 'live-booking', 'service', 'therapist'].includes(kind)) showBookingSectionError(form, error);
        if (kind === 'notification-reissue' || kind === 'notification-test-send' || kind === 'notification-inbox-verify') { const feedback = form.querySelector('.admin-section-feedback'); if (feedback) { feedback.textContent = error.message; feedback.hidden = false; } }
        if (kind === 'booking-schedule' || kind === 'change-password') {
          const feedback = form.querySelector('.admin-schedule-feedback');
          if (feedback) { feedback.textContent = kind === 'booking-schedule' && error.status === 409 ? `That change conflicts with another appointment or the required gap. ${error.message}` : error.message; feedback.hidden = false; }
        }
      }
    } finally {
      if (button?.isConnected) button.disabled = false;
    }
  });

  (async () => {
    try {
      const data = await api('/api/admin/me');
      if (data.admin?.role !== portalRole) { await showLogin(`This account uses the ${superPortal ? 'staff' : 'Super Admin'} portal. Sign in with a ${superPortal ? 'Super Admin' : 'staff'} account here.`); return; }
      state.admin = data.admin; state.csrfToken = data.csrfToken;
      if (data.admin.mustChangePassword) renderRequiredPasswordChange(); else await load('dashboard');
    } catch (error) {
      await showLogin(error.status === 401 ? '' : 'The staff workspace is temporarily unavailable. Public booking and WhatsApp remain open.');
    }
  })();
}
