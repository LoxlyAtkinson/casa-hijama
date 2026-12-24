const fallback = { street: '77 Belgravia Road', suburb: 'Athlone', city: 'Cape Town', postalCode: '7764', callPhone: '27838738292' };

const plain = value => typeof value === 'string' && value.trim() && !/[<>]/.test(value) ? value.trim() : '';
const validProfile = value => value && typeof value === 'object'
  && Object.keys(fallback).every(key => plain(value[key]))
  && /^27\d{9}$/.test(String(value.callPhone));

export function safeBusinessProfile(value) {
  const candidate = value && typeof value === 'object' ? value : fallback;
  const profile = Object.fromEntries(Object.keys(fallback).map(key => [key, plain(candidate[key])]));
  return Object.values(profile).every(Boolean) && /^27\d{9}$/.test(profile.callPhone) ? profile : fallback;
}

export function businessDetails(value) {
  const profile = safeBusinessProfile(value);
  const local = `0${profile.callPhone.slice(2)}`;
  const phoneDisplay = `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  const address = `${profile.street}, ${profile.suburb}, ${profile.city} ${profile.postalCode}`;
  return { ...profile, phoneDisplay, address, tel: `tel:+${profile.callPhone}`,
    mapUrl: `https://maps.google.com/?q=${encodeURIComponent(address)}`,
    mapEmbed: `https://maps.google.com/maps?q=${encodeURIComponent(address)}&output=embed` };
}

function setText(selector, text, root = document) { root.querySelectorAll(selector).forEach(node => { node.textContent = text; }); }
function setLink(selector, url, root = document) { root.querySelectorAll(selector).forEach(node => { node.href = url; }); }

export function setBusinessProfilePending(root = document, unavailable = false) {
  const pending = unavailable ? 'Contact details are temporarily unavailable.' : 'Contact details are loading.';
  const disable = (selector, label) => root.querySelectorAll(selector).forEach(node => {
    node.removeAttribute('href');
    node.setAttribute('aria-disabled', 'true');
    node.textContent = label;
  });
  setText('.footer-contact > p', unavailable ? 'Studio contact details are temporarily unavailable.' : 'Studio contact details are loading.', root);
  disable('.footer-contact > a:first-of-type', pending);
  disable('.footer-contact > a:nth-of-type(2)', pending);
  setText('.visit-grid > div:first-child > p', pending, root);
  disable('.visit-grid > div:first-child > a,.map-fallback a', unavailable ? 'Directions temporarily unavailable' : 'Directions available when the address loads');
  setText('.map-fallback > span', 'CASA HIJAMA', root);
  setText('.map-fallback > strong', pending, root);
  const frame = root.querySelector('.map-frame iframe');
  if (frame) { frame.removeAttribute('src'); frame.title = 'Map available when the address loads'; }
  disable('.booking-contact a:first-of-type,.booking-dialog-contact a', pending);
  setText('.booking-dialog-intro > .eyebrow', 'CASA HIJAMA', root);
  setText('#questions details:nth-of-type(2) p', unavailable ? 'Studio address is temporarily unavailable. Please try again shortly.' : 'Studio address is loading. Please try again shortly.', root);
  setText('#questions details:nth-of-type(3) p', 'Use the appointment request form. Casa Hijama confirms each request before it becomes an appointment.', root);
}

export function applyBusinessProfile(value, root = document) {
  if (!validProfile(value)) {
    setBusinessProfilePending(root);
    return null;
  }
  const details = businessDetails(value);
  const navActions = root.querySelector('.site-header .nav-actions');
  if (navActions && !navActions.querySelector('.nav-contact')) {
    const link = root.createElement('a'); link.className = 'nav-contact'; link.textContent = 'Call Casa ↗';
    navActions.insertBefore(link, navActions.querySelector('.theme-toggle'));
  }
  const mobileNav = root.querySelector('.mobile-nav');
  if (mobileNav && !mobileNav.querySelector('.mobile-contact')) {
    const link = root.createElement('a'); link.className = 'mobile-contact'; link.textContent = 'Call Casa Hijama ↗'; mobileNav.append(link);
    link.addEventListener('click', () => { mobileNav.hidden = true; const toggle = root.querySelector('.menu-toggle'); if (toggle) { toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Open menu'); toggle.textContent = '☰'; } });
  }
  setLink('.nav-contact,.mobile-contact', details.tel, root);
  setText('.footer-contact > p', `Visit us in ${details.suburb}, ${details.city}`, root);
  const footerMap = root.querySelector('.footer-contact > a:first-of-type');
  if (footerMap) { footerMap.href = details.mapUrl; footerMap.removeAttribute('aria-disabled'); footerMap.textContent = `${details.street} · ${details.suburb}, ${details.city} ${details.postalCode} ↗`; }
  const footerPhone = root.querySelector('.footer-contact > a:nth-of-type(2)');
  if (footerPhone) { footerPhone.href = details.tel; footerPhone.removeAttribute('aria-disabled'); footerPhone.textContent = details.phoneDisplay; }
  const visit = root.querySelector('.visit');
  if (visit) {
    setText('.visit-grid > div:first-child > p', details.address, visit);
    visit.querySelectorAll('.visit-grid > div:first-child > a,.map-fallback a').forEach(link => { link.href = details.mapUrl; link.removeAttribute('aria-disabled'); });
    setText('.map-fallback a', 'Open directions ↗', visit);
    setText('.map-fallback > span', `CASA HIJAMA · ${details.suburb.toUpperCase()}`, visit);
    setText('.map-fallback > strong', `Find us in ${details.suburb}.`, visit);
    const frame = visit.querySelector('.map-frame iframe');
    if (frame) { frame.src = details.mapEmbed; frame.title = `Map showing Casa Hijama at ${details.address}`; }
  }
  root.querySelectorAll('.booking-contact a:first-of-type,.booking-dialog-contact a').forEach(link => {
    link.href = details.tel; link.removeAttribute('aria-disabled'); link.textContent = link.closest('.booking-contact') ? `${details.phoneDisplay} ↗` : details.phoneDisplay;
  });
  setText('.booking-dialog-intro > .eyebrow', `CASA HIJAMA · ${details.suburb.toUpperCase()}`, root);
  setText('#questions details:nth-of-type(2) p', `Our studio is at ${details.address}.`, root);
  setText('#questions details:nth-of-type(3) p', `Use the appointment request form or call ${details.phoneDisplay}. A request is confirmed by the team before it becomes an appointment.`, root);
  return details;
}
