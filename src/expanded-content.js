import { extendedContentFields } from '../shared/content-fields.mjs';

const uploadedImage = value => /^\/api\/media\/[1-9]\d{0,14}\/[a-f0-9]{64}\.webp$/.test(value);

const selectors = {
  home_intro_lead: '.intro-copy .lead',
  home_intro_body: '.intro-copy > p:not(.lead)',
  home_intro_closing: '.intro-copy > p:not(.lead):nth-of-type(3)',
  home_treatments_intro: '.treatments .section-heading > p',
  treatment_hero_body: '.treatment-page-hero .wrap > p',
  wet_cupping_lead: '#wet .detail-grid > div:last-child .lead',
  wet_cupping_body: '#wet .detail-grid > div:last-child p:not(.lead)',
  dry_cupping_lead: '#dry .detail-grid > div:last-child .lead',
  dry_cupping_body: '#dry .detail-grid > div:last-child p:not(.lead)',
  massage_lead: '#massage .detail-grid > div:last-child .lead',
  massage_body: '#massage .detail-grid > div:last-child p:not(.lead)',
  information_hero_body: '.info-hero .wrap > p',
  information_hijama_body: '#hijama > p',
  information_hijama_followup: '#hijama > p:nth-of-type(2)',
  information_visit_body: '#your-visit > p',
  faq_treatments_answer: '#questions details:nth-of-type(1) p',
  faq_location_answer: '#questions details:nth-of-type(2) p',
  faq_booking_answer: '#questions details:nth-of-type(3) p',
  faq_therapist_answer: '#questions details:nth-of-type(4) p',
  faq_prices_answer: '#questions details:nth-of-type(5) p',
  shop_hero_eyebrow: '.catalog-hero .wrap > .eyebrow',
  shop_hero_body: '.catalog-hero .wrap > p',
  shop_story_step_1_title: '.shop-story ol li:nth-child(1) strong',
  shop_story_step_1_body: '.shop-story ol li:nth-child(1) p',
  shop_story_step_2_title: '.shop-story ol li:nth-child(2) strong',
  shop_story_step_2_body: '.shop-story ol li:nth-child(2) p',
  shop_story_step_3_title: '.shop-story ol li:nth-child(3) strong',
  shop_story_step_3_body: '.shop-story ol li:nth-child(3) p',
  footer_contact_blurb: '.footer-contact > p',
};

const headlineParts = {
  shop_hero_lead: ['.catalog-hero h1', 'first'],
  shop_hero_emphasis: ['.catalog-hero h1', 'em'],
  shop_story_lead: ['.shop-story h2', 'first'],
  shop_story_emphasis: ['.shop-story h2', 'em'],
  shop_catalog_lead: ['.catalog-intro h2', 'first'],
  shop_catalog_emphasis: ['.catalog-intro h2', 'em'],
};

const mediaSelectors = {
  home_intro_image: '.intro-visual img',
  treatment_hero_image: '.treatment-page-hero > img',
  shop_hero_image: '.catalog-hero-art img',
};

// This mapping is intentionally closed: the editor cannot publish arbitrary
// image URLs, scripts, or file paths. It also updates descriptive alt text.
export function applyExtendedContent(content, route, root = document) {
  const applicable = route === '/' ? new Set(['Home', 'Footer'])
    : route === '/cupping-therapy' ? new Set(['Treatments', 'Footer'])
    : route === '/more-information' ? new Set(['More information', 'Footer'])
    : route === '/products' ? new Set(['Shop', 'Footer'])
    : new Set(['Footer']);
  for (const field of extendedContentFields) {
    if (!applicable.has(field.group)) continue;
    const value = content?.[field.key];
    if (typeof value !== 'string' || !value.trim()) continue;
    if (field.options) {
      const option = field.options.find(([path]) => path === value);
      const image = root.querySelector(mediaSelectors[field.key]);
      if ((option || uploadedImage(value)) && image) {
        image.onerror = uploadedImage(value) ? () => {
          image.onerror = null;
          image.src = field.fallback;
          image.alt = extendedContentFields.find(item => item.key === `${field.key}_alt`)?.fallback || 'Casa Hijama studio';
        } : null;
        image.src = value;
        image.alt = String(content?.[`${field.key}_alt`] || option?.[1] || '').trim();
      }
      continue;
    }
    if (headlineParts[field.key]) {
      const [selector, part] = headlineParts[field.key];
      const heading = root.querySelector(selector);
      const target = part === 'em' ? heading?.querySelector('em') : heading?.firstChild;
      if (target) target.textContent = value;
      continue;
    }
    if (field.key === 'shop_hero_link') {
      const link = root.querySelector('.shop-hero-link');
      if (link?.firstChild) link.firstChild.textContent = `${value} `;
      continue;
    }
    const element = root.querySelector(selectors[field.key]);
    if (element) element.textContent = value;
  }
}
