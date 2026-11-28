import './admin.css';

const sections = [
  ['dashboard', 'Overview', '◫'],
  ['orders', 'Orders', '◈'],
  ['enquiries', 'Enquiries', '✉'],
  ['body-checkins', 'Body check-ins', '◉'],
  ['bookings', 'Appointments', '◷'],
  ['products', 'Products', '▦'],
  ['availability', 'Availability', '◌'],
  ['settings', 'Site settings', '⚙'],
  ['accounts', 'Team accounts', '♙'],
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
  const visibleSections = sections.filter(([id]) => id !== 'accounts' || superPortal);
  const state = { admin: null, csrfToken: '', view: 'dashboard', payload: {}, selectedProductId: null, rescheduledBookingId: null, bootstrapAvailable: false, notice: '', noticeType: 'success' };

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

  function renderDashboard(data) {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">GOOD TO SEE YOU</span><h1>Today at Casa.</h1><p>Everything your team needs to keep care moving.</p></div><a class="admin-soft-link" href="/" target="_blank" rel="noopener">View live website ↗</a></section><div class="admin-stat-grid"><button type="button" data-admin-view="orders" class="admin-stat-card"><span>ORDER REQUESTS</span><strong>${Number(data.pendingOrders || 0)}</strong><small>Waiting for your reply <b>↗</b></small></button><button type="button" data-admin-view="bookings" class="admin-stat-card admin-stat-card--sage"><span>APPOINTMENTS</span><strong>${Number(data.pendingBookings || 0)}</strong><small>Awaiting confirmation <b>↗</b></small></button><button type="button" data-admin-view="products" class="admin-stat-card admin-stat-card--warm"><span>LOW STOCK</span><strong>${Number(data.lowStock || 0)}</strong><small>Products to review <b>↗</b></small></button></div><section class="admin-next-card"><div><span class="admin-kicker">YOUR DAILY FLOW</span><h2>A considered rhythm.</h2><p>Review new requests, confirm the details with each client, then keep the collection and calendar current for the next visitor.</p></div><ol><li><span>01</span>Review orders and confirm stock</li><li><span>02</span>Approve appointment requests</li><li><span>03</span>Update products and availability</li></ol></section>`);
  }

  function productForm(product) {
    const p = product || {};
    return `<form class="admin-edit-form" data-admin-form="product" data-id="${p.id ?? ''}"><div class="admin-form-head"><span class="admin-kicker">${p.id ? `PRODUCT ${p.id}` : 'NEW PRODUCT'}</span><h2>${p.id ? 'Edit product' : 'Add product'}</h2></div><label>Product name<input name="name" required maxlength="160" value="${escapeHtml(p.name)}"></label><div class="admin-form-row"><label>Category<select name="cat">${['supplements','oils','skincare','tablets','soaps','zamzam','equipment'].map(cat => `<option value="${cat}" ${p.cat === cat ? 'selected' : ''}>${cat[0].toUpperCase() + cat.slice(1)}</option>`).join('')}</select></label><label>Price (ZAR)<input name="price" type="number" min="0" step="0.01" value="${p.price ?? ''}" placeholder="Leave blank to confirm"></label></div><label>Short description<textarea name="desc" rows="4" maxlength="700">${escapeHtml(p.desc)}</textarea></label><label>Image path or URL<input name="image" value="${escapeHtml(p.image)}" placeholder="/assets/product-1.jpg"></label><div class="admin-form-row"><label>Stock status<select name="stockStatus"><option value="available" ${p.stockStatus === 'available' ? 'selected' : ''}>Available</option><option value="low" ${p.stockStatus === 'low' ? 'selected' : ''}>Low stock</option><option value="unavailable" ${p.stockStatus === 'unavailable' ? 'selected' : ''}>Unavailable</option></select></label><label>Quantity on hand<input name="stockQuantity" type="number" min="0" step="1" value="${p.stockQuantity ?? ''}" placeholder="Not tracked"></label></div><div class="admin-check-row"><label><input name="active" type="checkbox" ${p.active !== false ? 'checked' : ''}> Visible in shop</label><label><input name="featured" type="checkbox" ${p.featured ? 'checked' : ''}> Featured</label></div><button class="admin-primary" type="submit">Save product <span aria-hidden="true">↗</span></button></form>`;
  }

  function renderProducts(items) {
    const selected = items.find(item => item.id === state.selectedProductId) || items[0];
    state.selectedProductId = selected?.id ?? null;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">THE WELLNESS EDIT</span><h1>Your collection.</h1><p>Keep prices and product details accurate for every visitor.</p></div><button class="admin-outline" type="button" data-admin-action="new-product">+ Add product</button></section><div class="admin-split"><section class="admin-list-panel"><div class="admin-list-head"><strong>${items.length} products</strong><span>Choose an item to edit</span></div><div class="admin-product-list">${items.map(item => `<button type="button" class="admin-product-row${state.selectedProductId === item.id ? ' is-selected' : ''}" data-product-id="${item.id}"><span class="admin-product-thumb">${item.image ? `<img src="${escapeHtml(item.image)}" alt="">` : '✳'}</span><span class="admin-product-meta"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.cat)} · ${money(item.price)}</small></span><span class="admin-product-state ${item.active === false ? 'is-off' : ''}">${item.active === false ? 'Hidden' : item.stockStatus === 'out' ? 'Sold out' : 'Live'}</span></button>`).join('')}</div></section><section class="admin-detail-panel">${productForm(selected)}</section></div>`);
  }

  function statusOptions(current, options) {
    return options.map(([value, label]) => `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`).join('');
  }

  function renderOrders(items) {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">PRODUCT ORDERS</span><h1>Every request,<br><em>considered.</em></h1><p>Confirm stock, the final amount and collection or delivery with each client.</p></div><span class="admin-count-chip">${items.length} requests</span></section><div class="admin-record-list">${items.length ? items.map(order => `<article class="admin-record"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(order.reference || `Order #${order.id}`)}</span><h2>${escapeHtml(order.customerName || 'Customer')}</h2><p>${escapeHtml(order.customerPhone || '')} · ${dateTime(order.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((order.status || 'requested').toLowerCase())}">${escapeHtml(order.status || 'REQUESTED')}</span></div><div class="admin-record-summary"><span>${(order.items || []).map(item => `${escapeHtml(item.productName)} × ${Number(item.quantity) || 1}`).join(' · ') || 'Items to review'}</span><strong>${money(order.knownSubtotal)}${order.hasUnknownPrices ? ' + quote items' : ''}</strong></div><p class="admin-record-detail">${escapeHtml(order.fulfillmentMethod || 'Collection')}${order.deliveryAddress ? ` · ${escapeHtml(order.deliveryAddress)}` : ''}${order.notes ? ` · ${escapeHtml(order.notes)}` : ''}</p><form data-admin-form="order" data-id="${order.id}" class="admin-record-actions"><label>Status<select name="status">${statusOptions(order.status, [['REQUESTED','Requested'],['CONFIRMED','Confirmed'],['AWAITING_PAYMENT','Awaiting payment'],['PAID','Paid'],['FULFILLED','Fulfilled'],['CANCELLED','Cancelled']])}</select></label><label>Payment link<input name="paymentLink" type="url" value="${escapeHtml(order.paymentLink || '')}" placeholder="Add after confirming total"></label><button class="admin-outline" type="submit">Save</button><a class="admin-soft-link" href="${phoneLink(order.customerPhone, `Assalamu alaikum, this is Casa Hijama about your order ${order.reference || ''}.`)}" target="_blank" rel="noopener">WhatsApp ↗</a></form></article>`).join('') : empty('No order requests yet.', 'New requests from the shop will appear here for your team to review.')}</div>`);
  }

  function renderEnquiries(items) {
    const categories = { consultation: 'Consultation', availability: 'Availability', products: 'Products', bookings: 'Bookings', other: 'Other' };
    const ordered = [...items].sort((a, b) => ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[a.status] ?? 3) - ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[b.status] ?? 3));
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">WHATSAPP ENQUIRIES</span><h1>Every conversation<br><em>starts somewhere.</em></h1><p>Review saved enquiries, follow up with each person, and mark progress. WhatsApp opens only when you choose it; no message is sent automatically.</p></div><span class="admin-count-chip">${items.length} enquiries</span></section><div class="admin-record-list">${ordered.length ? ordered.map(item => `<article class="admin-record admin-enquiry"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(item.reference || `Enquiry #${item.id}`)} · ${escapeHtml(categories[item.category] || item.category || 'General')}</span><h2>${escapeHtml(item.name || 'Visitor')}</h2><p>${escapeHtml(item.email || 'No email')}${item.phone ? ` · ${escapeHtml(item.phone)}` : ''} · ${dateTime(item.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((item.status || 'new').toLowerCase())}">${escapeHtml(item.status || 'NEW')}</span></div><p class="admin-enquiry-message">${escapeHtml(item.message || 'No additional message.')}</p><form data-admin-form="enquiry" data-id="${Number(item.id)}" class="admin-record-actions"><label>Follow-up status<select name="status" required>${statusOptions(item.status, [['NEW','New'],['CONTACTED','Contacted'],['RESOLVED','Resolved']])}</select></label><button class="admin-outline" type="submit">Save status</button>${item.phone ? `<a class="admin-soft-link" href="${escapeHtml(phoneLink(item.phone, `Assalamu alaikum, this is Casa Hijama about your enquiry ${item.reference || ''}.`))}" target="_blank" rel="noopener">Reply on WhatsApp ↗</a>` : ''}${item.email ? `<a class="admin-soft-link" href="mailto:${escapeHtml(item.email)}?subject=${encodeURIComponent(`Casa Hijama enquiry ${item.reference || ''}`)}">Reply by email ↗</a>` : ''}</form></article>`).join('') : empty('No enquiries yet.', 'Messages saved through the website will appear here for the Casa team.')}</div>`);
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

  function renderAvailability(services, therapists) {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">YOUR STUDIO RHYTHM</span><h1>Availability.</h1><p>Set each treatment’s session length and the recovery gap before the next appointment. The usual gap is one hour; you can choose 30, 45 or 60 minutes in 15-minute steps.</p></div><button type="button" class="admin-outline" data-admin-view="settings">Opening hours ↗</button></section><div class="admin-two-columns"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">TREATMENTS</span><h2>Services</h2><p>Changing either value recalculates future availability. Existing appointment start times stay in place; a change that overlaps another booking is rejected.</p></div>${services.map(service => `<form class="admin-compact-form" data-admin-form="service" data-id="${service.id}"><label>Service name<input name="name" value="${escapeHtml(service.name)}" required></label><div class="admin-form-row"><label>Session length (minutes)<input name="durationMinutes" type="number" min="15" step="15" value="${service.durationMinutes ?? 60}" required></label><label>Gap after session (minutes)<input name="bufferMinutes" type="number" min="15" step="15" value="${service.bufferMinutes ?? 60}" required></label></div><div class="admin-form-tail"><label><input name="active" type="checkbox" ${service.active !== false ? 'checked' : ''}> Offered</label><button class="admin-outline" type="submit">Save</button></div></form>`).join('')}</section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">YOUR TEAM</span><h2>Therapists</h2></div>${therapists.map(therapist => `<form class="admin-compact-form" data-admin-form="therapist" data-id="${therapist.id}"><label>Therapist name<input name="name" value="${escapeHtml(therapist.name)}" required></label><div class="admin-form-tail"><label><input name="active" type="checkbox" ${therapist.active !== false ? 'checked' : ''}> Accepting requests</label><button class="admin-outline" type="submit">Save</button></div></form>`).join('')}</section></div>`);
  }

  function renderSettings(settings) {
    const hours = typeof settings.opening_hours === 'string' ? JSON.parse(settings.opening_hours || '{}') : (settings.opening_hours || {});
    const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">CASA DETAILS</span><h1>Site settings.</h1><p>Choose what visitors see and when they can request a time.</p></div></section><form class="admin-settings-form" data-admin-form="settings"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">CONTACT</span><h2>WhatsApp and content</h2></div><label>WhatsApp number, with country code<input name="whatsapp_phone" inputmode="tel" value="${escapeHtml(settings.whatsapp_phone || '')}" placeholder="27838738292" required></label><label>Home headline<input name="home_hero_title" value="${escapeHtml(settings.home_hero_title || '')}" maxlength="140"></label><label>Home introduction<textarea name="home_hero_body" rows="3" maxlength="400">${escapeHtml(settings.home_hero_body || '')}</textarea></label><label>Shop introduction<textarea name="shop_intro" rows="3" maxlength="400">${escapeHtml(settings.shop_intro || '')}</textarea></label></section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">APPOINTMENT CALENDAR</span><h2>Opening hours</h2><p>Set the hours shown to visitors. The calendar stays closed until you enable it below.</p></div><div class="admin-hours-list">${days.map((day, index) => { const window = hours[index]?.[0] || []; return `<div class="admin-hours-row"><label class="admin-day-switch"><input name="day-${index}" type="checkbox" ${window.length ? 'checked' : ''}><span>${day}</span></label><label>From<input name="open-${index}" type="time" value="${escapeHtml(window[0] || '09:00')}"></label><label>Until<input name="close-${index}" type="time" value="${escapeHtml(window[1] || '17:00')}"></label></div>`; }).join('')}</div><label class="admin-enable-booking"><input name="booking_enabled" type="checkbox" ${settings.booking_enabled ? 'checked' : ''}><span><strong>Open live slot requests</strong><small>Turn on after services, therapists and hours have been checked.</small></span></label></section><div class="admin-settings-submit"><button class="admin-primary" type="submit">Save site settings <span aria-hidden="true">↗</span></button></div></form>`);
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

  async function load(view) {
    if (state.admin?.mustChangePassword) { renderRequiredPasswordChange(); return; }
    if (view === 'accounts' && !superPortal) return;
    state.view = view;
    state.notice = '';
    shell(`<div class="admin-loading" role="status"><span class="admin-loading-mark" aria-hidden="true">CH</span><p>Loading ${escapeHtml(sections.find(([id]) => id === view)?.[1].toLowerCase() || 'workspace')}…</p></div>`);
    try {
      if (view === 'dashboard') renderDashboard(await api('/api/admin/dashboard'));
      else if (view === 'products') {
        state.payload.products = (await api('/api/admin/products')).products || [];
        renderProducts(state.payload.products);
      }
      else if (view === 'orders') renderOrders((await api('/api/admin/orders')).orders || []);
      else if (view === 'enquiries') renderEnquiries((await api('/api/admin/enquiries')).enquiries || []);
      else if (view === 'body-checkins') renderBodyCheckins((await api('/api/admin/body-checkins')).checkins || []);
      else if (view === 'bookings') {
        const [bookings, services, therapists] = await Promise.all([api('/api/admin/bookings'), api('/api/admin/services'), api('/api/admin/therapists')]);
        renderBookings(bookings.bookings || [], services.services || [], therapists.therapists || []);
      }
      else if (view === 'availability') {
        const [services, therapists] = await Promise.all([api('/api/admin/services'), api('/api/admin/therapists')]);
        renderAvailability(services.services || [], therapists.therapists || []);
      } else if (view === 'settings') renderSettings((await api('/api/admin/settings')).settings || {});
      else if (view === 'accounts') renderAccounts((await api('/api/admin/users')).users || []);
      else if (view === 'security') renderSecurity();
    } catch (error) {
      if (error.status === 401) { state.admin = null; await showLogin('Your session ended. Please sign in again.'); }
      else renderError(error.message);
    }
  }

  root.addEventListener('click', async event => {
    const view = event.target.closest('[data-admin-view]');
    if (view) { await load(view.dataset.adminView); return; }
    const product = event.target.closest('[data-product-id]');
    if (product) { state.selectedProductId = Number(product.dataset.productId); renderProducts(state.payload.products || []); return; }
    const action = event.target.closest('[data-admin-action]')?.dataset.adminAction;
    if (action === 'toggle-field') {
      const input = event.target.closest('.admin-password-wrap')?.querySelector('input');
      if (input) { input.type = input.type === 'password' ? 'text' : 'password'; event.target.textContent = input.type === 'password' ? 'Show' : 'Hide'; event.target.setAttribute('aria-label', `${input.type === 'password' ? 'Show' : 'Hide'} ${input.name.replace(/([A-Z])/g, ' $1').toLowerCase()}`); event.target.setAttribute('aria-pressed', String(input.type === 'text')); }
    }
    if (action === 'new-product') { state.selectedProductId = null; root.querySelector('.admin-detail-panel').innerHTML = productForm(null); root.querySelector('input[name=name]')?.focus(); }
    if (action === 'show-setup' && superPortal) renderSetup();
    if (action === 'show-login') await showLogin();
    if (action === 'retry') await load(state.view);
    if (action === 'logout') {
      try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch { /* Clear local state even if the server is unavailable. */ }
      state.admin = null; state.csrfToken = ''; await showLogin();
    }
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
        await api(`/api/admin/orders/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: data.get('status'), paymentLink: String(data.get('paymentLink') || '').trim() }) });
        await load('orders'); notice('Order updated. Remember to tell the customer about the next step.');
      } else if (kind === 'enquiry') {
        const status = String(new FormData(form).get('status') || '');
        await api(`/api/admin/enquiries/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        await load('enquiries'); notice('Enquiry status saved. Please reply to the visitor directly; no message was sent automatically.');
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
        const data = new FormData(form);
        const payload = kind === 'service' ? { name: String(data.get('name')).trim(), durationMinutes: Number(data.get('durationMinutes')), bufferMinutes: Number(data.get('bufferMinutes')), active: data.has('active') } : { name: String(data.get('name')).trim(), active: data.has('active') };
        const saved = await api(`/api/admin/${kind === 'service' ? 'services' : 'therapists'}/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        await load('availability'); notice(kind === 'service' ? `Treatment saved. Future availability uses its updated length and gap.${saved.clientUpdateNeeded ? ` ${Number(saved.adjustedFutureBookings) || 0} future appointment(s) have an updated end time; please tell affected clients. No message was sent automatically.` : ''}` : 'Therapist saved.');
      } else if (kind === 'settings') {
        const data = new FormData(form);
        const opening_hours = {};
        for (let day = 0; day < 7; day += 1) opening_hours[day] = data.has(`day-${day}`) ? [[data.get(`open-${day}`), data.get(`close-${day}`)]] : [];
        const teamCaptions = Object.fromEntries([1, 2, 3, 4, 5].map(index => [`team_caption_${index}`, String(data.get(`team_caption_${index}`) || '').trim()]));
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ whatsapp_phone: String(data.get('whatsapp_phone')).replace(/\D/g, ''), booking_enabled: data.has('booking_enabled'), opening_hours, home_hero_title: data.get('home_hero_title'), home_hero_body: data.get('home_hero_body'), shop_intro: data.get('shop_intro'), team_title: String(data.get('team_title') || '').trim(), team_body: String(data.get('team_body') || '').trim(), ...teamCaptions }) });
        await load('settings'); notice('Site settings saved.');
      }
    } catch (error) {
      if (kind === 'login' || kind === 'bootstrap') root.querySelector('.admin-login-error').textContent = error.message;
      else {
        notice(error.message, 'error');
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
