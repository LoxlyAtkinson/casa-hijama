const FALLBACK = '/assets/logo.png';
const uploaded = value => /^\/api\/media\/[1-9]\d{0,14}\/[a-f0-9]{64}\.webp$/.test(value);

function explainUnavailableLogo(slot) {
  const privatePreview = new URLSearchParams(location.search).get('cms-preview') === '1';
  const cms = ['/admin', '/super-admin'].includes(location.pathname.replace(/\/$/, ''));
  if ((!privatePreview && !cms) || document.querySelector('.content-brand-logo-fallback')) return;
  const note = document.createElement('p');
  note.className = 'content-preview-banner content-preview-banner--error content-brand-logo-fallback';
  note.setAttribute('role', 'alert');
  const message = document.createElement('span');
  message.textContent = 'A selected logo is unavailable. Casa’s built-in mark or name is shown. Return to Website content, choose another saved image, and publish a corrected version.';
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', 'Dismiss logo warning');
  dismiss.textContent = 'Dismiss';
  dismiss.addEventListener('click', () => note.remove());
  note.append(message, dismiss);
  slot.closest('.site-header, .admin-topbar')?.insertAdjacentElement('afterend', note);
}

export function brandLogoMarkup(kind = 'header') {
  const imageClass = kind === 'footer' ? 'footer-logo' : kind === 'admin' ? 'admin-brand-logo' : 'brand-logo';
  const slot = theme => `<span class="brand-slot brand-slot--${theme}" data-logo-theme="${theme}"><img class="${imageClass}" src="${FALLBACK}" alt="" width="271" height="61" data-brand-fallback="1"><span class="brand-text-fallback" hidden>Casa Hijama</span></span>`;
  return kind === 'footer' ? slot('dark') : `${slot('light')}${slot('dark')}`;
}

export function applyBrandLogos(content, root = document) {
  for (const slot of root.querySelectorAll('[data-logo-theme]')) {
    const image = slot.querySelector('img');
    const label = slot.querySelector('.brand-text-fallback');
    if (!image || !label) continue;
    const value = content?.[slot.dataset.logoTheme === 'dark' ? 'brand_logo_dark' : 'brand_logo_light'];
    const selected = value === FALLBACK || uploaded(value) ? value : FALLBACK;
    let attemptedFallback = selected === FALLBACK;
    image.onload = () => { image.hidden = false; label.hidden = true; };
    image.onerror = () => {
      explainUnavailableLogo(slot);
      if (!attemptedFallback) {
        attemptedFallback = true;
        image.dataset.brandFallback = '1';
        image.src = FALLBACK;
      } else {
        image.onerror = null;
        image.hidden = true;
        label.hidden = false;
      }
    };
    image.hidden = false;
    label.hidden = true;
    image.dataset.brandFallback = selected === FALLBACK ? '1' : '0';
    if (image.getAttribute('src') !== selected) image.src = selected;
    else if (image.complete && !image.naturalWidth) image.onerror();
  }
}
