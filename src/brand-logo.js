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

/** The first scene of a page is written once, in index.html, so it can be on screen before the scripts arrive.
 *  When it already is, this only keeps its place: main.js moves the scene on screen into it. */
export const firstScene = name => document.querySelector('#app main') ? '<section></section>'
  : document.querySelector(`#${name}-first-scene`).content.querySelector('section').outerHTML;

export function brandLogoMarkup(kind = 'header') {
  const imageClass = kind === 'footer' ? 'footer-logo' : kind === 'admin' ? 'admin-brand-logo' : 'brand-logo';
  const slot = theme => `<span class="brand-slot brand-slot--${theme}" data-logo-theme="${theme}"><img class="${imageClass}" src="${FALLBACK}" alt="" width="271" height="61" decoding="sync" data-brand-fallback="1"><span class="brand-text-fallback" hidden>Casa Hijama</span></span>`;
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
    image.dataset.logoWanted = selected;
    if (image.getAttribute('src') === selected) {
      if (image.complete && !image.naturalWidth) image.onerror();
      continue;
    }
    // Keep the mark that is on screen until the new one is ready to paint.
    const next = new Image();
    next.src = selected;
    next.decode().then(() => {
      if (image.dataset.logoWanted !== selected) return;
      image.dataset.brandFallback = selected === FALLBACK ? '1' : '0';
      image.src = selected;
    }, () => { if (image.dataset.logoWanted === selected) image.onerror(); });
  }
}
