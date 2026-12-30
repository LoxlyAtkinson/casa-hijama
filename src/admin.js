import './admin.css';
import './admin-booking-calendar.css';
import './admin-product-media.css';
import { mountProductGuidance } from './admin-product-guidance.js';
import { imageBase64, mountContentEditor, normalizedImage } from './content-editor.js';
import { mountServiceFactsEditor } from './admin-service-facts.js';
import { mountOperations, operationsPage } from './admin-operations.js';
import { safeBusinessProfile, businessDetails } from './business-profile.js';
import { mountTherapistCalendars, hasWorkingHours } from './therapist-calendar.js';
import { mountOrderQuotes } from './admin-order-quotes.js';
import { calendarRange, moveCalendar, renderBookingCalendar } from './admin-booking-calendar.js';
import { mountStaffBookingCreate } from './admin-booking-create.js';
import { mountMonthlyGrowth } from './admin-growth.js';
import { brandLogoMarkup } from './brand-logo.js';
import { packPhotoWithheld } from '../shared/product-media-truth.mjs';
import { spotlightIneligibility, selectSpotlightProduct } from '../shared/product-spotlight.mjs';
import { bodyAreaLabel } from '../shared/body-areas.mjs';

const sections = [
  ['dashboard', 'Overview', '◫'],
  ['monthly-growth', 'Monthly growth', '▥'],
  ['orders', 'Orders', '◈'],
  ['order-quotes', 'Order quotes', '◇'],
  ['enquiries', 'Enquiries', '✉'],
  ['body-checkins', 'Body check-ins', '◉'],
  ['bookings', 'Appointments', '◷'],
  ['notifications', 'Notifications', '✉'],
  ['products', 'Products', '▦'],
  ['availability', 'Booking setup', '◌'],
  ['service-facts', 'Treatment details', '◇'],
  ['content', 'Website content', '▤'],
  ['settings', 'Site settings', '⚙'],
  ['accounts', 'Team accounts', '♙'],
  ['operations', 'Records & activity', '≡'],
  ['security', 'My password', '◇'],
];

const sectionGroups = [
  ['Current work', ['dashboard', 'bookings', 'enquiries', 'body-checkins', 'orders', 'notifications', 'products']],
  ['Manage care and quotes', ['availability', 'service-facts', 'order-quotes']],
  ['Website and studio', ['content', 'settings', 'monthly-growth']],
  ['Account and records', ['accounts', 'operations', 'security']],
];

const maxProductPhotos = 5;
const freshLists = () => ({ selectedOrderId: null, selectedEnquiryId: null, selectedProductId: null, selectedQuoteOrderId: null, notificationIssuesOnly: false, productStockOnly: false, orderRequestsOnly: false, newEnquiriesOnly: false, newCheckinsOnly: false,
  listOffsets: { orders: 0, enquiries: 0, 'body-checkins': 0, notifications: 0, orderNotices: 0, requested: 0 } });
// Page offsets that restart when staff open a section from the menu or the overview.
const sectionLists = { orders: ['orders'], enquiries: ['enquiries'], 'body-checkins': ['body-checkins'],
  notifications: ['notifications', 'orderNotices'], bookings: ['requested'] };

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const money = value => value == null ? 'Price to confirm' : `R${Number(value).toFixed(2)}`;
const dateTime = value => value ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' }) : '—';
const phoneLink = (phone, message) => `https://wa.me/${String(phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;

export function adminPage() {
  const superPortal = location.pathname.replace(/\/$/, '') === '/super-admin';
  return `<header class="admin-topbar"><a class="admin-brand" href="/" aria-label="Casa Hijama home">${brandLogoMarkup('admin')}<span class="admin-brand-role">${superPortal ? 'SUPER ADMIN' : 'STUDIO MANAGEMENT'}</span></a><div class="admin-topbar-actions"><a href="/" class="admin-public-link">View website <span aria-hidden="true">↗</span></a><button class="theme-toggle admin-theme-toggle" type="button" aria-label="Switch theme">◐</button></div></header><main id="admin-root" class="admin-page"><div class="admin-loading" role="status"><span class="admin-loading-mark" aria-hidden="true">CH</span><p>Opening your workspace…</p></div></main>`;
}

export function initAdmin() {
  const root = document.querySelector('#admin-root');
  if (!root) return;
  const portalRole = location.pathname.replace(/\/$/, '') === '/super-admin' ? 'SUPER_ADMIN' : 'STAFF';
  const superPortal = portalRole === 'SUPER_ADMIN';
  const visibleSections = sections.filter(([id]) => !['accounts', 'operations'].includes(id) || superPortal);
  const state = { admin: null, csrfToken: '', view: 'dashboard', payload: {}, ...freshLists(), productRecovery: null, createdTherapistId: null, therapistResultKind: null, rescheduledBookingId: null, bookingCommunication: null, closedDatesDraft: [], bootstrapAvailable: false, notice: '', noticeType: 'success' };
  const initialView = new URLSearchParams(location.search).get('content') === '1' ? 'content' : 'dashboard';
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
    Object.assign(state, freshLists());
    state.productRecovery = null;
    state.bootstrapAvailable = false;
    if (superPortal) {
      try { state.bootstrapAvailable = Boolean((await api('/api/admin/bootstrap-status')).available); }
      catch { state.bootstrapAvailable = false; }
    }
    renderLogin(message);
    if (message.startsWith('Password updated.')) root.querySelector('.admin-login-error')?.classList.add('admin-login-success');
  }

  function navigationGroups() {
    const available = new Map(visibleSections.map(section => [section[0], section]));
    return sectionGroups.map(([group, ids]) => {
      const items = ids.map(id => available.get(id)).filter(Boolean);
      if (!items.length) return '';
      return `<div class="admin-nav-group"><span class="admin-nav-group-label">${group}</span>${items.map(([id, label, icon]) => `<button type="button" class="admin-nav-item${state.view === id ? ' is-current' : ''}" data-admin-view="${id}" ${state.view === id ? 'aria-current="page"' : ''}><span aria-hidden="true">${icon}</span>${label}</button>`).join('')}</div>`;
    }).join('');
  }

  function shell(content) {
    const name = state.admin?.displayName || state.admin?.email?.split('@')[0] || 'Casa team';
    const currentLabel = visibleSections.find(([id]) => id === state.view)?.[1] || 'Overview';
    const nav = navigationGroups();
    // Keep the phone section list open if it was opened while this view was still loading.
    const chooserOpen = Boolean(root.querySelector('.admin-loading') && root.querySelector('.admin-mobile-sections')?.open);
    root.innerHTML = `<div class="admin-shell"><aside class="admin-sidebar"><div class="admin-sidebar-heading"><span class="admin-kicker">${superPortal ? 'SUPER ADMIN' : 'THE CASA WORKSPACE'}</span><strong>${superPortal ? 'Studio control' : 'Studio overview'}</strong></div><nav class="admin-desktop-nav" aria-label="Admin sections">${nav}</nav><details class="admin-mobile-sections"><summary><span>Work area</span><strong>${escapeHtml(currentLabel)}</strong><span class="admin-mobile-sections-cue" aria-hidden="true">⌄</span></summary><nav aria-label="Choose admin section">${nav}</nav></details><button type="button" class="admin-mobile-signout" data-admin-action="logout">Sign out ↗</button><div class="admin-sidebar-bottom"><span class="admin-avatar" aria-hidden="true">${escapeHtml(name.slice(0, 1).toUpperCase())}</span><span class="admin-person"><strong>${escapeHtml(name)}</strong><small>${superPortal ? 'Super Admin' : 'Casa Hijama team'}</small></span><button type="button" class="admin-signout" data-admin-action="logout">Sign out</button></div></aside><div class="admin-main"><div class="admin-main-top"><span class="admin-kicker">CASA HIJAMA / ${escapeHtml(currentLabel.toUpperCase())}</span><span class="admin-today">${new Date().toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', weekday: 'long', day: 'numeric', month: 'long' })}</span></div><div class="admin-feedback" role="status" aria-live="polite" data-type="${state.noticeType}" ${state.notice ? '' : 'hidden'}>${escapeHtml(state.notice)}</div>${content}</div></div>`;
    root.querySelector('.admin-mobile-sections').open = chooserOpen;
    // The menu scrolls inside itself, so bring the current section into its visible part.
    const menu = root.querySelector('.admin-desktop-nav');
    const active = menu?.querySelector('.is-current');
    if (active) menu.scrollTop = active.getBoundingClientRect().top - menu.getBoundingClientRect().top - (menu.clientHeight - active.offsetHeight) / 2;
  }

  function empty(title, body) {
    return `<div class="admin-empty"><span aria-hidden="true">✳</span><h3>${title}</h3><p>${body}</p></div>`;
  }

  function appendListPager(view, kind, count, nextOffset, anchor = '.admin-main > .admin-record-list') {
    const offset = Number(state.listOffsets[kind] || 0);
    const target = root.querySelector(anchor);
    if (!target || (!offset && nextOffset == null)) return;
    const pager = document.createElement('nav');
    pager.className = 'admin-list-pager';
    pager.setAttribute('aria-label', `${kind === 'requested' ? 'Requested appointments' : view === 'notifications' ? (kind === 'orderNotices' ? 'Order' : 'Booking') + ' notices' : view} pages`);
    pager.innerHTML = `<span>${count ? `Records ${offset + 1}–${offset + count}` : 'No records on this page'}</span><div><button type="button" class="admin-outline" data-admin-page-view="${view}" data-admin-page-kind="${kind}" data-admin-page-offset="${Math.max(0, offset - 200)}" ${offset ? '' : 'disabled'}>← ${kind === 'requested' ? 'Sooner' : 'Newer'}</button><button type="button" class="admin-outline" data-admin-page-view="${view}" data-admin-page-kind="${kind}" data-admin-page-offset="${nextOffset == null ? offset : Number(nextOffset)}" ${nextOffset == null ? 'disabled' : ''}>${kind === 'requested' ? 'Later' : 'Older'} →</button></div>`;
    target.after(pager);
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

  function liveBookingPrereqText(prereqs) {
    const missing = [
      !prereqs.hasService && 'an active treatment',
      !prereqs.hasTherapist && 'a therapist with saved working hours',
      !prereqs.hasHours && 'studio weekly hours',
      !prereqs.calendarReconciled && 'reconciliation of existing appointments',
      !prereqs.workerHealthy && 'a working booking email service',
    ].filter(Boolean);
    return missing.length ? `Before live slots open, complete ${missing.join(', ')}. The server also checks the current reviewed offer and therapist eligibility.` : 'Calendar conditions are saved. The server will also check the approved current offer, therapist eligibility and email worker before opening live booking.';
  }

  function capacityReadiness(capacity = {}) {
    return capacity.liveReady ? 'Requests open. Visitors can choose exact times within the saved capacity.'
      : `Requests paused. ${capacity.readinessReason || (capacity.capacityRooms == null ? 'Enter the verified treatment-space count.' : 'Review the live switch and booking prerequisites.')}`;
  }

  function capacityLinks(rows = [], intro = 'Review these appointments, then save your draft again.') {
    if (!rows.length) return '';
    return `<p>${escapeHtml(intro)}</p><div class="admin-capacity-link-list">${rows.map(row => `<button type="button" class="admin-capacity-link" data-capacity-booking-id="${Number(row.id)}"><strong>${escapeHtml(row.reference || `Booking #${row.id}`)}</strong><span>${escapeHtml(row.date || '')} ${escapeHtml(row.time || '')}</span><b aria-hidden="true">Open appointment ↗</b></button>`).join('')}</div>`;
  }

  function renderDashboard(data, settings, notifications, capacity) {
    const configured = Boolean(settings.booking_enabled);
    const worker = emailWorkerHealth(notifications);
    const live = capacity?.liveReady === true && worker.ready;
    const heading = live ? 'Live booking is open.' : configured ? 'Live booking is paused.' : 'Live booking is off.';
    const summary = live ? 'Visitors can request available slots within your saved hours.' : capacityReadiness(capacity);
    // Provisional operational priority; a larger count never outranks a more urgent queue.
    const queues = [
      ['notifications', 'Message issues', data.notificationIssues, 'Failed, uncertain or manual contact', 'admin-stat-card--warm'],
      ['bookings', 'Appointments', data.pendingBookings, 'Awaiting confirmation', 'admin-stat-card--sage'],
      ['orders', 'Order requests', data.pendingOrders, 'Awaiting a reply', ''],
      ['body-checkins', 'Body check-ins', data.newCheckins, 'Private notes to review', 'admin-stat-card--sage'],
      ['enquiries', 'New enquiries', data.newEnquiries, 'Contact requests to review', ''],
      ['products', 'Low stock', data.lowStock, 'Products to review', 'admin-stat-card--warm'],
    ].sort((a, b) => Number(Number(b[2]) > 0) - Number(Number(a[2]) > 0));
    const queueAttributes = view => `data-admin-view="${view}" ${view === 'notifications' ? 'data-admin-notice-filter="issues"' : ''} ${view === 'products' ? 'data-admin-stock-queue' : ''} ${view === 'orders' ? 'data-admin-order-queue' : ''} ${view === 'bookings' ? 'data-admin-booking-queue' : ''} ${['enquiries', 'body-checkins'].includes(view) ? 'data-admin-new-queue' : ''}`;
    const active = queues.filter(([, , count]) => Number(count) > 0);
    const first = active[0];
    const nextActions = active.length
      ? active.slice(0, 3).map(([view, label, count], index) => `<li><button type="button" ${queueAttributes(view)}><span>${String(index + 1).padStart(2, '0')}</span>Review ${escapeHtml(label.toLowerCase())} · ${Number(count)} <b aria-hidden="true">↗</b></button></li>`).join('')
      : '<li><button type="button" data-admin-view="availability"><span>01</span>Review Booking setup <b aria-hidden="true">↗</b></button></li>';
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">STUDIO WORK</span><h1>Needs attention.</h1><p>Open a queue to review its records. Counts show current work, not just items from today.</p>${first ? `<button type="button" class="admin-outline admin-priority-link" ${queueAttributes(first[0])}>Review now: ${escapeHtml(first[1])} · ${Number(first[2])} ↗</button>` : '<p class="admin-no-queues">No queues are waiting. All work areas remain available below.</p>'}</div><a class="admin-soft-link" href="/" target="_blank" rel="noopener">View live website ↗</a></section><section class="admin-booking-state ${live ? 'is-live' : 'is-closed'}"><div><span class="admin-kicker">BOOKING SETUP</span><h2>${heading}</h2><p>${escapeHtml(summary)}</p></div><button type="button" class="admin-outline" data-admin-view="availability">Open Booking setup ↗</button></section><section class="admin-attention" aria-labelledby="admin-attention-title"><div class="admin-attention-heading"><span class="admin-kicker">CURRENT QUEUES</span><h2 id="admin-attention-title">Choose what to review.</h2></div><div class="admin-stat-grid">${queues.map(([view, label, count, help, tone]) => `<button type="button" ${queueAttributes(view)} class="admin-stat-card ${tone}"><span>${escapeHtml(label)}</span><strong>${Number(count || 0)}</strong><small>${escapeHtml(help)} <b aria-hidden="true">↗</b></small></button>`).join('')}</div></section><section class="admin-next-card"><div><span class="admin-kicker">NEXT ACTIONS</span><h2>Keep the studio current.</h2><p>${active.length ? 'Start with the queues above, then check availability and product details before visitors make another request.' : 'No queues are waiting. Check the studio setup before visitors make another request.'}</p></div><ol>${nextActions}</ol></section>`);
  }

  function productForm(product) {
    const p = product || {};
    const spotlightIssue = p.id ? spotlightIneligibility(p) : null;
    const spotlightHelp = p.featured && spotlightIssue
      ? `This product cannot appear in the spotlight now. ${spotlightIssue} Saving its details will return the spotlight to an automatic eligible choice.`
      : spotlightIssue ? `To place this product in the spotlight: ${spotlightIssue}`
      : 'Choose this product for the Shop spotlight. Saving it replaces the previous choice; uncheck to return to an automatic eligible choice.';
    const categoryOptions = (state.payload.productCategories || []).filter(item => item.active || item.slug === p.cat)
      .map(item => `<option value="${escapeHtml(item.slug)}" ${p.cat === item.slug ? 'selected' : ''}>${escapeHtml(item.label)}</option>`).join('');
    return `<form class="admin-edit-form" data-admin-form="product" data-id="${p.id ?? ''}"><div class="admin-form-head"><span class="admin-kicker">${p.id ? `PRODUCT ${p.id}` : 'NEW PRODUCT'}</span><h2>${p.id ? 'Edit product' : 'Add product'}</h2></div><label>Product name<input name="name" required maxlength="160" value="${escapeHtml(p.name)}"></label><div class="admin-form-row"><label>Category<select name="cat">${categoryOptions}</select></label><label>Price (ZAR)<input name="price" type="number" min="0" step="0.01" value="${p.price ?? ''}" placeholder="Leave blank to confirm"></label></div><label>Product description<textarea name="desc" rows="6" maxlength="4000">${escapeHtml(p.desc)}</textarea></label><div class="admin-product-image-field"><div class="admin-product-image-preview" aria-label="Current product image">${p.image ? `<img src="${escapeHtml(p.image)}" alt="Current image for ${escapeHtml(p.name || 'product')}">` : '<span>No product photo selected</span>'}</div><div><label>Main product photo<input name="productPhoto" type="file" accept="image/jpeg,image/png,image/webp" ${p.image ? '' : 'required'}></label><label>Photo description<input name="photoAlt" maxlength="160" value="${escapeHtml(p.photoAlt || p.name || '')}" placeholder="Describe what the product photo shows"></label><p class="admin-product-image-help">Choose a JPG, PNG or WebP photo without printed prices or promotional claims. Casa converts it to WebP, removes camera metadata and saves it in the media library when you save this product.</p><p class="admin-main-withheld" ${p.image && packPhotoWithheld(p) ? '' : 'hidden'}>Visitors do not see this photo, because the pack shows an old price or a different size. The Shop card shows a placeholder until you choose another main photo.</p><p class="admin-product-image-status" role="status" aria-live="polite"></p></div></div><fieldset class="admin-gallery"><legend>More photos</legend><p class="admin-product-image-help">Up to ${maxProductPhotos} photos per product. Visitors see the main photo in the Shop and all photos when they open the product.</p><ol class="admin-gallery-list">${galleryRows(p.images || [], p)}</ol><p class="admin-gallery-count">${galleryCount(p.images?.length || 0)}</p><label>Add photos<input name="galleryPhotos" type="file" accept="image/jpeg,image/png,image/webp" multiple ${p.images?.length ? '' : 'disabled'}></label><p class="admin-gallery-status" role="status" aria-live="polite">${p.images?.length ? '' : 'Choose the main product photo first. Then add more photos here.'}</p></fieldset><div class="admin-form-row"><label>Stock status<select name="stockStatus"><option value="available" ${p.stockStatus === 'available' ? 'selected' : ''}>Available</option><option value="low" ${p.stockStatus === 'low' ? 'selected' : ''}>Low stock</option><option value="unavailable" ${p.stockStatus === 'unavailable' ? 'selected' : ''}>Unavailable</option></select></label><label>Quantity on hand<input name="stockQuantity" type="number" min="0" step="1" value="${p.stockQuantity ?? ''}" placeholder="Not tracked"></label></div><div class="admin-check-row"><label><input name="active" type="checkbox" ${p.active !== false ? 'checked' : ''}> Visible in shop</label><label><input name="featured" type="checkbox" ${p.featured ? 'checked' : ''}> Show in Shop spotlight</label></div><p class="admin-spotlight-help">${escapeHtml(spotlightHelp)}</p><button class="admin-primary" type="submit">Save product <span aria-hidden="true">↗</span></button></form>`;
  }

  const needsStockReview = item => item.active !== false && item.stockQuantity != null
    && item.availableQuantity != null && Number(item.availableQuantity) <= 3;
  function focusQueueRecord() {
    const heading = root.querySelector('[data-queue-focus]');
    heading?.scrollIntoView({ block: 'start', behavior: 'instant' });
    heading?.focus({ preventScroll: true });
  }
  function decorateRecordQueue(view, count) {
    const labels = {
      orders: ['Order requests.', 'Review requested orders before confirming stock and the final amount.', 'Show all orders'],
      enquiries: ['New enquiries.', 'Follow up on new enquiries. No message is sent automatically.', 'Show all enquiries'],
      'body-checkins': ['New body check-ins.', 'Review new private notes and contact each visitor directly.', 'Show all check-ins'],
    };
    const [title, intro, exit] = labels[view];
    const heading = root.querySelector('.admin-page-heading');
    const h1 = heading?.querySelector('h1');
    if (!h1) return;
    h1.textContent = title;
    h1.dataset.queueFocus = '';
    h1.tabIndex = -1;
    heading.querySelector('p').textContent = intro;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'admin-outline admin-show-all';
    button.dataset.adminAction = 'show-all-queue';
    button.dataset.queueView = view;
    button.textContent = exit;
    heading.querySelector('div')?.append(button);
    if (!count) {
      const panel = root.querySelector('.admin-record-list .admin-empty');
      if (panel) {
        panel.querySelector('h3').textContent = `No ${title.toLowerCase().replace(/\.$/, '')} right now.`;
        panel.querySelector('p').textContent = `New records will appear here. ${exit} to review earlier work.`;
      }
    }
  }

  // Photos being edited, main photo first: { url } once saved, { file, preview } until then.
  const galleries = new WeakMap();
  const galleryOf = form => {
    if (!galleries.has(form)) galleries.set(form, (state.payload.products?.find(item => item.id === Number(form.dataset.id))?.images || []).map(({ url, alt }) => ({ url, alt })));
    const photos = galleries.get(form);
    if (photos[0]) photos[0].alt = form.elements.photoAlt.value.trim();
    form.querySelectorAll('[data-gallery-alt]').forEach(input => { photos[Number(input.dataset.galleryAlt)].alt = input.value.trim(); });
    return photos;
  };

  function productDraftOf(form, photos = galleryOf(form)) {
    const fields = ['name', 'cat', 'desc', 'price', 'stockStatus', 'stockQuantity'];
    return {
      id: form.dataset.id || null,
      values: Object.fromEntries(fields.map(field => [field, form.elements[field].value])),
      active: form.elements.active.checked,
      featured: form.elements.featured.checked,
      photos: photos.map(photo => ({ ...photo })),
    };
  }

  function keepResumedProductDraft() {
    const form = root.querySelector('form[data-product-recovery-draft]');
    if (form && state.productRecovery) state.productRecovery.draft = productDraftOf(form);
  }

  function productRecoveryBanner() {
    const recovery = state.productRecovery;
    if (!recovery) return '';
    const title = recovery.draft.id ? `Product #${recovery.draft.id}` : `New product “${recovery.draft.values.name || 'unnamed'}”`;
    const checkResult = recovery.checkError
      ? 'The product list could not be refreshed. Your draft is still available; try checking again.'
      : recovery.missingRecord
      ? 'The refreshed list has no record with this product ID. Your draft remains here; verify the record before any new save.'
      : recovery.checked && recovery.draft.id
      ? 'The current saved record is shown in Products. Compare it with your draft before choosing another save.'
      : recovery.checked
      ? `${recovery.possibleMatches} possible same-name product${recovery.possibleMatches === 1 ? '' : 's'} in the refreshed list. A matching name alone cannot confirm this save; review Products and Shop before another save.`
      : 'The save response was uncertain. Check the current product list before another save.';
    return `<section class="admin-product-recovery" role="status" aria-live="polite" aria-labelledby="admin-product-recovery-title"><div><span class="admin-kicker">SAVE NEEDS A CHECK</span><h2 id="admin-product-recovery-title">${escapeHtml(title)} may already be saved.</h2><p>${escapeHtml(checkResult)}</p></div><div class="admin-product-recovery-actions"><button type="button" class="admin-outline" data-admin-action="check-product-save">Check Products ↻</button><button type="button" class="admin-soft-link" data-admin-action="resume-product-draft">Resume draft ↗</button></div></section>`;
  }

  function resumeProductDraft() {
    const recovery = state.productRecovery;
    if (!recovery) return;
    const product = recovery.draft.id ? state.payload.products?.find(item => Number(item.id) === Number(recovery.draft.id)) : null;
    if (recovery.draft.id && !product) {
      recovery.missingRecord = recovery.checked;
      renderProducts(state.payload.products || []);
      const heading = root.querySelector('#admin-product-recovery-title');
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      return;
    }
    const detail = root.querySelector('.admin-detail-panel');
    if (!detail) return;
    detail.innerHTML = productForm(product || null);
    const form = detail.querySelector('form[data-admin-form="product"]');
    form.dataset.productRecoveryDraft = 'true';
    for (const [field, value] of Object.entries(recovery.draft.values)) form.elements[field].value = value;
    form.elements.active.checked = recovery.draft.active;
    form.elements.featured.checked = recovery.draft.featured;
    galleries.set(form, recovery.draft.photos.map(photo => ({ ...photo })));
    renderGallery(form);
    form.querySelector('button[type="submit"]')?.insertAdjacentHTML('beforebegin', `<p class="admin-product-save-feedback" role="alert">${recovery.checked ? 'Review the refreshed product list and Shop before deliberately saving this draft again.' : 'Check Products before saving this draft again.'}</p>`);
    if (!recovery.checked) form.querySelector('button[type="submit"]').disabled = true;
    form.scrollIntoView({ block: 'start' });
    form.elements.name.focus({ preventScroll: true });
  }

  async function checkProductSave() {
    const recovery = state.productRecovery;
    if (!recovery) return;
    keepResumedProductDraft();
    const viewSequence = loadSequence;
    try {
      const catalogue = await api('/api/admin/products');
      if (state.productRecovery !== recovery) return;
      state.payload.products = catalogue.products || [];
      state.payload.productCategories = catalogue.categories || [];
      recovery.checked = true;
      recovery.checkError = false;
      recovery.missingRecord = Boolean(recovery.draft.id && !state.payload.products.some(item => Number(item.id) === Number(recovery.draft.id)));
      recovery.possibleMatches = state.payload.products.filter(item => String(item.name || '').trim().toLowerCase() === recovery.draft.values.name.trim().toLowerCase()).length;
      if (recovery.draft.id) state.selectedProductId = Number(recovery.draft.id);
      if (state.view === 'products' && loadSequence === viewSequence) renderProducts(state.payload.products);
    } catch {
      if (state.productRecovery !== recovery) return;
      recovery.checkError = true;
      const current = state.view === 'products' && loadSequence === viewSequence ? root.querySelector('.admin-product-recovery') : null;
      if (current) current.outerHTML = productRecoveryBanner();
    }
    const heading = root.querySelector('#admin-product-recovery-title');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); heading.scrollIntoView({ block: 'nearest' }); }
  }

  function galleryRows(photos, product) {
    return photos.slice(1).map((photo, offset) => {
      const index = offset + 1;
      const number = index + 1;
      return `<li class="admin-gallery-item"><span class="admin-gallery-thumb"><img src="${escapeHtml(photo.preview || photo.url)}" alt=""></span><label>Photo ${number} description<input data-gallery-alt="${index}" maxlength="160" required value="${escapeHtml(photo.alt || '')}" placeholder="Describe what this photo shows"></label>${packPhotoWithheld({ ...product, image: photo.url }) ? '<p class="admin-gallery-withheld">Visitors do not see this photo, because the pack shows an old price or a different size.</p>' : ''}<div class="admin-gallery-actions"><button type="button" data-gallery-action="main" data-index="${index}" aria-label="Make photo ${number} the main photo">Make main</button><button type="button" data-gallery-action="up" data-index="${index}" aria-label="Move photo ${number} earlier" ${index === 1 ? 'disabled' : ''}>↑</button><button type="button" data-gallery-action="down" data-index="${index}" aria-label="Move photo ${number} later" ${number === photos.length ? 'disabled' : ''}>↓</button><button type="button" data-gallery-action="remove" data-index="${index}" aria-label="Remove photo ${number}">Remove</button></div></li>`;
    }).join('');
  }

  function galleryCount(count) {
    const usage = state.payload.mediaUsage;
    return `${count} of ${maxProductPhotos} photos used for this product.${usage ? ` The shared photo library holds ${usage.items} of ${usage.maxItems} photos and ${(usage.bytes / 1e6).toFixed(1)} of ${usage.maxBytes / 1e6} MB.` : ''}`;
  }

  function renderGallery(form, message = '') {
    const photos = galleries.get(form);
    const [main] = photos;
    const product = { name: form.elements.name.value, desc: form.elements.desc.value };
    if (main) {
      const img = document.createElement('img');
      img.src = main.preview || main.url;
      img.alt = main.preview ? 'New product photo preview' : `Current image for ${form.elements.name.value || 'product'}`;
      form.querySelector('.admin-product-image-preview').replaceChildren(img);
      form.elements.photoAlt.value = main.alt;
      form.elements.photoAlt.setCustomValidity('');
    }
    form.elements.productPhoto.required = !main;
    form.elements.galleryPhotos.disabled = !main;
    form.querySelector('.admin-gallery-list').innerHTML = galleryRows(photos, product);
    form.querySelector('.admin-main-withheld').hidden = !main || !packPhotoWithheld({ ...product, image: main.url });
    form.querySelector('.admin-gallery-count').textContent = galleryCount(photos.length);
    form.querySelector('.admin-gallery-status').textContent = message;
  }

  const previewPhoto = file => new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10_000_000) {
      reject(new Error('Choose a JPG, PNG or WebP photo under 10 MB.'));
      return;
    }
    const unreadable = () => reject(new Error('This photo cannot be opened. Choose another file.'));
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.src = String(reader.result);
      image.decode().then(() => resolve(image.src), unreadable);
    };
    reader.onerror = unreadable;
    reader.readAsDataURL(file);
  });

  // While photos are read or saved, nothing in the form can change, so no edit is lost behind "Product saved".
  function lockForm(form) {
    const controls = [...form.elements].filter(control => !control.disabled);
    controls.forEach(control => { control.disabled = true; });
    return () => controls.forEach(control => { control.disabled = false; });
  }

  async function addGalleryPhotos(form, files) {
    const photos = galleryOf(form);
    const refused = [];
    let added = 0;
    let overLimit = 0;
    const release = lockForm(form);
    for (const file of files) {
      if (photos.length >= maxProductPhotos) { overLimit += 1; continue; }
      try { photos.push({ file, preview: await previewPhoto(file), alt: '' }); added += 1; }
      catch (error) { refused.push(`${file.name}: ${error.message}`); }
    }
    release();
    if (!form.isConnected) return;
    renderGallery(form, [added ? `${added} photo${added === 1 ? '' : 's'} ready. Describe ${added === 1 ? 'it' : 'each one'}, then save the product.` : '',
      overLimit ? `A product can have up to ${maxProductPhotos} photos, so ${overLimit} ${overLimit === 1 ? 'was' : 'were'} not added. Remove a photo first.` : '', ...refused].filter(Boolean).join(' '));
    ([...form.querySelectorAll('[data-gallery-alt]'), form.elements.photoAlt].find(input => added && !input.value) || form.elements.galleryPhotos).focus();
  }

  function changeGallery(form, action, index) {
    const photos = galleryOf(form);
    const [photo] = photos.splice(index, 1);
    const target = action === 'main' ? 0 : action === 'up' ? index - 1 : index + 1;
    if (action !== 'remove') photos.splice(target, 0, photo);
    if (action === 'main') form.elements.productPhoto.value = '';
    renderGallery(form, action === 'remove' ? `Photo ${index + 1} removed. Save the product to keep this change.`
      : action === 'main' ? `Photo ${index + 1} is now the main photo. Save the product to keep this change.` : `Moved to place ${target + 1}. Save the product to keep this change.`);
    const next = action === 'up' || action === 'down' ? [...form.querySelectorAll(`[data-index="${target}"]:enabled`)].sort((a, b) => Number(b.dataset.galleryAction === action) - Number(a.dataset.galleryAction === action))[0]
      : action === 'main' ? form.elements.photoAlt : form.elements.galleryPhotos;
    next?.focus();
  }

  // Uploads new photos, then saves the product. If either fails, photos uploaded in this attempt are taken out of the library again.
  async function saveProductWithPhotos(form, photos, save) {
    const status = form.querySelector('.admin-product-image-status');
    const uploaded = [];
    const pending = photos.filter(photo => photo.file).length;
    const release = lockForm(form);
    let saving = false;
    try {
      const images = [];
      for (const [index, photo] of photos.entries()) {
        let { url } = photo;
        if (photo.file) {
          status.textContent = `Preparing and uploading photo ${uploaded.length + 1} of ${pending}…`;
          const prepared = await normalizedImage(photo.file).catch(error => { throw new Error(`Photo ${index + 1} (${photo.file.name}) could not be prepared, so the product was not saved. ${error.message}`); });
          const saved = await api('/api/admin/media', { method: 'POST', body: JSON.stringify({ name: photo.file.name, alt: photo.alt, mimeType: 'image/webp', dataBase64: await imageBase64(prepared) }) });
          uploaded.push(saved.id);
          url = saved.url;
        }
        images.push({ url, alt: photo.alt, main: index === 0 });
      }
      if (pending) status.textContent = 'Photos uploaded. Saving product details…';
      saving = true;
      return await save(images);
    } catch (error) {
      // A clean-up that never answers must not keep the form locked without a message.
      const cleanup = await Promise.allSettled(uploaded.map(id => api(`/api/admin/media/${id}`, { method: 'DELETE', signal: AbortSignal.timeout(10_000) })));
      const failed = cleanup.filter(result => result.status === 'rejected');
      status.textContent = '';
      if (failed.some(result => result.reason?.code === 'MEDIA_IN_USE')) error.message = 'The reply was lost, but the product was saved with its new photos. Open Products again to see it before making more changes.';
      else {
        // fetch reports a lost connection as a TypeError. Once the save was sent, only a completed clean-up proves it did not happen.
        const connectionLost = error instanceof TypeError;
        const gatewayReply = !error.code && error.status >= 500 && error.status <= 599;
        const uncertainSave = saving && (connectionLost || gatewayReply);
        const savedName = form.elements.name.defaultValue;
        if (uncertainSave) {
          error.productOutcomeUncertain = true;
          error.message = 'Casa cannot confirm whether this product was saved. Check Products before saving again.';
        }
        else if (!form.isConnected) error.message = `Your changes to ${savedName ? `“${savedName}”` : 'the new product'} were not saved and are no longer on this page. Please enter them again.`;
        else if (connectionLost) error.message = 'The connection was lost, so the product was not saved. Your changes are still on this page. Check the connection, then save again.';
        else if (error.status === 429) error.message = 'Too many photos were uploaded in the last hour. The product was not saved. Keep this page open and try again later.';
        else if (error.code === 'MEDIA_LIBRARY_FULL') error.message = 'The shared photo library is full, so the product was not saved. Delete an unused image in Website content, then try again.';
        if (failed.length) error.message += ` ${failed.length} uploaded photo${failed.length === 1 ? '' : 's'} could not be removed again; delete unused images in Website content.`;
      }
      throw error;
    } finally { release(); }
  }

  function categoryManager() {
    const categories = state.payload.productCategories || [];
    return `<details class="admin-category-manager"><summary><span><strong>Organise categories</strong><small>${categories.length} saved · names and order appear in the public Shop</small></span><span aria-hidden="true">＋</span></summary><div class="admin-category-manager-body"><p>Rename or reorder a collection here. Its identifier stays fixed so existing product links remain stable. Move visible products before hiding a category.</p><div class="admin-category-list">${categories.map(item => `<details class="admin-category-item"><summary><strong>${escapeHtml(item.label)}</strong><small>${item.productCount} products · ${item.active ? 'shown' : 'hidden'}</small></summary><form data-admin-form="product-category" data-slug="${escapeHtml(item.slug)}" class="admin-category-row"><div class="admin-category-identity"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.slug)} · ${item.productCount} products</small></div><label>Name<input name="label" maxlength="80" required value="${escapeHtml(item.label)}"></label><label>Description<input name="description" maxlength="240" value="${escapeHtml(item.description)}" placeholder="What belongs here?"></label><label>Order<input name="sortOrder" type="number" min="0" max="10000" required value="${item.sortOrder}"></label><label class="admin-category-visible"><input name="active" type="checkbox" ${item.active ? 'checked' : ''}> Show in Shop</label><button class="admin-outline" type="submit">Save category</button></form></details>`).join('')}</div><details class="admin-category-item admin-category-new"><summary><strong>＋ Add a category</strong></summary><form data-admin-form="product-category" class="admin-category-row"><div class="admin-category-identity"><strong>Add a category</strong><small>Choose a short, clear name.</small></div><label>Name<input name="label" maxlength="80" required placeholder="e.g. Herbal teas"></label><label>Description<input name="description" maxlength="240" placeholder="What belongs here?"></label><label>Order<input name="sortOrder" type="number" min="0" max="10000" required value="${categories.length * 10}"></label><label class="admin-category-visible"><input name="active" type="checkbox" checked> Show in Shop</label><button class="admin-outline" type="submit">Add category</button></form></details></div></details>`;
  }

  function spotlightSummary(items) {
    const marked = items.filter(item => item.featured);
    const shown = selectSpotlightProduct(items);
    const selected = shown?.featured ? shown : null;
    const heading = shown ? `${selected ? 'Selected' : 'Automatic'}: ${shown.name}` : 'No eligible product yet';
    const guidance = marked.length > 1
      ? 'More than one product is marked. Choose one in its product form and save to make the spotlight unambiguous.'
      : marked.length && !selected
      ? 'The marked product is no longer eligible. The Shop uses an automatic eligible choice until you save a new selection.'
      : selected
      ? 'This product appears in the Shop spotlight. Select another product below to replace it.'
      : 'The Shop chooses an eligible product automatically. Select a product below to choose the focus yourself.';
    return `<section class="admin-spotlight-summary" aria-labelledby="admin-spotlight-title"><div><span class="admin-kicker">SHOP SPOTLIGHT</span><h2 id="admin-spotlight-title">${escapeHtml(heading)}</h2><p>${escapeHtml(guidance)}</p></div><a class="admin-soft-link" href="/products" target="_blank" rel="noopener">View Shop ↗</a></section>`;
  }

  function renderProducts(items) {
    const shown = state.productStockOnly ? items.filter(needsStockReview) : items;
    const selected = shown.find(item => item.id === state.selectedProductId) || shown[0];
    state.selectedProductId = selected?.id ?? null;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">THE WELLNESS EDIT</span><h1>Your collection.</h1><p>Keep prices and product details accurate for every visitor.</p></div><button class="admin-outline" type="button" data-admin-action="new-product">+ Add product</button></section>${productRecoveryBanner()}${categoryManager()}${spotlightSummary(items)}<div class="admin-split"><section class="admin-list-panel"><div class="admin-list-head"><strong>${items.length} products</strong><span>Choose an item to edit</span></div><div class="admin-product-list">${items.map(item => `<button type="button" class="admin-product-row${state.selectedProductId === item.id ? ' is-selected' : ''}" data-product-id="${item.id}" aria-pressed="${state.selectedProductId === item.id}"><span class="admin-product-thumb">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy" decoding="async">` : '✳'}</span><span class="admin-product-meta"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml((state.payload.productCategories || []).find(category => category.slug === item.cat)?.label || item.cat)} · ${money(item.price)}</small></span><span class="admin-product-state ${item.active === false ? 'is-off' : ''}">${item.active === false ? 'Hidden' : item.stockStatus === 'out' ? 'Sold out' : 'Live'}</span></button>`).join('')}</div></section><section class="admin-detail-panel">${productForm(selected)}</section></div>`);
    if (state.productStockOnly) {
      const heading = root.querySelector('.admin-page-heading');
      const title = heading.querySelector('h1');
      title.textContent = 'Stock to review.';
      heading.querySelector('p').textContent = 'These visible products have three or fewer units not held for orders. Update their stock details here.';
      const showAll = document.createElement('button');
      showAll.type = 'button'; showAll.className = 'admin-outline admin-show-all';
      showAll.dataset.adminAction = 'show-all-queue'; showAll.dataset.queueView = 'products'; showAll.textContent = 'Show all products';
      const add = heading.querySelector('[data-admin-action="new-product"]');
      const actions = document.createElement('div'); actions.className = 'admin-queue-actions';
      add.before(actions); actions.append(showAll, add);
      const shownIds = new Set(shown.map(item => Number(item.id)));
      root.querySelectorAll('.admin-product-row').forEach(row => { if (!shownIds.has(Number(row.dataset.productId))) row.remove(); });
      const listHead = root.querySelector('.admin-list-head strong');
      if (listHead) { listHead.textContent = `${shown.length} product${shown.length === 1 ? '' : 's'} to review`; listHead.dataset.queueFocus = ''; listHead.tabIndex = -1; listHead.setAttribute('role', 'heading'); listHead.setAttribute('aria-level', '2'); }
      if (!shown.length) root.querySelector('.admin-split').innerHTML = '<section class="admin-empty admin-product-review-empty" data-queue-focus tabindex="-1"><h2>No stock reviews right now.</h2><p>Products with three or fewer available units will appear here. Open the full collection for other edits.</p></section>';
    }
    root.querySelector('form[data-admin-form="product"] button[type="submit"]')?.insertAdjacentHTML('beforebegin', '<p class="admin-product-save-feedback" role="alert" hidden></p>');
    if (selected?.id) mountProductGuidance(root.querySelector('.admin-detail-panel'), selected, api);
    root.querySelectorAll('.admin-product-row').forEach(row => {
      const product = items.find(item => Number(item.id) === Number(row.dataset.productId));
      if (product?.active !== false && (product?.stockStatus === 'unavailable' || product?.availableQuantity === 0)) {
        row.querySelector('.admin-product-state').textContent = 'Sold out';
      }
      else if (product && needsStockReview(product)) row.querySelector('.admin-product-state').textContent = 'Low stock';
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
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">PRODUCT ORDERS</span><h1>Every request,<br><em>considered.</em></h1><p>Confirm stock, the final amount and collection or delivery with each client.</p></div><span class="admin-count-chip">${items.length} on this page</span></section>${state.selectedOrderId ? '<button type="button" class="admin-outline admin-orders-back" data-admin-orders-all>← Back to all orders</button>' : ''}<div class="admin-record-list">${items.length ? items.map(order => `<article class="admin-record" id="admin-order-${Number(order.id)}"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(order.reference || `Order #${order.id}`)}</span><h2>${escapeHtml(order.customerName || 'Customer')}</h2><p>${escapeHtml(order.customerPhone || '')} · ${dateTime(order.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((order.status || 'requested').toLowerCase())}">${escapeHtml(order.status || 'REQUESTED')}</span></div><div class="admin-record-summary"><span>${(order.items || []).map(item => `${escapeHtml(item.productName)} × ${Number(item.quantity) || 1}` ).join(' · ') || 'Items to review'}</span><strong>${money(order.knownSubtotal)}${order.hasUnknownPrices ? ' + quote items' : ''}</strong></div><p class="admin-record-detail">${escapeHtml(order.fulfillmentMethod || 'Collection')}${order.deliveryAddress ? ` · ${escapeHtml(order.deliveryAddress)}` : ''}${order.notes ? ` · ${escapeHtml(order.notes)}` : ''}</p><form data-admin-form="order" data-id="${order.id}" class="admin-record-actions"><label>Status<select name="status">${statusOptions(order.status, [['REQUESTED','Requested'],['CONFIRMED','Confirmed'],['AWAITING_PAYMENT','Awaiting payment'],['PAID','Paid'],['FULFILLED','Fulfilled'],['CANCELLED','Cancelled']])}</select></label><label>Payment link<input name="paymentLink" type="url" value="${escapeHtml(order.paymentLink || '')}" placeholder="Add after confirming total"></label><button class="admin-outline" type="submit">Save</button><a class="admin-soft-link" href="${phoneLink(order.customerPhone, `Assalamu alaikum, this is Casa Hijama about your order ${order.reference || ''}.`)}" target="_blank" rel="noopener">WhatsApp ↗</a></form></article>`).join('') : empty('No order requests yet.', 'New requests from the shop will appear here for your team to review.')}</div>`);
    items.forEach(order => {
      const form = root.querySelector(`form[data-admin-form="order"][data-id="${Number(order.id)}"]`);
      if (!form) return;
      form.insertAdjacentHTML('beforeend', '<p class="admin-section-feedback" role="alert" hidden></p>');
      form.closest('article')?.setAttribute('id', `admin-order-${Number(order.id)}`);
      const job = order.orderNotice;
      const label = job?.status === 'MANUAL_CONTACT' ? 'Manual contact needed'
        : job?.status === 'HELD' ? 'Completion email held'
        : job?.status === 'ACCEPTED' ? 'Gateway accepted the email; inbox receipt unverified'
        : job?.status === 'FAILED' ? 'Email failed before handoff; review and reissue'
        : job?.status === 'UNKNOWN' ? 'Email outcome uncertain; duplicate risk'
        : job?.issue === 'STAFF_HANDLED' ? 'Handled by staff'
        : job?.status === 'OBSOLETE' ? 'Earlier email is obsolete after order changes'
        : order.status === 'FULFILLED' ? 'No automatic completion email recorded' : null;
      if (label) form.insertAdjacentHTML('afterend', `<section class="admin-order-notice admin-panel" aria-label="Order completion communication"><span class="admin-kicker">CUSTOMER CONTACT</span><h3>${escapeHtml(label)}</h3><p>${job?.status === 'MANUAL_CONTACT' ? 'No email was saved for this order. Contact the customer directly using the details above.' : job?.status === 'HELD' ? 'The completion record was saved. This email has not been sent; the order sender is awaiting approval.' : job?.status === 'ACCEPTED' ? 'The gateway accepted the email. Ask the customer to check their inbox if confirmation is important.' : job?.issue === 'STAFF_HANDLED' ? 'Staff marked this message as handled. That did not send an email.' : 'Review the order and notification history before contacting the customer.'}</p><button type="button" class="admin-soft-link" data-admin-view="notifications">View notification history ↗</button></section>`);
    });
    items.forEach(order => {
      if (!order.providerPayment) return;
      const form = root.querySelector(`form[data-admin-form="order"][data-id="${Number(order.id)}"]`);
      if (!form) return;
      const note = document.createElement('p');
      note.className = 'admin-record-detail';
      const paymentState = order.providerPayment.state;
      const provenance = paymentState === 'SUCCEEDED' ? 'Paid by a signed provider notice.'
        : paymentState === 'RECONCILED_PAID' ? 'A Super Admin recorded payment after checking the provider; see the audit record.'
        : paymentState === 'RECONCILED_CANCELLED' ? 'A Super Admin recorded no charge or refund and closed this checkout; see the audit record.'
        : order.status === 'PAYMENT_REVIEW' ? 'Payment is uncertain. Keep stock held and check the provider before changing the order.'
        : 'A signed provider notice is still needed to confirm payment. Manual Paid and Cancelled are locked while checkout is active.';
      note.textContent = `Hosted test checkout: ${paymentState.replaceAll('_', ' ').toLowerCase()} · ${money(order.providerPayment.amount)}${order.providerPayment.issue ? ` · Review: ${order.providerPayment.issue.replaceAll('_', ' ').toLowerCase()}` : ''}. ${provenance}`;
      form.before(note);
    });
    const allowed = { REQUESTED: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['AWAITING_PAYMENT', 'CANCELLED'], AWAITING_PAYMENT: ['PAID', 'CANCELLED'], PAID: ['FULFILLED'], FULFILLED: [], CANCELLED: [] };
    items.forEach(order => {
      const form = root.querySelector(`form[data-admin-form="order"][data-id="${Number(order.id)}"]`);
      if (!form) return;
      if (order.status === 'CANCELLED' && order.providerPayment?.state === 'RECONCILED_CANCELLED') {
        form.hidden = true;
        const closed = document.createElement('p');
        closed.className = 'admin-record-detail';
        closed.textContent = 'Closed after provider review. The recorded outcome and reference remain in Records & activity.';
        form.after(closed);
        return;
      }
      if (order.status === 'PAYMENT_REVIEW') {
        form.hidden = true;
        const panel = document.createElement('section');
        panel.className = 'admin-payment-review';
        panel.innerHTML = `<h3>Payment needs provider review.</h3><p>Keep these items held until Casa checks the provider record for this checkout. Do not ask the customer to pay again while the result is uncertain.</p>${state.admin?.role !== 'SUPER_ADMIN'
          ? '<p>A Super Admin must reconcile this order after checking the provider.</p>'
          : `<form data-admin-form="payment-reconcile" data-id="${Number(order.id)}"><label>Verified provider result<select name="providerStatus" required><option value="">Choose result</option><option value="PAID">Paid: exact amount received</option><option value="NO_CHARGE">No charge: cancel order</option><option value="REFUNDED">Refund complete: cancel order</option></select></label><label>Provider payment or support reference<input name="providerReference" maxlength="120" required placeholder="Provider transaction or support case"></label><label data-review-amount>Amount received (ZAR)<input name="amount" type="number" min="0.01" max="9999999.99" step="0.01" placeholder="0.00"></label><label data-review-refund>Refund reference<input name="refundReference" maxlength="120" placeholder="Provider refund ID"></label><label class="admin-review-check"><input type="checkbox" name="acknowledgeProviderChecked" required> I checked the provider record and matched this outcome to the order.</label><button type="submit" class="admin-outline">Record reviewed outcome</button><p class="admin-section-feedback" role="alert" hidden></p></form>`}`;
        form.after(panel);
        const review = panel.querySelector('form[data-admin-form="payment-reconcile"]');
        if (review) {
          const toggle = () => {
            const choice = review.elements.providerStatus.value;
            const paid = choice === 'PAID';
            const refund = choice === 'REFUNDED';
            review.querySelector('[data-review-amount]').hidden = !paid;
            review.elements.amount.required = paid;
            review.querySelector('[data-review-refund]').hidden = !refund;
            review.elements.refundReference.required = refund;
          };
          review.elements.providerStatus.addEventListener('change', toggle);
          toggle();
        }
        return;
      }
      form.dataset.currentStatus = order.status;
      form.dataset.reference = order.reference || `Order #${order.id}`;
      form.dataset.fulfilmentMethod = order.fulfillmentMethod;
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
      if (order.status === 'PAID') {
        const collection = order.fulfillmentMethod === 'collection';
        const proof = document.createElement('div');
        proof.className = 'admin-fulfilment-proof';
        proof.hidden = true;
        proof.innerHTML = `<h3>${collection ? 'Record collection handover' : 'Record completed delivery'}</h3><p>${collection ? 'Only mark Fulfilled after the products are physically handed to the person named below.' : 'Only mark Fulfilled after the products reach the named recipient. Dispatch or a tracking number alone does not mean delivered.'} Stock and a held customer email or manual-contact task are recorded together when you save.</p><label>${collection ? 'Collected by' : 'Received by'}<input name="fulfilmentRecipient" maxlength="120" autocomplete="off" placeholder="Person who received the products"></label><label>${collection ? 'Handover or receipt reference' : 'Proof-of-delivery reference'}<input name="fulfilmentReference" maxlength="120" autocomplete="off" placeholder="Reference you can check later"></label><label class="admin-fulfilment-check"><input type="checkbox" name="fulfilmentConfirmed"> ${collection ? 'I handed the products to this person.' : 'I verified that this delivery reached this person.'}</label><p class="admin-section-feedback" role="alert" hidden></p>`;
        form.querySelector('button[type="submit"]').before(proof);
        const toggleProof = () => {
          const recording = select.value === 'FULFILLED';
          proof.hidden = !recording;
          proof.querySelectorAll('input').forEach(field => { field.required = recording; });
        };
        select.addEventListener('change', toggleProof);
        toggleProof();
      }
      if (['PAID', 'FULFILLED'].includes(order.status)) {
        const note = document.createElement('p');
        note.className = 'admin-payment-status-note';
        note.textContent = order.status === 'FULFILLED'
          ? order.fulfilment
            ? 'Payment and completion are separate records. Review the saved handover evidence below before contacting the customer.'
            : 'Payment and completion are separate records. This older order has no handover proof; review the completion before contacting the customer.'
          : 'Payment status is staff-managed. Check the provider or bank before fulfilment.';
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
        note.textContent = 'This order includes a price-on-request item. Prepare an exact amount in Order quotes; payment remains unavailable until a verified payment route is configured.';
        form.before(note);
      }
      if (order.fulfillmentMethod === 'delivery' && !['PAID', 'FULFILLED'].includes(order.status)) {
        const note = document.createElement('p');
        note.className = 'admin-payment-status-note';
        note.textContent = 'Delivery needs an exact final quote. Prepare it in Order quotes; payment remains unavailable until a verified payment route is configured.';
        form.before(note);
      }
      if (order.status === 'FULFILLED') {
        form.hidden = true;
        const proof = document.createElement('section');
        proof.className = 'admin-fulfilment-saved';
        const effective = order.fulfilment?.correction || order.fulfilment;
        proof.innerHTML = order.fulfilment
          ? `<h3>${order.fulfilment.source === 'LEGACY_REVIEW' ? 'Older completion reviewed later' : order.fulfilment.method === 'delivery' ? 'Delivery completed' : 'Collection completed'}</h3><p>${escapeHtml(effective.recipientName)} · ${escapeHtml(effective.reference)} · ${dateTime(effective.recordedAt)}</p><p>${order.fulfilment.correction ? `Original: ${escapeHtml(order.fulfilment.recipientName)} · ${escapeHtml(order.fulfilment.reference)}. Corrected by ${escapeHtml(effective.recordedBy)}: ${escapeHtml(effective.reason)}. ` : `Recorded by ${escapeHtml(order.fulfilment.recordedBy)}. `}${order.fulfilment.source === 'LEGACY_REVIEW' ? 'This later review does not establish the original handover date. ' : ''}No customer message is proved by this record.</p>`
          : '<h3>Legacy completion needs review</h3><p>This order was marked fulfilled before handover proof was required. The original recipient and date are unknown. Review the audit record before recording later evidence; stock will not be deducted again.</p>';
        form.after(proof);
        const edit = document.createElement('details');
        edit.className = 'admin-fulfilment-edit';
        edit.innerHTML = `<summary>${order.fulfilment ? 'Correct completion record' : 'Review older completion'}</summary><form data-admin-form="fulfilment-proof" data-id="${Number(order.id)}" data-method="${escapeHtml(order.fulfillmentMethod)}"><p>${order.fulfilment ? 'The original proof remains in the audit. Explain the correction; stock and payment stay unchanged.' : 'This is a later staff review of an older fulfilled order. Do not invent its original handover date. Stock stays unchanged.'}</p><label>${order.fulfillmentMethod === 'delivery' ? 'Received by' : 'Collected by'}<input name="fulfilmentRecipient" maxlength="120" value="${escapeHtml(effective?.recipientName || '')}" required></label><label>${order.fulfillmentMethod === 'delivery' ? 'Proof-of-delivery reference' : 'Handover or receipt reference'}<input name="fulfilmentReference" maxlength="120" value="${escapeHtml(effective?.reference || '')}" required></label>${order.fulfilment ? '<label>Reason for correction<textarea name="reason" minlength="12" maxlength="500" required></textarea></label>' : ''}<label class="admin-fulfilment-check"><input type="checkbox" name="fulfilmentConfirmed" required> I checked the supporting handover or delivery evidence.</label><button type="submit" class="admin-outline">${order.fulfilment ? 'Save audited correction' : 'Save later review'}</button><p class="admin-section-feedback" role="alert" hidden></p></form>`;
        proof.after(edit);
      }
    });
    items.forEach(order => {
      const card = root.querySelector(`form[data-admin-form="order"][data-id="${Number(order.id)}"]`)?.closest('.admin-record');
      if (!card) return;
      if (order.hasQuote) {
        const form = card.querySelector('form[data-admin-form="order"]');
        if (form) {
          form.dataset.hasQuote = 'true';
          const link = form.elements.paymentLink;
          if (link) { link.disabled = true; link.closest('label').hidden = true; }
          const select = form.elements.status;
          [...select.options].forEach(option => {
            if (['AWAITING_PAYMENT', 'PAID', 'FULFILLED'].includes(option.value) && option.value !== order.status) option.disabled = true;
            if (option.value === 'CONFIRMED' && order.status === 'REQUESTED' && order.quoteStatus !== 'ACCEPTED') option.disabled = true;
          });
        }
        const summary = card.querySelector('.admin-record-summary strong');
        if (summary) summary.innerHTML = `<small>Original request subtotal</small>${money(order.knownSubtotal)}${order.hasUnknownPrices ? ' + unpriced items' : ''}`;
        const note = document.createElement('p');
        note.className = 'admin-payment-status-note';
        note.textContent = `Quote version ${Number(order.quoteVersion) || 1}: ${String(order.quoteStatus || 'review').replaceAll('_', ' ').toLowerCase()}. Acceptance is separate from payment. Current TEST checkout and manual Paid are unavailable for this quoted order.`;
        form?.before(note);
      }
      if (order.status === 'FULFILLED' && !order.hasQuote) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'admin-soft-link admin-order-quote-jump';
      button.dataset.adminQuoteOpen = String(order.id);
      button.textContent = 'Review final quote ↗';
      card.append(button);
    });
  }

  function renderEnquiries(items) {
    const categories = { consultation: 'Consultation', availability: 'Availability', products: 'Products', bookings: 'Bookings', other: 'Other' };
    const ordered = [...items].sort((a, b) => ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[a.status] ?? 3) - ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[b.status] ?? 3));
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">WHATSAPP ENQUIRIES</span><h1>Every conversation<br><em>starts somewhere.</em></h1><p>Review saved enquiries, follow up with each person, and mark progress. WhatsApp opens only when you choose it; no message is sent automatically.</p></div><span class="admin-count-chip">${items.length} ${items.length === 1 ? 'enquiry' : 'enquiries'} on this page</span></section><div class="admin-record-list">${ordered.length ? ordered.map(item => `<article class="admin-record admin-enquiry" id="admin-enquiry-${Number(item.id)}"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(item.reference || `Enquiry #${item.id}`)} · ${escapeHtml(categories[item.category] || item.category || 'General')}</span><h2>${escapeHtml(item.name || 'Visitor')}</h2><p>${escapeHtml(item.email || 'No email')}${item.phone ? ` · ${escapeHtml(item.phone)}` : ''} · ${dateTime(item.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((item.status || 'new').toLowerCase())}">${escapeHtml(item.status || 'NEW')}</span></div><p class="admin-enquiry-message">${escapeHtml(item.message || 'No additional message.')}</p><form data-admin-form="enquiry" data-id="${Number(item.id)}" class="admin-record-actions"><label>Follow-up status<select name="status" required>${statusOptions(item.status, [['NEW','New'],['CONTACTED','Contacted'],['RESOLVED','Resolved']])}</select></label><button class="admin-outline" type="submit">Save status</button>${item.phone ? `<a class="admin-soft-link" href="${escapeHtml(phoneLink(item.phone, `Assalamu alaikum, this is Casa Hijama about your enquiry ${item.reference || ''}.`))}" target="_blank" rel="noopener">Reply on WhatsApp ↗</a>` : ''}${item.email ? `<a class="admin-soft-link" href="mailto:${escapeHtml(item.email)}?subject=${encodeURIComponent(`Casa Hijama enquiry ${item.reference || ''}`)}">Reply by email ↗</a>` : ''}</form></article>`).join('') : empty('No enquiries yet.', 'Messages saved through the website will appear here for the Casa team.')}</div>`);
    if (state.selectedEnquiryId) root.querySelector('.admin-page-heading')?.insertAdjacentHTML('afterend', '<button type="button" class="admin-outline admin-enquiries-back" data-admin-enquiries-all>← Back to all enquiries</button>');
  }

  function notificationTime(value) {
    if (!value) return '—';
    const textValue = String(value);
    return dateTime(/(?:Z|[+-]\d\d:\d\d)$/.test(textValue) ? textValue : `${textValue.replace(' ', 'T')}Z`);
  }

  function renderNotifications(data) {
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];
    const issuesOnly = data.issuesOnly === true;
    const health = emailWorkerHealth(data);
    const attention = jobs.filter(job => job.needsReview);
    const handledForm = (job, outbox) => job.needsReview ? `<form class="admin-notification-reissue" data-admin-form="notice-handled" data-outbox="${outbox}" data-id="${Number(job.id)}"><label><input type="checkbox" name="handled" required> ${outbox === 'notifications' && job.status === 'FAILED' ? 'No email is needed, or I contacted this person another way. Stop retrying.' : 'No email is needed, or I contacted this person another way.'}</label><button type="submit" class="admin-outline">Mark as handled</button><p class="admin-section-feedback" role="alert" hidden></p></form>` : '';
    const handled = job => job.lastErrorCode === 'STAFF_HANDLED';
    const lateShown = jobs.filter(job => {
      if (!['PENDING', 'FAILED'].includes(job.status) || !job.dueAt) return false;
      const due = String(job.dueAt);
      const utcDue = /(?:Z|[+-]\d\d:\d\d)$/.test(due) ? due : `${due.replace(' ', 'T')}Z`;
      return Date.now() - new Date(utcDue).getTime() > 5 * 60 * 1000;
    }).length;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">CASA EMAILS</span><h1>Notifications.</h1><p>See whether appointment and booking-enquiry emails were handed to the gateway and review failures before they are reissued.</p></div><button type="button" class="admin-outline" data-admin-view="availability">Booking setup ↗</button></section><section class="admin-worker-state ${health.ready ? 'is-ready' : 'is-warning'}"><div><span class="admin-kicker">EMAIL WORKER</span><h2>${health.ready ? 'Running' : 'Action needed'}</h2><p>${escapeHtml(health.reason)}</p><p>Last run: ${notificationTime(data.lastRunAt)}${data.oldestDueAgeSeconds != null ? ` · Oldest due job: ${Math.max(0, Math.round(Number(data.oldestDueAgeSeconds) / 60))} minutes` : ''}</p></div><span class="admin-status ${health.ready ? 'admin-status--confirmed' : 'admin-status--cancelled'}">${data.enabled ? 'ENABLED' : 'OFF'}</span></section><div class="admin-notification-summary"><strong>${attention.length}</strong><span>Failed or uncertain booking jobs on this page</span></div><div class="admin-record-list">${jobs.length ? jobs.map(job => `<article id="admin-notice-${Number(job.id)}" class="admin-record admin-notification-record"><div class="admin-record-top"><div><span class="admin-reference">EMAIL JOB ${Number(job.id)} · ${escapeHtml(job.event || '')}</span><h2>${escapeHtml(job.recipientRole === 'STAFF' ? 'Casa team' : 'Visitor')} ${escapeHtml(job.event === 'REQUEST' ? 'request notice' : job.event === 'CONFIRM' ? 'confirmation' : job.event === 'ENQUIRY' ? 'booking enquiry notice' : 'reminder')}</h2><p>${escapeHtml(job.recipientEmail || '')} · Due ${notificationTime(job.dueAt)}</p></div><span class="admin-status admin-status--${escapeHtml(String(job.status || '').toLowerCase())}">${escapeHtml(handled(job) ? 'HANDLED BY STAFF' : job.status === 'ACCEPTED' ? 'GATEWAY ACCEPTED' : job.status || 'UNKNOWN')}</span></div><div class="admin-notification-meta"><span>Attempts: ${Number(job.attempts) || 0}</span>${job.lastErrorCode && !handled(job) ? `<span>Issue: ${escapeHtml(job.lastErrorCode)}</span>` : ''}${job.gatewayMessageId ? `<span>Gateway ID: ${escapeHtml(job.gatewayMessageId)}</span>` : ''}</div>${job.status === 'ACCEPTED' ? '<p class="admin-gateway-caveat">Accepted by the email gateway. Inbox receipt is not verified; contact the recipient if confirmation is important.</p>' : ''}${job.event === 'ENQUIRY' ? (job.enquiryId ? `<button type="button" class="admin-soft-link admin-notification-linked-enquiry" data-admin-enquiry-open="${Number(job.enquiryId)}">View linked enquiry ↗</button>` : '<button type="button" class="admin-soft-link" data-admin-view="enquiries">View enquiries ↗</button>') : `<button type="button" class="admin-soft-link admin-booking-detail-trigger" data-admin-action="view-notification-booking" data-id="${Number(job.bookingId)}">View linked appointment ↗</button>`}<div class="admin-notification-booking-detail" role="status"></div>${job.needsReview ? `<form class="admin-notification-reissue" data-admin-form="notification-reissue" data-id="${Number(job.id)}" data-status="${escapeHtml(job.status)}">${job.status === 'UNKNOWN' ? '<label><input type="checkbox" name="acknowledgeDuplicateRisk" required> This email may already have been accepted. I understand reissuing it may send a duplicate.</label>' : `<p>A definite failure can be reissued after reviewing the linked ${job.event === 'ENQUIRY' ? 'enquiry' : 'appointment'}.</p>`}<button type="submit" class="admin-outline">Reissue email</button><p class="admin-section-feedback" role="alert" hidden></p></form>` : ''}${handledForm(job, 'notifications')}</article>`).join('') : empty(issuesOnly ? 'No booking message issues.' : 'No booking emails yet.', issuesOnly ? 'Booking emails needing review will appear here. Choose All activity to see the full history.' : 'Notification jobs will appear here after online appointment requests are saved.')}</div>`);
    const chooser = document.createElement('div');
    chooser.className = 'admin-notification-filters';
    chooser.setAttribute('role', 'group');
    chooser.setAttribute('aria-label', 'Notification view');
    chooser.innerHTML = `<button type="button" data-admin-notice-filter="issues" aria-pressed="${issuesOnly}">Message issues</button><button type="button" data-admin-notice-filter="all" aria-pressed="${!issuesOnly}">All activity</button><p>${issuesOnly ? 'Failed, uncertain and manual-contact jobs that need review.' : 'Full booking and order message history, including successful handoffs.'}</p>`;
    root.querySelector('.admin-worker-state')?.before(chooser);
    root.querySelector('.admin-notification-summary')?.insertAdjacentHTML('beforeend', `<strong>${lateShown}</strong><span>Late due jobs in the latest ${jobs.length} shown</span>`);
    root.querySelector('.admin-worker-state')?.before(root.querySelector('.admin-notification-summary'));
    if (attention.length) root.querySelector('.admin-notification-summary')?.insertAdjacentHTML('beforeend', `<a class="admin-soft-link admin-attention-link" href="#admin-notice-${Number(attention[0].id)}">Review a failed or uncertain job ↓</a>`);
    const orderJobs = data.orderNotices?.jobs || [];
    const orderNoticeLabels = { MANUAL_CONTACT: 'CONTACT DIRECTLY', HELD: 'HELD', FAILED: 'FAILED', UNKNOWN: 'UNCERTAIN', ACCEPTED: 'GATEWAY ACCEPTED', OBSOLETE: 'OBSOLETE' };
    root.querySelector('.admin-main > .admin-record-list')?.insertAdjacentHTML('afterend', `<section class="admin-panel admin-order-notices"><div class="admin-panel-heading"><span class="admin-kicker">PRODUCT ORDERS</span><h2>Completion messages</h2><p>${data.orderNotices?.enabled ? 'Order sending is enabled. Gateway acceptance still needs an inbox check.' : 'Order emails are held until their separate sender and policy are approved. Booking emails can run independently.'}</p></div>${orderJobs.length ? `<div class="admin-record-list">${orderJobs.map(job => `<article class="admin-record admin-notification-record"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(job.reference)} · ORDER EMAIL ${Number(job.id)}</span><h3>${escapeHtml(handled(job) ? 'Handled by staff' : job.status === 'MANUAL_CONTACT' ? 'Contact customer directly' : job.status === 'HELD' ? 'Held before sending' : job.status === 'ACCEPTED' ? 'Gateway accepted; inbox unverified' : job.status === 'OBSOLETE' ? 'Obsolete after order change' : job.status === 'UNKNOWN' ? 'Outcome uncertain; check before reissue' : 'Failed before handoff')}</h3><p>Order: ${escapeHtml(job.orderStatus)} · Attempts: ${Number(job.attempts) || 0}${job.lastErrorCode && !handled(job) ? ` · ${escapeHtml(job.lastErrorCode)}` : ''}</p></div><span class="admin-status admin-status--${escapeHtml(job.status.toLowerCase())}">${escapeHtml(handled(job) ? 'HANDLED BY STAFF' : orderNoticeLabels[job.status] || job.status)}</span></div><button type="button" class="admin-soft-link" data-admin-order-open="${Number(job.orderId)}">View linked order ↗</button>${job.needsReview && job.status !== 'MANUAL_CONTACT' ? `<form class="admin-notification-reissue" data-admin-form="order-notice-reissue" data-id="${Number(job.id)}"><label><input type="checkbox" name="acknowledgeDuplicateRisk" required> I checked this order and understand a duplicate email may arrive.</label><button type="submit" class="admin-outline">Reissue current notice</button><p class="admin-section-feedback" role="alert" hidden></p></form>` : ''}${handledForm(job, 'order-notices')}</article>`).join('')}</div>` : issuesOnly ? '<p>No order message issues. Choose All activity to see the full history.</p>' : '<p>No order completion notices yet.</p>'}</section>`);
    root.querySelector('.admin-order-notices .admin-panel-heading')?.insertAdjacentHTML('beforeend', `<p>${orderJobs.length} order notice${orderJobs.length === 1 ? '' : 's'} on this page.</p>`);
    root.querySelectorAll('.admin-main > .admin-record-list .admin-notification-record').forEach((row, index) => {
      if (jobs[index]?.event === 'STATUS_CHANGED') row.querySelector('h2').textContent = `${jobs[index].recipientRole === 'STAFF' ? 'Casa team' : 'Visitor'} appointment update`;
    });
    if (superPortal) {
      const testSends = Array.isArray(data.testSends) ? data.testSends : [];
      root.querySelector('.admin-order-notices')?.insertAdjacentHTML('afterend', `<section class="admin-panel admin-email-test"><div class="admin-panel-heading"><span class="admin-kicker">SUPER ADMIN / CONTROLLED TEST</span><h2>Check the email path</h2><p>Send a real test email to the Casa inbox or an approved test address. The server checks the recipient allowlist. A gateway acceptance still needs an inbox check.</p></div><form data-admin-form="notification-test-send" class="admin-account-form"><label>Approved test recipient<input name="recipient" type="email" autocomplete="off" placeholder="casahijama.cpt@gmail.com" required></label><label class="admin-email-test-ack"><input name="acknowledgeExternalSend" type="checkbox" required> I understand this sends a real test email to the address above.</label><button class="admin-outline" type="submit">Send test email</button><p class="admin-section-feedback" role="alert" hidden></p></form><div class="admin-email-test-history"><strong>Recent test sends</strong>${testSends.length ? `<ul>${testSends.slice(0, 10).map(item => `<li><span>${escapeHtml(item.recipientEmail || '')} · ${notificationTime(item.createdAt)}</span><b>${escapeHtml(item.status === 'ACCEPTED' ? 'Gateway accepted' : item.status || 'UNKNOWN')}</b>${item.lastErrorCode ? `<small>${escapeHtml(item.lastErrorCode)}</small>` : ''}</li>`).join('')}</ul>` : '<p>No controlled test emails yet.</p>'}</div></section>`);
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

  function linkedCheckinBooking(item) {
    const booking = item.linkedBooking;
    if (!booking) return '<p class="admin-record-detail">No appointment is linked to this check-in yet. Follow up using the saved contact details.</p>';
    return `<div class="admin-checkin-booking"><p class="admin-record-detail">Linked appointment: <strong>${escapeHtml(booking.reference || `Booking #${booking.id}`)}</strong> · ${escapeHtml(booking.status || 'REQUESTED')}</p><button type="button" class="admin-outline" data-admin-action="view-notification-booking" data-id="${Number(booking.id)}">View linked appointment ↗</button><div class="admin-notification-booking-detail" role="status" aria-live="polite"></div></div>`;
  }

  function renderBodyCheckins(items) {
    const questions = [['duration', 'How long'], ['symptoms', 'What to discuss'], ['goal', 'Goal'], ['safety', 'Safety context']];
    const ordered = [...items].sort((a, b) => ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[a.status] ?? 3) - ({ NEW: 0, CONTACTED: 1, RESOLVED: 2 }[b.status] ?? 3));
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">PRIVATE BODY CHECK-INS</span><h1>Listen before<br><em>the visit.</em></h1><p>These notes contain personal health context. Use them only to respond to the visitor about their enquiry, and let a clinician assess persistent or worsening symptoms.</p></div><span class="admin-count-chip">${items.length} ${items.length === 1 ? 'check-in' : 'check-ins'} on this page</span></section><div class="admin-record-list">${ordered.length ? ordered.map(item => `<article class="admin-record admin-body-checkin"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(item.reference || `Check-in #${item.id}`)} · ${escapeHtml((Array.isArray(item.selectedRegions) ? item.selectedRegions : [item.region]).map(bodyAreaLabel).join(', ') || 'Body area')}</span><h2>${escapeHtml(`${item.firstName || ''} ${item.surname || ''}`.trim() || 'Visitor')}</h2><p>${escapeHtml(item.email || '')} · ${escapeHtml(item.phone || '')} · ${dateTime(item.createdAt)}</p></div><span class="admin-status admin-status--${escapeHtml((item.status || 'NEW').toLowerCase())}">${escapeHtml(item.status || 'NEW')}</span></div><dl class="admin-checkin-answers">${questions.map(([key, label]) => `<div><dt>${label}</dt><dd>${escapeHtml(item.answers?.[key] || 'Not provided')}</dd></div>`).join('')}</dl>${linkedCheckinBooking(item)}<form data-admin-form="body-checkin" data-id="${Number(item.id)}" class="admin-record-actions"><label>Follow-up status<select name="status" required>${statusOptions(item.status, [['NEW','New'],['CONTACTED','Contacted'],['RESOLVED','Resolved']])}</select></label><button class="admin-outline" type="submit">Save status</button><a class="admin-soft-link" href="${escapeHtml(phoneLink(item.phone, `Assalamu alaikum, this is Casa Hijama about your check-in ${item.reference || ''}. Please let us know a good time to talk.`))}" target="_blank" rel="noopener">Contact on WhatsApp ↗</a></form></article>`).join('') : empty('No body check-ins yet.', 'Visitors who send their body-area notes will appear here for follow-up.')}</div>`);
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
    return `<form data-admin-form="booking" data-id="${booking.id}" class="admin-record-actions"><label>Change status<select name="status" required><option value="">Choose action</option>${statusOptions('', transitions)}</select></label><button class="admin-outline" type="submit">Save status</button>${whatsappLink}<p class="admin-schedule-feedback" role="alert" hidden></p></form>`;
  }

  function bookingSchedule(booking, services, therapists, today) {
    if (!['REQUESTED', 'CONFIRMED'].includes(booking.status) || String(booking.date || '') < today) return '';
    const serviceOptions = services.filter(service => service.active !== false || Number(service.id) === Number(booking.serviceId));
    const therapistOptions = therapists.filter(therapist => therapist.active !== false || Number(therapist.id) === Number(booking.therapistId));
    if (!serviceOptions.length || !therapistOptions.length) return '';
    return `<details class="admin-reschedule"><summary>Edit treatment or time</summary><form data-admin-form="booking-schedule" data-id="${booking.id}" class="admin-schedule-form"><div class="admin-form-row"><label>Treatment<select name="serviceId" required>${serviceOptions.map(service => `<option value="${Number(service.id)}" ${Number(service.id) === Number(booking.serviceId) ? 'selected' : ''}>${escapeHtml(service.name)}${service.active === false ? ' (not offered)' : ''}</option>`).join('')}</select></label><label>Therapist<select name="therapistId" required>${therapistOptions.map(therapist => `<option value="${Number(therapist.id)}" ${Number(therapist.id) === Number(booking.therapistId) ? 'selected' : ''}>${escapeHtml(therapist.name)}${therapist.active === false ? ' (unavailable)' : ''}</option>`).join('')}</select></label></div><div class="admin-form-row"><label>Date<input name="date" type="date" min="${today}" value="${escapeHtml(booking.date)}" required></label><label>Start time<input name="time" type="time" step="900" value="${escapeHtml(String(booking.time || '').slice(0, 5))}" required aria-describedby="admin-schedule-slot-note-${booking.id}"></label></div><div class="admin-schedule-preview" data-schedule-preview><p id="admin-schedule-slot-note-${booking.id}" class="admin-schedule-slot-status" role="status" aria-live="polite">Open this section to check available starts for the chosen day.</p><div class="admin-schedule-slots" role="group" aria-label="Available session starts"></div><button type="button" class="admin-outline" data-schedule-refresh>Refresh times</button></div><p class="admin-schedule-help">Saving checks the new slot against treatment length and the gap after it. A conflict will stop the change. A revised-status email is queued when the client has an email address; delivery is not verified. Check Notifications and contact the client before confirming.</p><p class="admin-schedule-feedback" role="alert" hidden></p><button class="admin-outline" type="submit">Save appointment change</button></form></details>`;
  }

  const schedulePreviewVersion = new WeakMap();
  async function refreshSchedulePreview(form, clearSelection = false) {
    if (!form?.isConnected) return;
    const panel = form.querySelector('[data-schedule-preview]');
    const status = panel.querySelector('.admin-schedule-slot-status');
    const slots = panel.querySelector('.admin-schedule-slots');
    const submit = form.querySelector('button[type="submit"]');
    const version = (schedulePreviewVersion.get(form) || 0) + 1;
    schedulePreviewVersion.set(form, version);
    if (clearSelection) form.elements.time.value = '';
    slots.replaceChildren();
    submit.disabled = !form.elements.time.value;
    if (!form.elements.serviceId.value || !form.elements.therapistId.value || !form.elements.date.value) {
      status.textContent = 'Choose a treatment, therapist and day to see available session starts.';
      return;
    }
    status.textContent = 'Checking full session times and the studio gap…';
    try {
      const query = new URLSearchParams({ serviceId: form.elements.serviceId.value, therapistId: form.elements.therapistId.value, date: form.elements.date.value });
      const result = await api(`/api/admin/bookings/${form.dataset.id}/schedule?${query}`);
      if (!form.isConnected || schedulePreviewVersion.get(form) !== version) return;
      status.textContent = result.message || 'Choose an available session start.';
      const available = (result.slots || []).filter(slot => slot.available);
      slots.innerHTML = available.map(slot => `<button type="button" class="admin-schedule-slot" data-schedule-start="${escapeHtml(slot.time)}" aria-pressed="false"><strong>${escapeHtml(slot.time)}–${escapeHtml(slot.treatmentEnd)}</strong><small>${Number(result.durationMinutes)} min care · ${Number(result.bufferMinutes)} min gap after</small></button>`).join('');
      const current = available.find(slot => slot.time === form.elements.time.value);
      if (current) {
        slots.querySelector(`[data-schedule-start="${current.time}"]`)?.setAttribute('aria-pressed', 'true');
        status.textContent = `${current.time} is available in this preview. Save rechecks it before moving the appointment.`;
      } else if (form.elements.time.value) status.textContent += ' The entered time is not shown as available; Save will check it and may reject the change.';
      if (!available.length && !result.message) status.textContent = 'No complete session is available on this day. Choose another day.';
    } catch (error) {
      if (!form.isConnected || schedulePreviewVersion.get(form) !== version) return;
      status.textContent = `Could not check current starts: ${error.message}. You may enter a time manually; Save will recheck studio hours, therapist, room, treatment and gap rules and may reject it. Or refresh times.`;
    }
  }

  const calendarUi = { view: 'week', anchor: todayIso(), preferredDay: Number(todayIso().slice(-2)), status: 'all', therapist: 'all', cache: null };

  function renderBookings(items, services, therapists, upcoming = [], requested = [], requestedNextOffset = null) {
    const today = todayIso();
    calendarUi.cache = { items, services, therapists, upcoming, requested, requestedNextOffset };
    const calendar = renderBookingCalendar({ items, services, therapists, today, ...calendarUi });
    const ordered = [...calendar.filtered].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.time || '').localeCompare(String(b.time || '')));
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">STUDIO CALENDAR</span><h1>Upcoming care.</h1><p>See each saved appointment in the calendar, then open its details to review, reschedule, confirm or cancel. A changed confirmed appointment returns to Requested until your team confirms it again.</p></div><button type="button" class="admin-outline" data-admin-view="availability">Manage availability ↗</button></section><section class="admin-upcoming-queue" aria-labelledby="admin-upcoming-title"><div><span class="admin-kicker">NEXT IN THE STUDIO</span><h2 id="admin-upcoming-title">Next appointments.</h2><p>Jump to a day to review its requests and confirmed sessions.</p></div>${upcoming.length ? `<ol>${upcoming.map(booking => `<li><button type="button" data-calendar-day="${escapeHtml(booking.date)}"><time datetime="${escapeHtml(booking.date)}">${escapeHtml(booking.date)} · ${escapeHtml(booking.time)}</time><strong>${escapeHtml(booking.name || 'Client')}</strong><span>${escapeHtml(booking.serviceName || 'Treatment')} · ${escapeHtml(booking.status || 'Requested')}</span></button></li>`).join('')}</ol>` : '<p class="admin-upcoming-empty">No future requested or confirmed appointments yet.</p>'}</section>${calendar.markup}<details class="admin-booking-records" id="admin-booking-records"><summary>Appointment details and actions · ${ordered.length} in this view</summary><div class="admin-record-list">${ordered.length ? ordered.map(booking => `<article class="admin-record" id="admin-booking-${Number(booking.id)}"><div class="admin-record-top"><div><span class="admin-reference">${escapeHtml(booking.reference || `Booking #${booking.id}`)}</span><h2 tabindex="-1">${escapeHtml(booking.name || 'Client')}</h2><p>${escapeHtml(booking.phone || '')} · ${escapeHtml(booking.date || '')} at ${escapeHtml(booking.time || '')}</p></div><span class="admin-status admin-status--${escapeHtml((booking.status || 'requested').toLowerCase())}">${escapeHtml(booking.status || 'REQUESTED')}</span></div><div class="admin-record-summary"><span>${escapeHtml(booking.serviceName || 'Treatment')} · ${escapeHtml(booking.therapistName || 'Therapist to assign')}</span><strong>${booking.people || 1} ${Number(booking.people) === 1 ? 'person' : 'people'}</strong></div>${booking.notes ? `<p class="admin-record-detail">${escapeHtml(booking.notes)}</p>` : ''}${Number(state.rescheduledBookingId) === Number(booking.id) ? '<p class="admin-schedule-saved" role="status">Appointment changed and returned to Requested. Review the queued client notice and confirm the new details.</p>' : ''}${Number(state.bookingCommunication?.bookingId) === Number(booking.id) ? `<p class="admin-schedule-saved" role="status">${escapeHtml(state.bookingCommunication.message)}</p>` : ''}${bookingSchedule(booking, services, therapists, today)}${bookingActions(booking)}</article>`).join('') : empty('No appointments in this view.', 'Try another day, week, month or filter.')}</div></details>`);
    root.querySelector('.admin-page-heading > button')?.insertAdjacentHTML('beforebegin', '<button type="button" class="admin-primary" data-staff-booking-open>Add appointment +</button>');
    mountStaffBookingCreate({ root, api, onSaved: async (saved, day) => {
      calendarUi.view = 'day'; calendarUi.anchor = day; calendarUi.status = 'all'; calendarUi.therapist = 'all';
      if (!await load('bookings')) {
        notice(`Appointment ${saved.reference} was saved, but Calendar could not refresh. Use Try again below to find it. Do not create a second request.`, 'error');
        return false;
      }
      const record = root.querySelector(`#admin-booking-${Number(saved.id)}`);
      if (!record) {
        notice(`Appointment ${saved.reference} was saved, but is not in this Calendar view. Search the appointment list before creating another request.`, 'error');
        return false;
      }
      record.closest('details')?.setAttribute('open', ''); record.scrollIntoView({ block: 'start' }); record.querySelector('h2')?.focus({ preventScroll: true });
      notice(`Pending appointment ${saved.reference} saved. Request notices are queued, not yet delivered. Confirm it after reviewing the client details.`);
      return true;
    } });
    const queue = document.createElement('section');
    queue.className = 'admin-upcoming-queue admin-requested-queue';
    queue.setAttribute('aria-labelledby', 'admin-requested-title');
    queue.innerHTML = `<div><span class="admin-kicker">NEEDS CONFIRMATION</span><h2 id="admin-requested-title">Requested appointments.</h2><p>Open a date to review each request in the calendar.</p></div>${requested.length ? `<ol>${requested.map(booking => `<li><button type="button" data-calendar-day="${escapeHtml(booking.date)}"><time datetime="${escapeHtml(booking.date)}">${escapeHtml(booking.date)} · ${escapeHtml(booking.time)}</time><strong>${escapeHtml(booking.name || 'Client')}</strong><span>${escapeHtml(booking.serviceName || 'Treatment')}</span></button></li>`).join('')}</ol>` : '<p class="admin-upcoming-empty">No appointment requests await confirmation.</p>'}`;
    root.querySelector('.admin-upcoming-queue')?.before(queue);
    appendListPager('bookings', 'requested', requested.length, requestedNextOffset, '.admin-requested-queue');
  }

  function focusSavedBooking(id) {
    const record = root.querySelector(`#admin-booking-${Number(id)}`);
    if (record) {
      record.closest('details')?.setAttribute('open', '');
      record.scrollIntoView({ block: 'start', behavior: 'instant' });
      record.querySelector('h2')?.focus({ preventScroll: true });
      return;
    }
    const feedback = root.querySelector('.admin-feedback');
    if (feedback) {
      feedback.tabIndex = -1;
      feedback.scrollIntoView({ block: 'start', behavior: 'instant' });
      feedback.focus({ preventScroll: true });
    }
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

  function upgradeBookingSetup(hours, services, therapists, live, notificationStatus, calendarReconciled) {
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
    for (const form of root.querySelectorAll('.admin-setup-resources form')) {
      if (!form.querySelector(':scope > .admin-section-feedback')) {
        form.insertAdjacentHTML('beforeend', '<div class="admin-section-feedback" role="alert" hidden></div>');
      }
    }
    for (let index = 0; index < 7; index += 1) {
      const row = wrapper.querySelector(`.admin-setup-day input[name="day-${index}"]`)?.closest('.admin-setup-day');
      if (!row) continue;
      row.dataset.dayIndex = String(index);
      row.querySelectorAll(':scope > label:not(.admin-day-switch)').forEach(label => label.remove());
      const container = document.createElement('div'); container.className = 'admin-day-windows'; row.append(container);
      renderDayWindows(row, Array.isArray(hours[index]) ? hours[index] : []);
    }
    const hasService = services.some(service => service.active !== false);
    const hasTherapist = therapists.some(therapist => therapist.active !== false && hasWorkingHours(therapist.calendar));
    const worker = emailWorkerHealth(notificationStatus);
    state.bookingPrereqs = { hasService, hasTherapist, hasHours: Object.values(hours).some(windows => Array.isArray(windows) && windows.length), workerHealthy: worker.ready, calendarReconciled };
    const liveForm = wrapper.querySelector('form[data-admin-form=live-booking]');
    liveForm.insertAdjacentHTML('afterbegin', `<div class="admin-worker-warning ${worker.ready ? 'is-ready' : 'is-warning'}" role="status"><strong>${worker.ready ? 'Booking email worker ready' : 'Booking email worker needs attention'}</strong><p>${escapeHtml(worker.reason)}</p><button type="button" class="admin-soft-link" data-admin-view="notifications">Review Notifications ↗</button></div>`);
    liveForm.querySelector('.admin-panel-heading').insertAdjacentHTML('beforeend', `<p class="admin-live-prereq">${escapeHtml(liveBookingPrereqText(state.bookingPrereqs))}</p>`);
    if (!live && !(hasService && hasTherapist && state.bookingPrereqs.hasHours && worker.ready && calendarReconciled)) liveForm.querySelector('input[name=booking_enabled]').disabled = true;
  }

  function mountTherapistCreate(therapists) {
    const panel = root.querySelector('.admin-setup-resources > .admin-panel:last-child');
    const heading = panel?.querySelector('.admin-panel-heading');
    if (!heading) return;
    const details = document.createElement('details');
    details.className = 'admin-service-add';
    details.innerHTML = `<summary>Add therapist <span aria-hidden="true">＋</span></summary><form class="admin-compact-form admin-booking-section" data-admin-form="therapist-create" data-dirty="false"><p>A new therapist starts inactive. Set their working calendar and propose treatment eligibility for review before expecting public times.</p><label>Therapist name<input name="name" maxlength="140" required autocomplete="off" placeholder="Name shown to your team"></label><p class="admin-section-state" role="status">Not yet added</p><div class="admin-section-feedback" role="alert" hidden></div><button class="admin-outline" type="submit">Save new therapist</button></form>`;
    heading.after(details);
    if (!therapists.length) details.insertAdjacentHTML('afterend', '<p class="admin-form-guidance">No therapists yet. Add the first person, then set their calendar and propose treatment eligibility.</p>');
    const saved = therapists.find(therapist => Number(therapist.id) === Number(state.createdTherapistId));
    if (saved) {
      const result = document.createElement('section');
      result.className = 'admin-service-created';
      result.dataset.createdTherapistId = String(saved.id);
      const neutral = state.therapistResultKind === 'existing';
      result.innerHTML = `<h3 tabindex="-1">${neutral ? 'A therapist with this name is saved.' : 'Therapist added as inactive.'}</h3><p>${escapeHtml(saved.name)} is ${saved.active ? 'active on the team' : 'inactive on the team'}. ${neutral ? 'Check this saved row before continuing. ' : ''}Public times need approved treatment eligibility, a current offer, matching hours and studio readiness.</p><div class="admin-form-row"><button class="admin-outline" type="button" data-admin-action="go-therapist-calendar" data-therapist-id="${Number(saved.id)}">Set working calendar ↗</button><button class="admin-outline" type="button" data-admin-view="service-facts" data-therapist-id="${Number(saved.id)}">Review treatment eligibility ↗</button></div>`;
      details.after(result);
    }
    state.createdTherapistId = null;
    state.therapistResultKind = null;
    for (const therapist of therapists) {
      const form = panel.querySelector(`form[data-admin-form="therapist"][data-id="${Number(therapist.id)}"]`);
      if (!form) continue;
      form.querySelector('.admin-form-tail label').lastChild.textContent = ' Active on team';
      const readiness = therapist.readiness;
      const note = document.createElement('p');
      note.className = 'admin-therapist-readiness';
      note.setAttribute('role', 'status');
      const missing = [...(readiness?.missing || []), ...(readiness?.globalBlockers || [])];
      note.textContent = readiness?.potentialPublicTimes
        ? 'Setup supports public times. A chosen date may still be full or closed.'
        : `No public times yet. ${missing.length ? missing.join('; ') + '.' : 'Check treatment, calendar and studio setup.'}`;
      form.append(note);
      const actions = document.createElement('div');
      actions.className = 'admin-therapist-row-actions';
      actions.innerHTML = `<button class="admin-outline" type="button" data-admin-action="go-therapist-calendar" data-therapist-id="${Number(therapist.id)}">Set working calendar ↗</button><button class="admin-outline" type="button" data-admin-view="service-facts" data-therapist-id="${Number(therapist.id)}">Review eligibility ↗</button>`;
      form.append(actions);
    }
  }

  function focusTherapistResult() {
    const title = root.querySelector('.admin-service-created[data-created-therapist-id] h3');
    title?.scrollIntoView({ block: 'center', behavior: 'instant' });
    title?.focus({ preventScroll: true });
  }

  async function recoverTherapistCreate(form, name, originalError) {
    try {
      const found = await api(`/api/admin/therapists?name=${encodeURIComponent(name)}`);
      if (found.therapists?.length === 1) {
        state.createdTherapistId = Number(found.therapists[0].id);
        state.therapistResultKind = 'existing';
        if (await load('availability')) {
          focusTherapistResult();
          notice('A therapist with this name is saved. Check the row before continuing.');
        }
        return;
      }
      if (found.therapists?.length > 1) {
        showBookingSectionError(form, new Error('More than one saved therapist has this name. Review the team rows before trying again.'));
        const feedback = form.querySelector('.admin-section-feedback');
        if (feedback) { feedback.tabIndex = -1; feedback.focus({ preventScroll: true }); }
        return;
      }
    } catch (lookupError) {
      if (lookupError.status === 401) { state.admin = null; await showLogin('Your session ended. Please sign in again to check the saved therapist.'); return; }
    }
    showBookingSectionError(form, new Error(`${originalError.message} The save result is unconfirmed. Your name is still here; check the team list before retrying.`));
    const feedback = form.querySelector('.admin-section-feedback');
    if (feedback) { feedback.tabIndex = -1; feedback.focus({ preventScroll: true }); }
  }

  function renderAvailability(services, therapists, settings, notificationStatus, calendarReconciled = false, capacity = {}) {
    const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const hours = openingHours(settings);
    const today = todayIso();
    state.closedDatesDraft = Array.isArray(settings.closed_dates) ? [...new Set(settings.closed_dates)].sort() : [];
    const live = capacity.liveReady === true;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">APPOINTMENT CALENDAR</span><h1>Booking setup.</h1><p>Choose treatments and therapists, set weekly opening days, add one-off closures, then explicitly open live slot requests.</p></div><span class="admin-status ${live ? 'admin-status--confirmed' : 'admin-status--cancelled'}">${live ? 'LIVE BOOKING OPEN' : 'LIVE BOOKING OFF'}</span></section><ol class="admin-setup-steps"><li><span>01</span>Treatments and team</li><li><span>02</span>Weekly hours</li><li><span>03</span>One-off closures</li><li><span>04</span>Open live requests</li></ol><div class="admin-two-columns admin-setup-resources"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">01 / TREATMENTS</span><h2>Session and studio gap</h2><p>The studio gap after each treatment defaults to 60 minutes and is separate from the treatment length. You can change it in 15-minute steps. Conflicting changes are rejected.</p></div>${services.map(service => `<form class="admin-compact-form" data-admin-form="service" data-id="${service.id}"><label>Service name<input name="name" value="${escapeHtml(service.name)}" required></label><div class="admin-form-row"><label>Session length (minutes)<input name="durationMinutes" type="number" min="15" step="15" value="${service.durationMinutes ?? 60}" required></label><label>Gap after session (minutes)<input name="bufferMinutes" type="number" min="0" step="15" value="${service.bufferMinutes ?? 60}" required></label></div><div class="admin-form-tail"><label><input name="active" type="checkbox" ${service.active !== false ? 'checked' : ''}> Offered</label><button class="admin-outline" type="submit">Save treatment</button></div></form>`).join('')}</section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">01 / YOUR TEAM</span><h2>Therapists</h2><p>Only active therapists appear as choices for new appointment requests.</p></div>${therapists.map(therapist => `<form class="admin-compact-form" data-admin-form="therapist" data-id="${therapist.id}"><label>Therapist name<input name="name" value="${escapeHtml(therapist.name)}" required></label><div class="admin-form-tail"><label><input name="active" type="checkbox" ${therapist.active !== false ? 'checked' : ''}> Accepting requests</label><button class="admin-outline" type="submit">Save therapist</button></div></form>`).join('')}</section></div><form class="admin-booking-setup" data-admin-form="booking-setup"><div class="admin-two-columns"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">04 / WEEKLY SCHEDULE</span><h2>Open days and hours</h2><p>Switch a day off to close it every week. Switch it on and enter both times to accept slots. We have not assumed your hours.</p></div><div class="admin-hours-list">${days.map((day, index) => { const window = hours[index]?.[0] || []; const open = window.length === 2; return `<div class="admin-hours-row admin-setup-day" data-day-state="${open ? 'open' : 'off'}"><label class="admin-day-switch"><input name="day-${index}" type="checkbox" ${open ? 'checked' : ''}><span>${day}</span><small class="admin-day-state">${open ? 'Open' : 'Off'}</small></label><label>From<input name="open-${index}" type="time" value="${escapeHtml(window[0] || '')}" ${open ? 'required' : 'disabled'}></label><label>Until<input name="close-${index}" type="time" value="${escapeHtml(window[1] || '')}" ${open ? 'required' : 'disabled'}></label></div>`; }).join('')}</div></section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">05 / EXCEPTIONS</span><h2>One-off closed dates</h2><p>Close a specific day without changing your weekly rhythm. Choose today or a date within the next 60 days, then save the setup.</p></div><div class="admin-closed-add"><label>Closed date<input name="newClosedDate" type="date" min="${today}" max="${maxClosureDate(today)}"></label><button class="admin-outline" type="button" data-admin-action="add-closed-date">Add date</button></div><p class="admin-closed-draft" role="status" aria-live="polite"></p><ul class="admin-closed-list"></ul><p class="admin-form-guidance">Removing a date here also needs Save closed dates. Existing appointments are protected; a closure that affects them will be blocked with details.</p></section></div><section class="admin-panel admin-live-panel"><div class="admin-panel-heading"><span class="admin-kicker">06 / GO LIVE</span><h2>Live slot requests</h2><p>Review your treatment lengths, therapist list and weekly hours first. Visitors will see only days that are open and not closed above.</p></div><label class="admin-enable-booking"><input name="booking_enabled" type="checkbox" ${live ? 'checked' : ''}><span><strong>Open live slot requests</strong><small>${live ? 'Currently on. Switch off and save to return to preferred-date enquiries.' : 'Currently off. Saving your hours alone will keep live slots closed.'}</small></span></label></section><p class="admin-setup-feedback" role="alert" hidden></p><div class="admin-setup-submit"><button class="admin-primary" type="submit">Save booking setup <span aria-hidden="true">↗</span></button><button class="admin-outline" type="button" data-admin-view="bookings">Review appointments ↗</button></div></form>`);
    mountTherapistCreate(therapists);
    renderClosedDatesList();
    upgradeBookingSetup(hours, services, therapists, live, notificationStatus, calendarReconciled);
    if (capacity.savedBookingEnabled && !capacity.liveReady) root.querySelector('.admin-enable-booking small').textContent = capacity.activationLatch
      ? 'Saved switch is on, but requests are paused. Review capacity and appointment holds; save off before a fresh activation.'
      : 'Previous live setting saved; requests paused. Save this switch off, then explicitly turn it on after reviewing capacity.';
    state.bookingCapacity = capacity;
    root.querySelector('.admin-booking-setup').insertAdjacentHTML('beforebegin', `<form class="admin-panel admin-booking-section admin-capacity-form" data-admin-form="booking-capacity"><div class="admin-panel-heading"><span class="admin-kicker">02 / STUDIO CAPACITY</span><h2>Simultaneous treatment spaces</h2><p>Enter Casa’s verified number of spaces that can be used at once. Each appointment occupies one space for its whole treatment and studio gap. This does not open live requests.</p></div><label>Simultaneous treatment-space capacity<input name="capacityRooms" type="number" min="1" max="100" step="1" inputmode="numeric" value="${capacity.capacityRooms ?? ''}" placeholder="Not set" required></label><p role="status" class="admin-section-state">Saved: ${capacity.capacityRooms == null ? 'Not set' : Number(capacity.capacityRooms)} · Revision ${Number(capacity.capacityRevision || 0)}${capacity.reconciliationRequired ? ' · Reconciliation required' : ''}</p><div class="admin-section-feedback" role="alert" hidden></div><div class="admin-capacity-conflicts"></div><button class="admin-primary" type="submit">Save treatment-space capacity <span aria-hidden="true">↗</span></button></form>`);
    root.querySelector('.admin-capacity-form .admin-panel-heading').insertAdjacentHTML('beforeend', `<p class="admin-capacity-readiness" role="status" aria-live="polite">${escapeHtml(capacityReadiness(capacity))}</p>`);
    root.querySelector('.admin-capacity-conflicts').innerHTML = capacityLinks(capacity.affectedBookings, 'Reconciliation required. Open each affected appointment before saving capacity.');
    const liveBadge = root.querySelector('.admin-page-heading > .admin-status');
    if (capacity.savedBookingEnabled && !capacity.activationLatch) liveBadge.textContent = 'PREVIOUS LIVE SETTING SAVED; REQUESTS PAUSED';
    else if (capacity.savedBookingEnabled && !capacity.liveReady) liveBadge.textContent = 'LIVE BOOKING PAUSED';
    if (capacity.savedBookingEnabled && !capacity.liveReady) liveBadge.className = 'admin-status admin-status--cancelled';
    root.querySelector('.admin-page-heading p').textContent = 'Set treatment lengths, each therapist’s working days, studio hours and closures before opening live slot requests.';
    root.querySelector('.admin-setup-resources .admin-panel:last-child .admin-panel-heading p').textContent = 'An active therapist also needs saved working hours before the public calendar can offer their time.';
    root.querySelector('.admin-live-panel .admin-panel-heading > p:not(.admin-live-prereq)').textContent = 'Review treatment, therapist calendar, studio hours and email readiness first. Visitors see times only when a working eligible therapist can cover the full session and studio gap.';
    root.querySelector('.admin-setup-steps').innerHTML = '<li><span>01</span>Treatments and team</li><li><span>02</span>Studio capacity</li><li><span>03</span>Therapist calendars</li><li><span>04</span>Studio weekly hours</li><li><span>05</span>Studio closures</li><li><span>06</span>Open live requests</li>';
    root.querySelector('form[data-admin-form=weekly-hours] .admin-kicker').textContent = '04 / WEEKLY SCHEDULE';
    root.querySelector('form[data-admin-form=closed-dates] .admin-kicker').textContent = '05 / EXCEPTIONS';
    root.querySelector('form[data-admin-form=live-booking] .admin-kicker').textContent = '06 / GO LIVE';
    mountTherapistCalendars(root, therapists, today, api, (updated, saved) => {
      state.bookingPrereqs.hasTherapist = updated.some(item => item.active !== false && hasWorkingHours(item.calendar));
      state.bookingPrereqs.calendarReconciled = saved.calendarReconciled === true;
      const form = root.querySelector('form[data-admin-form=live-booking]');
      if (!form) return;
      const canOpen = state.bookingPrereqs.hasService && state.bookingPrereqs.hasTherapist && state.bookingPrereqs.hasHours && state.bookingPrereqs.workerHealthy && state.bookingPrereqs.calendarReconciled;
      const control = form.querySelector('input[name=booking_enabled]');
      if (!control.checked) control.disabled = !canOpen;
      form.querySelector('.admin-live-prereq').textContent = liveBookingPrereqText(state.bookingPrereqs);
      notice('Therapist calendar saved. Public times now follow the therapist and studio hours.');
    });
  }

  function renderSettings(settings, history = []) {
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">CASA DETAILS</span><h1>Site settings.</h1><p>Edit contact details here. Review public website wording in Website content; calendar hours and closures are in Booking setup.</p></div><button type="button" class="admin-outline" data-admin-view="availability">Booking setup ↗</button></section><form class="admin-settings-form admin-settings-form--content" data-admin-form="settings"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">CONTACT</span><h2>Public contact</h2></div><label>WhatsApp number, with country code<input name="whatsapp_phone" inputmode="tel" value="${escapeHtml(settings.whatsapp_phone || '')}" placeholder="27838738292" required></label><label>Public contact email (booking notices still go to Casa Gmail)<input name="contact_email" type="email" value="${escapeHtml(settings.contact_email || 'casahijama.cpt@gmail.com')}" required></label><button type="button" class="admin-outline" data-admin-view="content">Review website wording ↗</button></section><div class="admin-settings-submit"><button class="admin-primary" type="submit">Save site settings <span aria-hidden="true">↗</span></button><p class="admin-section-feedback" role="alert" hidden></p></div></form>`);
    const profile = safeBusinessProfile(settings.business_profile);
    state.payload.businessProfileHistory = history;
    root.querySelector('.admin-settings-form').insertAdjacentHTML('beforebegin', `<form class="admin-settings-form admin-business-profile" data-admin-form="business-profile"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">ONE PUBLIC ADDRESS</span><h2>Contact and studio location</h2><p>These details update the footer, visit directions, booking contact and common questions together. The separate WhatsApp number below is used for chat enquiries.</p></div><div class="admin-profile-grid"><label>Street address<input name="street" maxlength="120" value="${escapeHtml(profile.street)}" required></label><label>Suburb<input name="suburb" maxlength="80" value="${escapeHtml(profile.suburb)}" required></label><label>City<input name="city" maxlength="80" value="${escapeHtml(profile.city)}" required></label><label>Postal code<input name="postalCode" maxlength="12" value="${escapeHtml(profile.postalCode)}" required></label><label>Public call number<input name="callPhone" type="tel" inputmode="tel" maxlength="20" value="${escapeHtml(profile.callPhone)}" required></label></div><p class="admin-form-guidance">Public preview: ${escapeHtml(businessDetails(profile).address)} · ${escapeHtml(businessDetails(profile).phoneDisplay)}</p><button class="admin-primary" type="submit">Save contact and location <span aria-hidden="true">↗</span></button></section></form><section class="admin-panel admin-profile-history"><div class="admin-panel-heading"><span class="admin-kicker">RECENT CHANGES</span><h2>Contact history</h2><p>Restore an earlier saved profile if a contact detail changes by mistake. Website copy rollback does not change these operational details.</p></div>${history.length ? `<div class="admin-profile-history-list">${history.slice(0, 5).map(item => `<div><span>${escapeHtml(dateTime(item.createdAt))} · ${escapeHtml(item.actorEmail)}</span><strong>${escapeHtml(item.after?.street || 'Previous profile')}</strong><button type="button" class="admin-outline" data-profile-restore="${Number(item.id)}">Restore previous</button></div>`).join('')}</div>` : '<p>No contact changes yet.</p>'}</section>`);
    if (superPortal) root.querySelector('form[data-admin-form="settings"]').insertAdjacentHTML('afterend', factsConfirmation(settings));
  }

  function factsConfirmation(settings) {
    return `<form class="admin-settings-form admin-settings-form--content admin-facts-confirmation" data-admin-form="business-facts"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">SUPER ADMIN</span><h2>Business facts confirmed</h2><p>Turn this on after the owner has approved the opening hours and prices. The website gives those two to search engines only while it is on. The address and phone number come from the business profile and are not affected.</p></div><label class="admin-facts-toggle"><input name="confirmed" type="checkbox" ${settings.business_facts_confirmed === true ? 'checked' : ''}> The owner has confirmed these facts</label><button class="admin-outline" type="submit">Save confirmation</button><p class="admin-section-feedback" role="alert" hidden></p></section></form>`;
  }

  function renderAccounts(users) {
    const staff = users.filter(user => user.role === 'STAFF');
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">SUPER ADMIN / TEAM ACCESS</span><h1>People with access.</h1><p>Create staff sign-ins and update their access when the team changes. Passwords are set here and shared by your own secure channel.</p></div><span class="admin-count-chip">${staff.length} staff accounts</span></section><div class="admin-accounts-layout"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">NEW ACCOUNT</span><h2>Add a staff member</h2><p>Staff can manage day-to-day bookings, products and availability. Only a Super Admin can manage accounts.</p></div><form class="admin-account-form" data-admin-form="create-staff"><label>Name<input name="displayName" autocomplete="name" maxlength="100" required></label><label>Email address<input name="email" type="email" autocomplete="off" required></label><label>Temporary password<span class="admin-password-wrap"><input name="password" type="password" autocomplete="new-password" minlength="12" required placeholder="At least 12 characters"><button type="button" data-admin-action="toggle-field" aria-label="Show temporary password">Show</button></span></label><p class="admin-form-guidance">No invitation is sent automatically. Share the temporary password privately and ask the person to change it after signing in.</p><button class="admin-primary" type="submit">Create staff account <span aria-hidden="true">↗</span></button></form></section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">CURRENT ACCESS</span><h2>Staff accounts</h2></div><div class="admin-account-list">${staff.length ? staff.map(user => `<form class="admin-account-card" data-admin-form="staff-account" data-id="${Number(user.id)}"><div class="admin-account-card-head"><strong>${escapeHtml(user.displayName || user.email)}</strong><span class="admin-status ${user.active ? 'admin-status--confirmed' : 'admin-status--cancelled'}">${user.active ? 'ACTIVE' : 'PAUSED'}</span></div><div class="admin-form-row"><label>Name<input name="displayName" value="${escapeHtml(user.displayName)}" maxlength="100" required></label><label>Email<input name="email" type="email" value="${escapeHtml(user.email)}" required></label></div><label>Reset password (optional)<span class="admin-password-wrap"><input name="password" type="password" autocomplete="new-password" minlength="12" placeholder="Leave blank to keep current password"><button type="button" data-admin-action="toggle-field" aria-label="Show replacement password">Show</button></span></label><label class="admin-account-active"><input name="active" type="checkbox" ${user.active ? 'checked' : ''}> Staff access active</label><button class="admin-outline" type="submit">Save account</button></form>`).join('') : empty('No staff accounts yet.', 'Add the first staff member using the form beside this list.')}</div></section></div>`);
    for (const user of staff.filter(item => !item.active)) {
      const form = root.querySelector(`[data-admin-form="staff-account"][data-id="${Number(user.id)}"]`);
      if (!form) continue;
      form.dataset.wasActive = 'false';
      const passwordInput = form.querySelector('[name="password"]');
      passwordInput.placeholder = 'Required when restoring access';
      const label = passwordInput.closest('label');
      label.firstChild.textContent = 'New temporary password (required to restore access)';
      const guidance = document.createElement('p');
      guidance.className = 'admin-form-guidance';
      guidance.textContent = 'To restore this account, check Staff access active and set a new temporary password. The staff member must change it after signing in.';
      const feedback = document.createElement('p');
      feedback.className = 'admin-schedule-feedback';
      feedback.setAttribute('role', 'alert');
      feedback.hidden = true;
      label.after(guidance, feedback);
      const activeInput = form.querySelector('[name="active"]');
      const updateRestorationRequirement = () => {
        passwordInput.required = activeInput.checked;
        passwordInput.setCustomValidity('');
        feedback.textContent = 'Set a new temporary password before restoring access.';
        feedback.hidden = !activeInput.checked || Boolean(passwordInput.value.trim());
      };
      passwordInput.addEventListener('input', updateRestorationRequirement);
      activeInput.addEventListener('change', updateRestorationRequirement);
      updateRestorationRequirement();
    }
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

  const showAllNotices = () => Object.assign(state, { notificationIssuesOnly: false,
    listOffsets: { ...state.listOffsets, notifications: 0, orderNotices: 0 } });
  // A later page can empty while staff work through it; step back instead of saying nothing is waiting.
  const steppedBack = (kind, count) => {
    if (count || !state.listOffsets[kind]) return false;
    state.listOffsets[kind] = Math.max(0, state.listOffsets[kind] - 200);
    return true;
  };

  async function load(view, restoreNavigationFocus = false) {
    if (state.admin?.mustChangePassword) { renderRequiredPasswordChange(); return; }
    if (['accounts', 'operations'].includes(view) && !superPortal) return;
    keepResumedProductDraft();
    const sequence = ++loadSequence;
    const stale = new Error('A newer admin view is loading.');
    const current = async promise => {
      const value = await promise;
      if (sequence !== loadSequence) throw stale;
      return value;
    };
    state.view = view;
    state.notice = '';
    const chooser = root.querySelector('.admin-mobile-sections');
    if (chooser) chooser.open = false;
    shell(`<div class="admin-loading" role="status"><span class="admin-loading-mark" aria-hidden="true">CH</span><p>Loading ${escapeHtml(sections.find(([id]) => id === view)?.[1].toLowerCase() || 'workspace')}…</p></div>`);
    try {
      if (view === 'dashboard') {
        const [dashboard, settings, notifications, capacity] = await current(Promise.all([api('/api/admin/dashboard'), api('/api/admin/settings'), api('/api/admin/notifications').catch(error => ({ loadError: error.message })), api('/api/admin/booking-capacity')]));
        renderDashboard(dashboard, settings.settings || {}, notifications, capacity);
      }
      else if (view === 'monthly-growth') await mountMonthlyGrowth(root, (...args) => current(api(...args)), shell);
      else if (view === 'products') {
        const [catalogue, library] = await current(Promise.all([api('/api/admin/products'), api('/api/admin/media').catch(() => null)]));
        state.payload.mediaUsage = library?.usage || null;
        state.payload.products = catalogue.products || [];
        state.payload.productCategories = catalogue.categories || [];
        renderProducts(state.payload.products);
      }
      else if (view === 'orders') {
        const query = state.selectedOrderId ? `orderId=${state.selectedOrderId}` : `offset=${state.listOffsets.orders || 0}${state.orderRequestsOnly ? '&status=REQUESTED' : ''}`;
        const result = await current(api(`/api/admin/orders?${query}`));
        if (!state.selectedOrderId && steppedBack('orders', result.orders?.length)) return load(view, restoreNavigationFocus);
        renderOrders(result.orders || []);
        if (state.orderRequestsOnly && !state.selectedOrderId) decorateRecordQueue('orders', result.orders?.length || 0);
        if (!state.selectedOrderId) appendListPager('orders', 'orders', result.orders?.length || 0, result.nextOffset);
      }
      else if (view === 'order-quotes') await mountOrderQuotes(root, (...args) => current(api(...args)), shell, superPortal, state.selectedQuoteOrderId);
      else if (view === 'enquiries') {
        const query = state.selectedEnquiryId ? `enquiryId=${state.selectedEnquiryId}` : `offset=${state.listOffsets.enquiries || 0}${state.newEnquiriesOnly ? '&status=NEW' : ''}`;
        const result = await current(api(`/api/admin/enquiries?${query}`));
        if (!state.selectedEnquiryId && steppedBack('enquiries', result.enquiries?.length)) return load(view, restoreNavigationFocus);
        renderEnquiries(result.enquiries || []);
        if (state.newEnquiriesOnly && !state.selectedEnquiryId) decorateRecordQueue('enquiries', result.enquiries?.length || 0);
        if (!state.selectedEnquiryId) appendListPager('enquiries', 'enquiries', result.enquiries?.length || 0, result.nextOffset);
      }
      else if (view === 'notifications') {
        const result = await current(api(`/api/admin/notifications?offset=${state.listOffsets.notifications || 0}&orderNoticeOffset=${state.listOffsets.orderNotices || 0}${state.notificationIssuesOnly ? '&issues=1' : ''}`));
        const steps = [steppedBack('notifications', result.jobs?.length), steppedBack('orderNotices', result.orderNotices?.jobs?.length)];
        if (steps.some(Boolean)) return load(view, restoreNavigationFocus);
        renderNotifications(result);
        appendListPager('notifications', 'notifications', result.jobs?.length || 0, result.nextOffset);
        appendListPager('notifications', 'orderNotices', result.orderNotices?.jobs?.length || 0,
          result.orderNotices?.nextOffset, '.admin-order-notices');
      }
      else if (view === 'body-checkins') {
        const result = await current(api(`/api/admin/body-checkins?offset=${state.listOffsets['body-checkins'] || 0}${state.newCheckinsOnly ? '&status=NEW' : ''}`));
        if (steppedBack('body-checkins', result.checkins?.length)) return load(view, restoreNavigationFocus);
        renderBodyCheckins(result.checkins || []);
        if (state.newCheckinsOnly) decorateRecordQueue('body-checkins', result.checkins?.length || 0);
        appendListPager('body-checkins', 'body-checkins', result.checkins?.length || 0, result.nextOffset);
      }
      else if (view === 'bookings') {
        const range = calendarRange(calendarUi.anchor, calendarUi.view);
        const allBookings = async () => {
          const rows = [];
          let offset = 0;
          do {
            const page = await current(api(`/api/admin/bookings?from=${range.from}&to=${range.to}&offset=${offset}`));
            rows.push(...(page.bookings || []));
            offset = page.nextOffset;
          } while (offset != null);
          return rows;
        };
        const [bookings, services, therapists, upcoming, requested] = await current(Promise.all([allBookings(), api('/api/admin/services'), api('/api/admin/therapists'), api('/api/admin/bookings?upcoming=1'), api(`/api/admin/bookings?requested=1&offset=${state.listOffsets.requested || 0}`)]));
        if (steppedBack('requested', requested.bookings?.length)) return load(view, restoreNavigationFocus);
        renderBookings(bookings, services.services || [], therapists.therapists || [], upcoming.bookings || [], requested.bookings || [], requested.nextOffset);
        root.querySelector('#admin-requested-title')?.setAttribute('tabindex', '-1');
      }
      else if (view === 'availability') {
        const [services, therapists, settings, notifications, capacity] = await current(Promise.all([api('/api/admin/services'), api('/api/admin/therapists?readiness=1'), api('/api/admin/settings'), api('/api/admin/notifications').catch(error => ({ enabled: false, loadError: error.message, jobs: [] })), api('/api/admin/booking-capacity')]));
        renderAvailability(services.services || [], therapists.therapists || [], settings.settings || {}, notifications, therapists.calendarReconciled === true, capacity);
        if (state.capacityDraft != null) { root.querySelector('.admin-capacity-form input[name=capacityRooms]').value = state.capacityDraft; state.capacityDraft = null; }
      } else if (view === 'service-facts') {
        await mountServiceFactsEditor(root, (...args) => current(api(...args)), shell, superPortal);
      } else if (view === 'settings') {
        const [record, history] = await current(Promise.all([api('/api/admin/settings'), api('/api/admin/business-profile/history')]));
        renderSettings(record.settings || {}, history.history || []);
      }
      else if (view === 'content') await mountContentEditor(root, (...args) => current(api(...args)), shell, notice, superPortal);
      else if (view === 'accounts') renderAccounts((await current(api('/api/admin/users'))).users || []);
      else if (view === 'operations') { shell(operationsPage()); mountOperations(root, state.csrfToken); }
      else if (view === 'security') renderSecurity();
      return true;
    } catch (error) {
      if (sequence !== loadSequence || error === stale) return;
      if (error.status === 401) { state.admin = null; await showLogin('Your session ended. Please sign in again.'); }
      else renderError(error.message);
      return false;
    } finally {
      if (restoreNavigationFocus && state.admin && sequence === loadSequence) {
        const destination = window.innerWidth <= 800
          ? root.querySelector('.admin-mobile-sections summary')
          : root.querySelector(`.admin-desktop-nav [data-admin-view="${view}"]`);
        destination?.focus({ preventScroll: true });
      }
    }
  }

  function hasUnsavedBookingDraft() {
    return state.view === 'availability' && Boolean(root.querySelector('.admin-booking-section[data-dirty="true"]'));
  }

  function leavingUnsavedTherapistRow(control) {
    const form = control.closest('form[data-admin-form="therapist"]');
    if (!form) return false;
    const changed = form.elements.name.value !== form.elements.name.defaultValue
      || form.elements.active.checked !== form.elements.active.defaultChecked;
    return changed && !window.confirm('This therapist row has unsaved changes. Leave without saving them?');
  }

  window.addEventListener('beforeunload', event => {
    if (!hasUnsavedBookingDraft()) return;
    event.preventDefault();
    event.returnValue = '';
  });

  root.addEventListener('click', async event => {
    const scheduleStart = event.target.closest('[data-schedule-start]');
    if (scheduleStart) {
      const form = scheduleStart.closest('form[data-admin-form="booking-schedule"]');
      form.elements.time.value = scheduleStart.dataset.scheduleStart;
      form.querySelectorAll('[data-schedule-start]').forEach(button => button.setAttribute('aria-pressed', String(button === scheduleStart)));
      form.querySelector('.admin-schedule-slot-status').textContent = `${scheduleStart.dataset.scheduleStart} selected. Save the appointment change to recheck this start.`;
      form.querySelector('button[type="submit"]').disabled = false;
      return;
    }
    const scheduleRefresh = event.target.closest('[data-schedule-refresh]');
    if (scheduleRefresh) { await refreshSchedulePreview(scheduleRefresh.closest('form[data-admin-form="booking-schedule"]')); return; }
    const scheduleSummary = event.target.closest('.admin-reschedule > summary');
    if (scheduleSummary && !scheduleSummary.parentElement.open) setTimeout(() => refreshSchedulePreview(scheduleSummary.parentElement.querySelector('form')), 0);
    const calendarView = event.target.closest('[data-calendar-view]');
    const calendarMove = event.target.closest('[data-calendar-move]');
    const calendarToday = event.target.closest('[data-calendar-today]');
    const calendarDay = event.target.closest('button[data-calendar-day]');
    if (calendarView || calendarMove || calendarToday || calendarDay) {
      if (calendarView) {
        if (calendarView.dataset.calendarView === 'month' && calendarUi.view !== 'month') calendarUi.preferredDay = Number(calendarUi.anchor.slice(-2));
        calendarUi.view = calendarView.dataset.calendarView;
      }
      else if (calendarMove) calendarUi.anchor = moveCalendar(calendarUi.anchor, calendarUi.view, Number(calendarMove.dataset.calendarMove), calendarUi.preferredDay);
      else if (calendarToday) { calendarUi.anchor = todayIso(); calendarUi.preferredDay = Number(calendarUi.anchor.slice(-2)); }
      else if (calendarDay) {
        calendarUi.view = 'day'; calendarUi.anchor = calendarDay.dataset.calendarDay;
        calendarUi.preferredDay = Number(calendarUi.anchor.slice(-2));
        if (calendarDay.closest('.admin-upcoming-queue')) { calendarUi.status = 'all'; calendarUi.therapist = 'all'; }
      }
      await load('bookings');
      const calendarTitle = root.querySelector('#admin-calendar-title');
      calendarTitle?.scrollIntoView({ block: 'start', behavior: 'instant' });
      calendarTitle?.focus({ preventScroll: true });
      return;
    }
    const calendarBooking = event.target.closest('[data-calendar-booking]');
    if (calendarBooking) {
      const records = root.querySelector('#admin-booking-records');
      if (records) records.open = true;
      const card = root.querySelector(`#admin-booking-${Number(calendarBooking.dataset.calendarBooking)}`);
      card?.scrollIntoView({ block: 'start', behavior: 'instant' });
      card?.querySelector('h2')?.focus({ preventScroll: true });
      return;
    }
    const enquiryOpen = event.target.closest('[data-admin-enquiry-open]');
    if (enquiryOpen) {
      state.selectedEnquiryId = Number(enquiryOpen.dataset.adminEnquiryOpen);
      await load('enquiries', true);
      const card = root.querySelector(`#admin-enquiry-${state.selectedEnquiryId}`);
      card?.scrollIntoView({ block: 'start' });
      const heading = card?.querySelector('h2');
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      return;
    }
    const allEnquiries = event.target.closest('[data-admin-enquiries-all]');
    if (allEnquiries) { state.newEnquiriesOnly = false; state.selectedEnquiryId = null; state.listOffsets.enquiries = 0; await load('enquiries', true); return; }
    const orderOpen = event.target.closest('[data-admin-order-open]');
    if (orderOpen) { state.orderRequestsOnly = false; state.selectedOrderId = Number(orderOpen.dataset.adminOrderOpen); await load('orders', true); root.querySelector(`#admin-order-${state.selectedOrderId}`)?.scrollIntoView({ block: 'start' }); const heading = root.querySelector(`#admin-order-${state.selectedOrderId} h2`); if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); } return; }
    const allOrders = event.target.closest('[data-admin-orders-all]');
    if (allOrders) { state.orderRequestsOnly = false; state.selectedOrderId = null; state.listOffsets.orders = 0; await load('orders', true); return; }
    const noticeFilter = event.target.closest('[data-admin-notice-filter]');
    if (noticeFilter) {
      const fromOverview = !!noticeFilter.closest('.admin-stat-card, .admin-next-card');
      state.notificationIssuesOnly = noticeFilter.dataset.adminNoticeFilter === 'issues';
      state.listOffsets.notifications = 0;
      state.listOffsets.orderNotices = 0;
      if (await load('notifications', true) === undefined) return;
      if (fromOverview && window.innerWidth < 801) root.querySelector('.admin-mobile-sections summary')?.focus();
      else root.querySelector(`.admin-notification-filters [data-admin-notice-filter="${state.notificationIssuesOnly ? 'issues' : 'all'}"]`)?.focus();
      return;
    }
    const pageButton = event.target.closest('[data-admin-page-view]');
    if (pageButton) {
      const view = pageButton.dataset.adminPageView;
      const kind = pageButton.dataset.adminPageKind;
      if (!(kind in state.listOffsets)) return;
      state.listOffsets[kind] = Number(pageButton.dataset.adminPageOffset) || 0;
      if (await load(view) === undefined) return;
      // Lists that sit further down the page keep the person at that list.
      const list = { orderNotices: '.admin-order-notices', requested: '.admin-requested-queue' }[kind];
      const section = list && root.querySelector(list);
      (section || root.querySelector('.admin-main-top'))?.scrollIntoView({ block: 'start' });
      const title = section?.querySelector('h2') || root.querySelector('.admin-page-heading h1');
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
      return;
    }
    const quoteOpen = event.target.closest('[data-admin-quote-open]');
    if (quoteOpen) { state.selectedQuoteOrderId = Number(quoteOpen.dataset.adminQuoteOpen); await load('order-quotes'); return; }
    const capacityBooking = event.target.closest('[data-capacity-booking-id]');
    if (capacityBooking) {
      const id = Number(capacityBooking.dataset.capacityBookingId);
      state.capacityDraft = root.querySelector('.admin-capacity-form input[name=capacityRooms]')?.value;
      try {
        const result = await api(`/api/admin/bookings/${id}`);
        const booking = result.booking || result;
        calendarUi.view = 'day'; calendarUi.anchor = booking.date; calendarUi.status = 'all'; calendarUi.therapist = 'all';
        await load('bookings');
        const record = root.querySelector(`#admin-booking-${id}`);
        if (record) { record.closest('details')?.setAttribute('open', ''); record.classList.add('is-capacity-target'); record.scrollIntoView({ block: 'start' }); record.querySelector('h2')?.focus({ preventScroll: true });
          record.insertAdjacentHTML('afterbegin', `<p class="admin-capacity-selected" role="status">Selected from capacity conflict: ${escapeHtml(booking.reference || `Booking #${id}`)}</p><button type="button" class="admin-soft-link" data-admin-view="availability">← Back to capacity draft</button>`); }
      } catch (error) { notice(error.message, 'error'); }
      return;
    }
    const restore = event.target.closest('[data-profile-restore]');
    if (restore) {
      const prior = state.payload.businessProfileHistory?.find(item => Number(item.id) === Number(restore.dataset.profileRestore));
      if (!prior?.before || !window.confirm('Restore the previous public contact and studio location?')) return;
      restore.disabled = true;
      try { await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ business_profile: prior.before }) }); await load('settings'); notice('Previous contact and location restored.'); }
      catch (error) { restore.disabled = false; notice(error.message, 'error'); }
      return;
    }
    const capacityReturn = event.target.closest('.is-capacity-target [data-admin-view="availability"]');
    if (capacityReturn) {
      await load('availability');
      const input = root.querySelector('.admin-capacity-form input[name=capacityRooms]');
      input?.scrollIntoView({ block: 'center' });
      input?.focus({ preventScroll: true });
      return;
    }
    const view = event.target.closest('[data-admin-view]');
    if (view) {
      if (leavingUnsavedTherapistRow(view)) return;
      if (hasUnsavedBookingDraft() && !window.confirm('You have unsaved Booking setup changes. Leave without saving them?')) return;
      const section = view.dataset.adminView;
      if (section === 'products') state.productStockOnly = view.hasAttribute('data-admin-stock-queue');
      if (section === 'orders' && !('orderRecoveryReload' in view.dataset)) state.orderRequestsOnly = view.hasAttribute('data-admin-order-queue');
      if (section === 'enquiries') state.newEnquiriesOnly = view.hasAttribute('data-admin-new-queue');
      if (section === 'body-checkins') state.newCheckinsOnly = view.hasAttribute('data-admin-new-queue');
      // The recovery button after a rejected order save reloads the same page or linked order.
      if (!('orderRecoveryReload' in view.dataset)) {
        if (section === 'orders') state.selectedOrderId = null;
        if (section === 'enquiries') state.selectedEnquiryId = null;
        if (section === 'notifications') state.notificationIssuesOnly = false;
        (sectionLists[section] || []).forEach(kind => { state.listOffsets[kind] = 0; });
      }
      const loaded = await load(view.dataset.adminView, true);
      if (loaded && section === 'products' && state.productStockOnly) focusQueueRecord();
      if (loaded && ((section === 'orders' && state.orderRequestsOnly) || (section === 'enquiries' && state.newEnquiriesOnly) || (section === 'body-checkins' && state.newCheckinsOnly))) focusQueueRecord();
      if (loaded && section === 'bookings' && view.hasAttribute('data-admin-booking-queue')) {
        const heading = root.querySelector('#admin-requested-title');
        heading?.scrollIntoView({ block: 'start', behavior: 'instant' });
        heading?.focus({ preventScroll: true });
      }
      if (loaded && view.dataset.adminView === 'service-facts' && view.dataset.therapistId) {
        const factsForm = root.querySelector('.admin-service-facts-form');
        const chooser = factsForm?.elements.therapistId;
        if (chooser) {
          factsForm.elements.kind.value = 'THERAPIST_ELIGIBILITY';
          factsForm.elements.kind.dispatchEvent(new Event('change'));
          chooser.value = view.dataset.therapistId;
          factsForm.scrollIntoView({ block: 'start', behavior: 'instant' });
          chooser.focus({ preventScroll: true });
        }
      }
      return;
    }
    const product = event.target.closest('[data-product-id]');
    const galleryButton = event.target.closest('[data-gallery-action]');
    if (galleryButton) { changeGallery(galleryButton.closest('form'), galleryButton.dataset.galleryAction, Number(galleryButton.dataset.index)); return; }
    if (product) {
      keepResumedProductDraft();
      state.selectedProductId = Number(product.dataset.productId);
      renderProducts(state.payload.products || []);
      const heading = root.querySelector('.admin-detail-panel .admin-form-head h2');
      if (heading) {
        heading.tabIndex = -1;
        if (matchMedia('(max-width: 800px)').matches) heading.scrollIntoView({ block: 'start', behavior: 'instant' });
        heading.focus({ preventScroll: true });
      }
      return;
    }
    const action = event.target.closest('[data-admin-action]')?.dataset.adminAction;
    if (action === 'show-all-queue') {
      const section = event.target.closest('[data-queue-view]')?.dataset.queueView;
      if (section === 'products') state.productStockOnly = false;
      if (section === 'orders') state.orderRequestsOnly = false;
      if (section === 'enquiries') state.newEnquiriesOnly = false;
      if (section === 'body-checkins') state.newCheckinsOnly = false;
      if (section) { (sectionLists[section] || []).forEach(kind => { state.listOffsets[kind] = 0; }); await load(section, true); const heading = root.querySelector('.admin-page-heading h1'); if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); } }
      return;
    }
    if (action === 'check-product-save') { await checkProductSave(); return; }
    if (action === 'resume-product-draft') { resumeProductDraft(); return; }
    if (action === 'go-therapist-calendar') {
      if (leavingUnsavedTherapistRow(event.target)) return;
      const id = Number(event.target.closest('[data-therapist-id]')?.dataset.therapistId);
      const calendar = root.querySelector(`[data-therapist-calendar="${id}"]`);
      const heading = calendar?.querySelector('h3');
      calendar?.scrollIntoView({ block: 'start', behavior: 'instant' });
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      return;
    }
    if (action === 'toggle-field') {
      const input = event.target.closest('.admin-password-wrap')?.querySelector('input');
      if (input) { input.type = input.type === 'password' ? 'text' : 'password'; event.target.textContent = input.type === 'password' ? 'Show' : 'Hide'; event.target.setAttribute('aria-label', `${input.type === 'password' ? 'Show' : 'Hide'} ${input.name.replace(/([A-Z])/g, ' $1').toLowerCase()}`); event.target.setAttribute('aria-pressed', String(input.type === 'text')); }
    }
    if (action === 'new-product') { keepResumedProductDraft(); if (state.productStockOnly) { state.productStockOnly = false; renderProducts(state.payload.products || []); } state.selectedProductId = null; root.querySelector('.admin-detail-panel').innerHTML = productForm(null); root.querySelector('form[data-admin-form="product"] button[type="submit"]')?.insertAdjacentHTML('beforebegin', '<p class="admin-product-save-feedback" role="alert" hidden></p>'); root.querySelector('input[name=name]')?.focus(); }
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
      const detail = event.target.closest('.admin-notification-record, .admin-body-checkin')?.querySelector('.admin-notification-booking-detail');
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
    if (action === 'retry') await load(state.view, true);
    if (action === 'logout') {
      loadSequence += 1;
      try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch { /* Clear local state even if the server is unavailable. */ }
      state.admin = null; state.csrfToken = ''; await showLogin();
    }
  });

  root.addEventListener('change', event => {
    if (event.target.closest('form[data-admin-form="booking-schedule"]') && event.target.matches('[name="serviceId"], [name="therapistId"], [name="date"]')) {
      refreshSchedulePreview(event.target.closest('form'), true);
      return;
    }
    const calendarFilter = event.target.closest('[data-calendar-filter]');
    if (calendarFilter && calendarUi.cache) {
      calendarUi[calendarFilter.dataset.calendarFilter] = calendarFilter.value;
      notice('');
      renderBookings(calendarUi.cache.items, calendarUi.cache.services, calendarUi.cache.therapists, calendarUi.cache.upcoming, calendarUi.cache.requested, calendarUi.cache.requestedNextOffset);
      root.querySelector(`[data-calendar-filter="${calendarFilter.dataset.calendarFilter}"]`)?.focus();
      return;
    }
    const photo = event.target.closest('form[data-admin-form="product"] input[name="productPhoto"]');
    if (photo) {
      const form = photo.form;
      const file = photo.files?.[0];
      const feedback = form.querySelector('.admin-product-image-status');
      if (!file) { feedback.textContent = galleryOf(form)[0]?.file ? 'The photo you chose before is still selected.' : 'No new photo selected.'; return; }
      const release = lockForm(form);
      previewPhoto(file).finally(release).then(preview => {
        if (!form.isConnected || photo.files?.[0] !== file) return;
        const photos = galleryOf(form);
        photos[0] = { file, preview, alt: form.elements.photoAlt.value.trim() };
        renderGallery(form);
        feedback.textContent = 'Photo ready to upload when you save this product.';
        photo.focus();
      }, error => { photo.value = ''; feedback.textContent = error.message; photo.focus(); });
      return;
    }
    const gallery = event.target.closest('form[data-admin-form="product"] input[name="galleryPhotos"]');
    if (gallery) {
      const files = [...gallery.files];
      gallery.value = '';
      addGalleryPhotos(gallery.form, files);
      return;
    }
    const toggle = event.target.closest('.admin-setup-day input[type=checkbox]');
    if (!toggle) return;
    const row = toggle.closest('.admin-setup-day');
    row.dataset.dayState = toggle.checked ? 'open' : 'off';
    row.querySelector('.admin-day-state').textContent = toggle.checked ? 'Open' : 'Off';
    row.querySelectorAll('input[type=time]').forEach(input => { input.disabled = !toggle.checked; input.required = toggle.checked; });
    markBookingDraft(row.closest('form'));
  });

  root.addEventListener('input', event => {
    if (event.target.matches('form[data-admin-form="booking-schedule"] [name="time"]')) {
      const form = event.target.closest('form');
      form.querySelector('button[type="submit"]').disabled = !event.target.value;
      form.querySelectorAll('[data-schedule-start]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.scheduleStart === event.target.value)));
      if (event.target.value && !form.querySelector('[data-schedule-start][aria-pressed="true"]')) form.querySelector('.admin-schedule-slot-status').textContent = 'This manually entered time is not shown as available. Save will recheck every rule and may reject it.';
      return;
    }
    if (event.target.matches('form[data-admin-form="product"] input[name="photoAlt"], [data-gallery-alt]')) event.target.setCustomValidity('');
    const form = event.target.closest('form[data-admin-form=weekly-hours], form[data-admin-form=live-booking], form[data-admin-form=therapist-create]');
    if (form) markBookingDraft(form);
    if (form?.dataset.adminForm === 'therapist-create') {
      root.querySelector('.admin-service-created[data-created-therapist-id]')?.remove();
      form.querySelector('.admin-section-state').textContent = 'Not yet added';
    }
  });

  root.addEventListener('submit', async event => {
    const form = event.target.closest('[data-admin-form]');
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const kind = form.dataset.adminForm;
    const button = form.querySelector('button[type=submit]');
    let submittedProductDraft = null;
    if (button) button.disabled = true;
    if (kind === 'therapist-create') form.querySelector('.admin-section-state').textContent = 'Saving therapist…';
    try {
      if (kind === 'login') {
        const credentials = new FormData(form);
        const data = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: String(credentials.get('email') || '').trim(), password: String(credentials.get('password') || ''), expectedRole: portalRole }) });
        if (data.admin?.role !== portalRole) throw new Error(`This account cannot enter the ${superPortal ? 'Super Admin' : 'staff'} portal.`);
        state.admin = data.admin; state.csrfToken = data.csrfToken;
        if (data.admin.mustChangePassword) renderRequiredPasswordChange(); else await load(initialView);
      } else if (kind === 'bootstrap') {
        if (!superPortal) throw new Error('First account setup is only available in the Super Admin portal.');
        const credentials = new FormData(form);
        const email = String(credentials.get('email') || '').trim();
        const password = String(credentials.get('password') || '');
        await api('/api/admin/bootstrap', { method: 'POST', body: JSON.stringify({ setupToken: String(credentials.get('setupToken') || ''), email, password, displayName: String(credentials.get('displayName') || '').trim() }) });
        const data = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password, expectedRole: 'SUPER_ADMIN' }) });
        state.admin = data.admin; state.csrfToken = data.csrfToken;
        if (data.admin.mustChangePassword) renderRequiredPasswordChange(); else await load(initialView);
      } else if (kind === 'create-staff') {
        if (!superPortal) return;
        const data = new FormData(form);
        await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ displayName: String(data.get('displayName') || '').trim(), email: String(data.get('email') || '').trim(), password: String(data.get('password') || ''), role: 'STAFF', active: true }) });
        await load('accounts'); notice('Staff account created. Share the temporary password privately; no invitation was sent.');
      } else if (kind === 'staff-account') {
        if (!superPortal) return;
        const data = new FormData(form);
        const password = String(data.get('password') || '');
        const restoring = form.dataset.wasActive === 'false' && data.has('active');
        if (restoring && !password) {
          const feedback = form.querySelector('.admin-schedule-feedback');
          feedback.textContent = 'Set a new temporary password before restoring access.';
          feedback.hidden = false;
          form.elements.password.setCustomValidity(feedback.textContent);
          form.elements.password.reportValidity();
          return;
        }
        await api(`/api/admin/users/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ displayName: String(data.get('displayName') || '').trim(), email: String(data.get('email') || '').trim(), active: data.has('active'), ...(password ? { password } : {}) }) });
        await load('accounts'); notice(restoring ? 'Staff access restored. Share the new temporary password privately; they must change it after signing in.' : password ? 'Staff account and password saved. Tell the staff member privately; no message was sent.' : 'Staff account saved.');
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
      } else if (kind === 'product-category') {
        const data = new FormData(form);
        const label = String(data.get('label') || '').trim();
        const slug = form.dataset.slug || label.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
        if (!slug || slug.length < 2) throw new Error('Choose a category name with at least two letters.');
        const payload = { slug, label, description: String(data.get('description') || '').trim(), sortOrder: Number(data.get('sortOrder')), active: data.has('active') };
        await api(form.dataset.slug ? `/api/admin/product-categories/${encodeURIComponent(slug)}` : '/api/admin/product-categories',
          { method: form.dataset.slug ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
        await load('products');
        root.querySelector('.admin-category-manager').open = true;
        root.querySelector(`[data-admin-form="product-category"][data-slug="${slug}"] input[name="label"]`)?.focus();
        notice('Category saved. The public Shop will use the updated collection.');
      } else if (kind === 'business-facts') {
        const confirmed = form.elements.confirmed.checked;
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ business_facts_confirmed: confirmed }) });
        await load('settings'); notice(confirmed ? 'Business facts are marked as confirmed.' : 'Business facts are marked as not confirmed.');
      } else if (kind === 'product') {
        const data = new FormData(form);
        const photos = galleryOf(form);
        const undescribed = photos.findIndex((photo, index) => !photo.alt && (index || photo.file));
        if (undescribed >= 0) {
          const field = undescribed ? form.querySelector(`[data-gallery-alt="${undescribed}"]`) : form.elements.photoAlt;
          field.setCustomValidity('Describe the product photo before saving.'); field.reportValidity(); return;
        }
        if (photos[0] && !photos[0].alt) photos[0].alt = String(data.get('name')).trim().slice(0, 160);
        const payload = { name: String(data.get('name')).trim(), cat: data.get('cat'), desc: String(data.get('desc') || '').trim(), price: data.get('price') === '' ? null : Number(data.get('price')), stockStatus: data.get('stockStatus'), stockQuantity: data.get('stockQuantity') === '' ? null : Number(data.get('stockQuantity')), active: data.has('active'), featured: data.has('featured') };
        const id = form.dataset.id;
        const wasFeatured = state.payload.products?.find(item => item.id === Number(id))?.featured === true;
        submittedProductDraft = productDraftOf(form, photos);
        const saved = await saveProductWithPhotos(form, photos, images => api(id ? `/api/admin/products/${id}` : '/api/admin/products', { method: id ? 'PATCH' : 'POST', body: JSON.stringify({ ...payload, images }) }));
        if (form.dataset.productRecoveryDraft === 'true' || (state.productRecovery?.checked && state.productRecovery.draft.id && Number(saved.id) === Number(state.productRecovery.draft.id))) state.productRecovery = null;
        state.selectedProductId = Number(saved.id); await load('products');
        const savedMessage = saved.spotlightCleared || (wasFeatured && !payload.featured)
          ? 'Product saved. The Shop spotlight returned to an automatic eligible choice.'
          : saved.spotlightSelected
          ? 'Product saved. This is now the single Shop spotlight choice.'
          : 'Product saved. The public collection will use the updated details.';
        notice(savedMessage);
        const heading = root.querySelector('.admin-detail-panel .admin-form-head h2');
        if (heading) {
          const feedback = document.createElement('p');
          feedback.className = 'admin-product-saved'; feedback.setAttribute('role', 'status'); feedback.textContent = savedMessage;
          heading.after(feedback);
          heading.tabIndex = -1;
          if (matchMedia('(max-width: 800px)').matches) heading.scrollIntoView({ block: 'start', behavior: 'instant' });
          heading.focus({ preventScroll: true });
        }
      } else if (kind === 'order') {
        const data = new FormData(form);
        const paymentEvidence = data.get('status') === 'PAID' && form.dataset.currentStatus !== 'PAID'
          ? { method: data.get('paymentMethod'), amount: Number(data.get('paymentAmount')).toFixed(2), reference: data.get('paymentReference') }
          : undefined;
        const fulfilmentEvidence = data.get('status') === 'FULFILLED' && form.dataset.currentStatus === 'PAID'
          ? { method: form.dataset.fulfilmentMethod,
            recipientName: String(data.get('fulfilmentRecipient') || '').trim(), reference: String(data.get('fulfilmentReference') || '').trim(), confirmedComplete: data.has('fulfilmentConfirmed') }
          : undefined;
        const saved = await api(`/api/admin/orders/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: data.get('status'), ...(form.dataset.hasQuote === 'true' ? {} : { paymentLink: String(data.get('paymentLink') || '').trim() }), paymentEvidence, fulfilmentEvidence }) });
        const orderReference = form.dataset.reference || `Order #${form.dataset.id}`;
        const previousStatus = form.dataset.currentStatus;
        const nextStatus = String(saved.status || data.get('status'));
        let message = `Order ${orderReference} saved as ${nextStatus.replaceAll('_', ' ').toLowerCase()}. Contact the customer about the next step.`;
        if (previousStatus === 'REQUESTED' && nextStatus === 'CONFIRMED') message = `Order ${orderReference} confirmed. Item stock is now held for this order. See Products for exact held and available quantities, then update the customer.`;
        else if (['CONFIRMED', 'AWAITING_PAYMENT'].includes(previousStatus) && nextStatus === 'CANCELLED') message = `Order ${orderReference} cancelled. Its held item stock is released for new orders. See Products for current quantities and update the customer.`;
        else if (previousStatus === 'REQUESTED' && nextStatus === 'CANCELLED') message = `Order ${orderReference} cancelled. No stock hold was released because this request had not been confirmed. Update the customer.`;
        else if (fulfilmentEvidence) message = saved.communication === 'MANUAL_CONTACT' ? `Order ${orderReference} completed and stock recorded. No customer email is saved; contact them directly.` : `Order ${orderReference} completed and stock recorded. Customer email is held; check Notifications for its status.`;
        await load('orders'); notice(message);
      } else if (kind === 'fulfilment-proof') {
        const data = new FormData(form);
        await api(`/api/admin/orders/${form.dataset.id}/fulfilment-proof`, { method: 'POST', body: JSON.stringify({
          method: form.dataset.method, recipientName: String(data.get('fulfilmentRecipient') || '').trim(),
          reference: String(data.get('fulfilmentReference') || '').trim(),
          reason: String(data.get('reason') || '').trim(), confirmedComplete: data.has('fulfilmentConfirmed'),
        }) });
        await load('orders'); notice('Completion evidence saved. Stock was not deducted again. Contact the customer directly if the earlier details were wrong.');
      } else if (kind === 'payment-reconcile') {
        const fields = new FormData(form);
        const providerStatus = String(fields.get('providerStatus') || '');
        const amount = providerStatus === 'PAID' ? Number(fields.get('amount')).toFixed(2) : undefined;
        await api(`/api/admin/orders/${form.dataset.id}/reconcile-payment`, { method: 'POST', body: JSON.stringify({
          providerStatus, providerReference: String(fields.get('providerReference') || '').trim(),
          refundReference: String(fields.get('refundReference') || '').trim(), amount,
          acknowledgeProviderChecked: fields.has('acknowledgeProviderChecked'),
        }) });
        await load('orders'); notice('Provider review recorded and the order updated. Tell the customer the outcome; no message was sent automatically.');
      } else if (kind === 'enquiry') {
        const status = String(new FormData(form).get('status') || '');
        await api(`/api/admin/enquiries/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        await load('enquiries'); notice('Enquiry status saved. Please reply to the visitor directly; no message was sent automatically.');
      } else if (kind === 'notification-reissue') {
        const requestId = form.dataset.requestId || crypto.randomUUID();
        form.dataset.requestId = requestId;
        const acknowledgeDuplicateRisk = new FormData(form).has('acknowledgeDuplicateRisk');
        await api(`/api/admin/notifications/${form.dataset.id}/reissue`, { method: 'POST', body: JSON.stringify({ requestId, acknowledgeDuplicateRisk }) });
        showAllNotices();
        await load('notifications'); notice('An audited email reissue was queued. Check its new job status here; gateway acceptance does not prove inbox receipt.');
      } else if (kind === 'order-notice-reissue') {
        const requestId = form.dataset.requestId || crypto.randomUUID();
        form.dataset.requestId = requestId;
        await api(`/api/admin/order-notices/${form.dataset.id}/reissue`, { method: 'POST', body: JSON.stringify({ requestId, acknowledgeDuplicateRisk: new FormData(form).has('acknowledgeDuplicateRisk') }) });
        showAllNotices();
        await load('notifications'); notice('A current order notice was reissued and held for the approved sender. Gateway acceptance and inbox receipt are separate.');
      } else if (kind === 'notice-handled') {
        await api(`/api/admin/${form.dataset.outbox}/${form.dataset.id}/handled`, { method: 'POST', body: '{}' });
        await load('notifications'); notice('Marked as handled and removed from Message issues. No email was sent.');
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
        const updated = await api(`/api/admin/bookings/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: new FormData(form).get('status') }) });
        state.rescheduledBookingId = null;
        state.bookingCommunication = { bookingId: Number(form.dataset.id), message: updated.communication?.customer ? 'Client status email queued; delivery is not yet verified. Review Notifications for failures and contact the client if needed.' : 'No client status email was queued. Contact the client directly and record the outcome.' };
        calendarUi.status = 'all';
        await load('bookings'); notice(`Appointment status saved. ${state.bookingCommunication.message}`);
        focusSavedBooking(form.dataset.id);
      } else if (kind === 'booking-schedule') {
        const data = new FormData(form);
        const updated = await api(`/api/admin/bookings/${form.dataset.id}/schedule`, { method: 'PATCH', body: JSON.stringify({ serviceId: Number(data.get('serviceId')), therapistId: Number(data.get('therapistId')), date: String(data.get('date')), time: String(data.get('time')) }) });
        if (updated.changed === false) { notice('No appointment details changed.'); return; }
        state.rescheduledBookingId = Number(form.dataset.id);
        state.bookingCommunication = { bookingId: Number(form.dataset.id), message: updated.communication?.customer ? 'Revised appointment email queued; delivery is not yet verified. Confirm the new request and review Notifications.' : 'No revised appointment email was queued. Contact the client directly before confirming the new request.' };
        calendarUi.view = 'day'; calendarUi.anchor = String(data.get('date')); calendarUi.status = 'all';
        await load('bookings'); notice(`Appointment changed and returned to Requested. ${state.bookingCommunication.message}`);
        focusSavedBooking(form.dataset.id);
      } else if (kind === 'therapist-create') {
        const otherDraft = root.querySelector('.admin-booking-section[data-dirty="true"]:not([data-admin-form="therapist-create"])');
        if (otherDraft) { showBookingSectionError(form, new Error('Save the other Booking setup changes before adding this therapist.')); return; }
        const name = String(new FormData(form).get('name') || '').trim();
        const created = await api('/api/admin/therapists', { method: 'POST', body: JSON.stringify({ name }) });
        state.createdTherapistId = Number(created.id);
        state.therapistResultKind = 'created';
        if (await load('availability')) {
          focusTherapistResult();
          notice('Therapist added as inactive. Set the calendar and propose treatment eligibility for review.');
        }
      } else if (kind === 'service' || kind === 'therapist') {
        if (hasUnsavedBookingDraft()) { showBookingSectionError(form, new Error('Save therapist calendars, weekly hours, closed dates or live switch changes before updating this treatment or therapist.')); return; }
        const data = new FormData(form);
        const payload = kind === 'service' ? { name: String(data.get('name')).trim(), durationMinutes: Number(data.get('durationMinutes')), bufferMinutes: Number(data.get('bufferMinutes')), active: data.has('active') } : { name: String(data.get('name')).trim(), active: data.has('active') };
        const saved = await api(`/api/admin/${kind === 'service' ? 'services' : 'therapists'}/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        await load('availability'); notice(kind === 'service' ? `Treatment schedule saved.${saved.pendingReview?.length ? ` Public name or activation change is pending independent review in Treatment details.` : ''}${saved.clientUpdateNeeded ? ` ${Number(saved.adjustedFutureBookings) || 0} future appointment(s) have an updated end time; please tell affected clients. Status notices are queued where email is available; delivery is not verified.` : ''}` : 'Therapist saved.');
      } else if (kind === 'booking-capacity') {
        const value = Number(form.elements.capacityRooms.value);
        const saved = await api('/api/admin/booking-capacity', { method: 'PATCH', body: JSON.stringify({ capacityRooms: value,
          expectedCapacityRevision: Number(state.bookingCapacity?.capacityRevision || 0) }) });
        state.bookingCapacity = await api('/api/admin/booking-capacity');
        form.querySelector('.admin-section-state').textContent = `Saved: ${saved.capacityRooms} · Revision ${saved.capacityRevision}`;
        form.querySelector('.admin-capacity-readiness').textContent = capacityReadiness(state.bookingCapacity);
        form.querySelector('.admin-section-feedback').hidden = true;
        form.querySelector('.admin-capacity-conflicts').replaceChildren();
        notice('Treatment-space capacity saved. Review the live switch separately.');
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
          const canOpen = state.bookingPrereqs.hasService && state.bookingPrereqs.hasTherapist && state.bookingPrereqs.hasHours && state.bookingPrereqs.workerHealthy && state.bookingPrereqs.calendarReconciled;
          const liveControl = liveForm.querySelector('input[name=booking_enabled]');
          if (!liveControl.checked) liveControl.disabled = !canOpen;
          liveForm.querySelector('.admin-live-prereq').textContent = liveBookingPrereqText(state.bookingPrereqs);
        }
        savedBookingSection(form, 'Weekly hours saved'); notice('Weekly opening days and all time windows saved. Live booking stays in its current state.');
      } else if (kind === 'closed-dates') {
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ closed_dates: state.closedDatesDraft }) });
        savedBookingSection(form, 'Closed dates saved');
        const draft = form.querySelector('.admin-closed-draft');
        if (draft) draft.textContent = 'Closed dates saved. Future slots now follow this list.';
        notice('One-off closed dates saved. Existing appointments were not moved.');
      } else if (kind === 'live-booking') {
        if (root.querySelector('form[data-admin-form=weekly-hours][data-dirty="true"], form[data-admin-form=closed-dates][data-dirty="true"], form[data-therapist-calendar][data-dirty="true"]')) {
          showBookingSectionError(form, new Error('Save therapist calendars, studio weekly hours and closed dates first, then choose whether to open live requests.'));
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
      } else if (kind === 'business-profile') {
        const data = new FormData(form);
        const business_profile = Object.fromEntries(['street', 'suburb', 'city', 'postalCode', 'callPhone'].map(key => [key, String(data.get(key) || '').trim()]));
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ business_profile }) });
        await load('settings'); notice('Public contact and studio location saved.');
      } else if (kind === 'settings') {
        const data = new FormData(form);
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ whatsapp_phone: String(data.get('whatsapp_phone')).replace(/\D/g, ''), contact_email: String(data.get('contact_email') || '').trim() }) });
        const refreshed = await load('settings');
        if (refreshed === false) notice('Contact details were saved, but this view could not reload. Choose Try again to check the saved values.', 'error');
        else if (refreshed === true) notice('Site settings saved.');
        if (refreshed === false && !state.admin) {
          const loginFeedback = root.querySelector('.admin-login-error');
          if (loginFeedback) loginFeedback.textContent = 'Contact details were saved, but your session ended while refreshing. Sign in again to check the saved values.';
        }
        const feedback = root.querySelector('.admin-feedback');
        if (feedback && refreshed !== undefined) { feedback.tabIndex = -1; feedback.focus({ preventScroll: true }); feedback.scrollIntoView({ block: 'nearest' }); }
      }
    } catch (error) {
      if (kind === 'product' && error.productOutcomeUncertain && submittedProductDraft) {
        state.productRecovery = { draft: submittedProductDraft, checked: false, checkError: false, possibleMatches: 0 };
        if (form.isConnected) form.dataset.productRecoveryDraft = 'true';
        if (state.view === 'products') {
          root.querySelector('.admin-product-recovery')?.remove();
          root.querySelector('.admin-page-heading')?.insertAdjacentHTML('afterend', productRecoveryBanner());
        }
      }
      if (kind === 'therapist-create') {
        const name = String(new FormData(form).get('name') || '').trim();
        if (name && (error.code === 'THERAPIST_EXISTS' || error.status === 503 || !error.status)) {
          await recoverTherapistCreate(form, name, error);
          return;
        }
        showBookingSectionError(form, error);
        const feedback = form.querySelector('.admin-section-feedback');
        if (feedback) { feedback.tabIndex = -1; feedback.focus({ preventScroll: true }); }
        return;
      }
      if (['service', 'therapist'].includes(kind) && error.code === 'CAPABILITY_CONFLICT' && Array.isArray(error.details?.affectedBookings)) {
        form.querySelector('.admin-service-conflicts')?.remove();
        const panel = document.createElement('div');
        panel.className = 'admin-service-conflicts';
        panel.innerHTML = `<strong>This change would leave ${error.details.affectedBookings.length} future appointment${error.details.affectedBookings.length === 1 ? '' : 's'} without a bookable treatment or therapist</strong><p>Reschedule or cancel the appointments below, then save this change again. Their current times have not moved.</p><ul>${error.details.affectedBookings.map(booking => `<li>${escapeHtml(booking.reference || `Booking #${booking.id}`)} · ${escapeHtml(booking.date || '')} ${escapeHtml(booking.time || '')}</li>`).join('')}</ul><button type="button" class="admin-outline" data-admin-view="bookings">Open appointments ↗</button>`;
        form.append(panel);
        panel.querySelector('[data-admin-view]')?.focus();
      }
      if (kind === 'service' && ['REVIEW_REQUIRED', 'RESOLUTION_REQUIRED'].includes(error.code) && Array.isArray(error.details?.affectedBookings)) {
        form.querySelector('.admin-service-conflicts')?.remove();
        const affected = error.details.affectedBookings;
        const durationChanged = Number(form.elements.durationMinutes.value) !== Number(form.elements.durationMinutes.defaultValue);
        const panel = document.createElement('div');
        panel.className = 'admin-service-conflicts';
        panel.innerHTML = `<strong>${affected.length} future appointment${affected.length === 1 ? '' : 's'} need review</strong><p>${durationChanged ? 'A changed session length needs the client contacted. The team must confirm the revised appointment again.' : 'Record how each existing request will be handled. This does not cancel an existing appointment.'}</p>${affected.map(booking => `<label>${escapeHtml(booking.reference || `Booking #${booking.id}`)} · ${escapeHtml(booking.date || '')} ${escapeHtml(booking.time || '')}<select data-review-booking-id="${Number(booking.id)}" required><option value="">Choose an action</option>${durationChanged ? '' : '<option value="honor_existing">Honor existing appointment</option>'}<option value="contacted">Contacted client</option></select></label>`).join('')}<button type="button" class="admin-outline" data-retry-service>Save reviewed change</button><p role="status" aria-live="polite"></p>`;
        form.append(panel);
        panel.querySelector('[data-retry-service]').addEventListener('click', async () => {
          const selects = [...panel.querySelectorAll('[data-review-booking-id]')];
          if (selects.some(select => !select.value)) { panel.querySelector('[role=status]').textContent = 'Choose an action for every listed appointment.'; selects.find(select => !select.value)?.focus(); return; }
          const values = new FormData(form);
          const resolutionActions = Object.fromEntries(selects.map(select => [select.dataset.reviewBookingId, select.value]));
          const payload = { name: String(values.get('name')).trim(), durationMinutes: Number(values.get('durationMinutes')), bufferMinutes: Number(values.get('bufferMinutes')), active: values.has('active'), reviewedBookingIds: selects.map(select => Number(select.dataset.reviewBookingId)), resolutionActions };
          panel.querySelector('[data-retry-service]').disabled = true;
          try { await api(`/api/admin/services/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify(payload) }); await load('availability'); notice('Reviewed treatment change saved. Contact or reschedule listed clients as recorded. Status notices are queued where email is available; delivery is not verified.'); }
          catch (retryError) { panel.querySelector('[role=status]').textContent = retryError.message; panel.querySelector('[data-retry-service]').disabled = false; }
        });
      }
      if (kind === 'login' || kind === 'bootstrap') root.querySelector('.admin-login-error').textContent = error.message;
      else {
        const uncertainFulfilment = kind === 'order' && form.elements.status?.value === 'FULFILLED' && !error.status;
        const orderConflict = kind === 'order' && error.status === 409;
        if (orderConflict) {
          form.elements.status.value = form.dataset.currentStatus;
          form.elements.status.dispatchEvent(new Event('change'));
        }
        const failureMessage = uncertainFulfilment
          ? 'The completion response was lost. It may already be saved and stock may have changed. Reload Orders and check this order’s recorded proof before trying again.'
          : orderConflict
            ? `Order ${form.dataset.reference || `#${form.dataset.id}`} was not updated. ${error.message}`
            : error.message;
        notice((kind === 'order' && form.isConnected) || (kind === 'product' && (form.isConnected || error.productOutcomeUncertain && state.view === 'products')) ? '' : failureMessage, 'error');
        if (kind === 'product') {
          const feedback = form.querySelector('.admin-product-save-feedback');
          if (feedback && form.isConnected) {
            feedback.textContent = failureMessage;
            feedback.hidden = false;
            if (error.productOutcomeUncertain) {
              const check = document.createElement('button');
              check.type = 'button'; check.className = 'admin-soft-link'; check.dataset.adminAction = 'check-product-save'; check.textContent = 'Check Products ↻';
              feedback.after(check);
            }
            feedback.scrollIntoView({ block: 'nearest' }); feedback.tabIndex = -1; feedback.focus({ preventScroll: true });
          } else if (error.productOutcomeUncertain && state.view === 'products') {
            const heading = root.querySelector('#admin-product-recovery-title');
            if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); heading.scrollIntoView({ block: 'nearest' }); }
          }
        }
        if (kind === 'settings' || kind === 'business-facts') {
          const feedback = form.querySelector('.admin-section-feedback');
          if (feedback) { feedback.textContent = failureMessage; feedback.hidden = false; feedback.tabIndex = -1; feedback.focus({ preventScroll: true }); feedback.scrollIntoView({ block: 'nearest' }); }
        }
        if (['weekly-hours', 'closed-dates', 'live-booking', 'service', 'therapist'].includes(kind)) showBookingSectionError(form, error);
        if (kind === 'booking-capacity') {
          const panel = form.querySelector('.admin-capacity-conflicts');
          const feedback = form.querySelector('.admin-section-feedback');
          feedback.textContent = error.message;
          feedback.hidden = false;
          const rows = error.details?.affectedBookings || [];
          panel.innerHTML = capacityLinks(rows);
          if (error.details?.current) {
            state.bookingCapacity = { ...state.bookingCapacity, ...error.details.current };
            form.querySelector('.admin-section-state').textContent = `Draft: ${form.elements.capacityRooms.value} · Saved: ${error.details.current.capacityRooms ?? 'Not set'} · Revision ${error.details.current.capacityRevision}`;
          }
          form.elements.capacityRooms.focus();
        }
        if (kind === 'order' || kind === 'fulfilment-proof' || kind === 'notification-reissue' || kind === 'order-notice-reissue' || kind === 'notice-handled' || kind === 'notification-test-send' || kind === 'notification-inbox-verify') { const feedback = kind === 'order' ? form.querySelector(':scope > .admin-section-feedback') : form.querySelector('.admin-section-feedback'); if (feedback) { feedback.textContent = failureMessage; feedback.hidden = false; feedback.scrollIntoView({ block: 'nearest' }); feedback.tabIndex = -1; feedback.focus({ preventScroll: true }); form.querySelector('[data-order-recovery-reload]')?.remove(); if (uncertainFulfilment || orderConflict) { const reload = document.createElement('button'); reload.type = 'button'; reload.className = 'admin-outline'; reload.dataset.adminView = 'orders'; reload.dataset.orderRecoveryReload = ''; reload.textContent = uncertainFulfilment ? 'Check saved completion ↻' : 'Review saved order ↻'; feedback.after(reload); } } }
        if (kind === 'booking' || kind === 'booking-schedule' || kind === 'change-password') {
          const feedback = form.querySelector('.admin-schedule-feedback');
          if (feedback) {
            feedback.textContent = error.message;
            if (error.code === 'TREATMENT_OFFER_UNAVAILABLE') {
              const review = document.createElement('button');
              review.type = 'button';
              review.className = 'admin-soft-link';
              review.dataset.adminView = 'service-facts';
              review.textContent = 'Open Treatment details ↗';
              feedback.append(document.createTextNode(' '), review);
            }
            feedback.hidden = false;
          }
          if (kind === 'booking-schedule' && error.status === 409) await refreshSchedulePreview(form, true);
        }
      }
    } finally {
      if (button?.isConnected) button.disabled = kind === 'booking-schedule' ? !form.elements.time.value : kind === 'product' && Boolean(state.productRecovery) && form.dataset.productRecoveryDraft === 'true' && !state.productRecovery.checked;
    }
  });

  (async () => {
    try {
      const data = await api('/api/admin/me');
      if (data.admin?.role !== portalRole) { await showLogin(`This account uses the ${superPortal ? 'staff' : 'Super Admin'} portal. Sign in with a ${superPortal ? 'Super Admin' : 'staff'} account here.`); return; }
      state.admin = data.admin; state.csrfToken = data.csrfToken;
      if (data.admin.mustChangePassword) renderRequiredPasswordChange(); else await load(initialView);
    } catch (error) {
      await showLogin(error.status === 401 ? '' : 'The staff workspace is temporarily unavailable. Public booking and WhatsApp remain open.');
    }
  })();
}
