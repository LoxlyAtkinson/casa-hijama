import { extendedContentFields, navPages, protectedEditorialKeys, seoKeys, treatmentHeroAltForImage } from '../shared/content-fields.mjs';
import { applyBrandLogos } from './brand-logo.js';

const uploadedImage = value => /^\/api\/media\/[1-9]\d{0,14}\/[a-f0-9]{64}\.webp$/.test(value);
const homeMediaDefaults = Object.fromEntries(extendedContentFields.filter(field => field.key.startsWith('home_hero_image_') || ['home_hero_detail_image', 'home_film_poster_image'].includes(field.key)).map(field => [field.key, field.fallback]));
function homeMediaFallbackNotice(root) {
  if (new URLSearchParams(location.search).get('cms-preview') !== '1' || root.querySelector('.content-home-media-fallback')) return;
  const notice = document.createElement('p');
  notice.className = 'content-preview-banner content-preview-banner--error content-home-media-fallback';
  notice.setAttribute('role', 'alert');
  notice.textContent = 'A selected Home image is unavailable. Casa’s built-in image is shown. Return to Website content to choose another image.';
  root.querySelector('.site-header')?.insertAdjacentElement('afterend', notice);
}
function applyHomeMedia(key, value, root) {
  if (key === 'home_hero_image_desktop' || key === 'home_hero_image_mobile') {
    const image = root.querySelector('.hero-media picture img');
    const source = root.querySelector('.hero-media picture source');
    if (!image || !source) return;
    image.onerror = () => {
      if (image.dataset.mediaFallback === '1') { image.onerror = null; return; }
      image.dataset.mediaFallback = '1';
      source.srcset = homeMediaDefaults.home_hero_image_mobile;
      image.src = homeMediaDefaults.home_hero_image_desktop;
      homeMediaFallbackNotice(root);
    };
    if (key === 'home_hero_image_mobile' && source.getAttribute('srcset') !== value) source.srcset = value;
    if (key === 'home_hero_image_desktop' && image.getAttribute('src') !== value) image.src = value;
    return;
  }
  const image = root.querySelector(key === 'home_hero_detail_image' ? '.hero-detail-media img' : '.home-film-act .film-fallback');
  if (!image) return;
  image.onerror = () => {
    if (image.dataset.mediaFallback === '1') { image.onerror = null; return; }
    image.dataset.mediaFallback = '1';
    image.src = homeMediaDefaults[key];
    homeMediaFallbackNotice(root);
  };
  if (key === 'home_hero_detail_image') {
    image.dataset.src = value;
    if (image.hasAttribute('src') && image.getAttribute('src') !== value) image.src = value;
  } else if (image.getAttribute('src') !== value) image.src = value;
}
// These facts are owned by business settings and the live catalogue, not editorial versions.
const operationalFields = new Set([...protectedEditorialKeys, 'footer_contact_blurb', 'home_intro_image_alt']);

const selectors = {
  home_hero_caption_left: '.hero-caption span:first-child',
  home_hero_caption_right: '.hero-caption span:last-child',
  home_hero_second_eyebrow: '.hero-second-context',
  home_hero_second_body: '.hero-second-body',
  home_welcome_eyebrow: '.intro-copy > .eyebrow',
  home_welcome_caption: '.intro-visual .visual-label',
  home_treatments_eyebrow: '.treatments .section-heading > .eyebrow',
  home_film_eyebrow: '.home-film-act .film-content > .eyebrow',
  home_film_body: '.home-film-act .film-content > p',
  home_quote_eyebrow: '.quote-section .quote-wrap > .eyebrow',
  home_reviews_eyebrow: '.testimonials .section-heading > .eyebrow',
  home_reviews_read_eyebrow: '.testimonials .testimonial:first-child > .eyebrow',
  home_reviews_read_heading: '.testimonials .testimonial:first-child > h3',
  home_reviews_read_body: '.testimonials .testimonial:first-child > p',
  home_reviews_write_eyebrow: '.testimonials .testimonial:nth-child(2) > .eyebrow',
  home_reviews_write_heading: '.testimonials .testimonial:nth-child(2) > h3',
  home_reviews_write_body: '.testimonials .testimonial:nth-child(2) > p',
  home_pricing_eyebrow: '.pricing .section-heading > .eyebrow',
  home_pricing_body: '.pricing .section-heading > p',
  home_teaser_eyebrow: '.product-teaser .section-heading > .eyebrow',
  home_teaser_body: '.product-teaser .section-heading > p',
  home_team_eyebrow: '.team-copy > .eyebrow',
  home_team_center_caption: '.team-orbit-center strong',
  home_visit_eyebrow: '.visit .eyebrow',
  home_intro_lead: '.intro-copy .lead',
  home_intro_body: '.intro-copy > p:not(.lead)',
  home_intro_closing: '.intro-copy > p:not(.lead):nth-of-type(3)',
  home_treatments_intro: '.treatments .section-heading > p',
  treatment_hero_eyebrow: '.treatment-page-hero .wrap > .eyebrow',
  treatment_wet_eyebrow: '#wet .detail-grid > div:first-child > .eyebrow',
  treatment_dry_eyebrow: '#dry .detail-grid > div:first-child > .eyebrow',
  treatment_massage_eyebrow: '#massage .detail-grid > div:first-child > .eyebrow',
  treatment_closing_eyebrow: '.treatment-cta .wrap > .eyebrow',
  treatment_hero_body: '.treatment-page-hero .wrap > p',
  wet_cupping_lead: '#wet .detail-grid > div:last-child .lead',
  wet_cupping_body: '#wet .detail-grid > div:last-child p:not(.lead)',
  dry_cupping_lead: '#dry .detail-grid > div:last-child .lead',
  dry_cupping_body: '#dry .detail-grid > div:last-child p:not(.lead)',
  massage_lead: '#massage .detail-grid > div:last-child .lead',
  massage_body: '#massage .detail-grid > div:last-child p:not(.lead)',
  information_hero_eyebrow: '.info-hero .wrap > .eyebrow',
  information_index_eyebrow: '.info-index > .eyebrow',
  information_tradition_eyebrow: '#hijama > .eyebrow',
  information_visit_eyebrow: '#your-visit > .eyebrow',
  information_questions_eyebrow: '#questions > .eyebrow',
  information_questions_heading: '#questions > h2',
  information_hero_body: '.info-hero .wrap > p',
  information_hijama_body: '#hijama > p',
  information_hijama_followup: '#hijama > p:nth-of-type(2)',
  information_visit_body: '#your-visit > p',
  faq_treatments_answer: '#questions details:nth-of-type(1) p',
  faq_location_answer: '#questions details:nth-of-type(2) p',
  faq_booking_answer: '#questions details:nth-of-type(3) p',
  faq_therapist_answer: '#questions details:nth-of-type(4) p',
  faq_prices_answer: '#questions details:nth-of-type(5) p',
  faq_treatments_question: '#questions details:nth-of-type(1) summary',
  faq_location_question: '#questions details:nth-of-type(2) summary',
  faq_booking_question: '#questions details:nth-of-type(3) summary',
  faq_therapist_question: '#questions details:nth-of-type(4) summary',
  faq_prices_question: '#questions details:nth-of-type(5) summary',
  shop_hero_eyebrow: '.catalog-hero-context',
  shop_hero_body: '.catalog-hero-body',
  shop_story_step_1_title: '.shop-story ol li:nth-child(1) strong',
  shop_story_step_1_body: '.shop-story ol li:nth-child(1) p',
  shop_story_step_2_title: '.shop-story ol li:nth-child(2) strong',
  shop_story_step_2_body: '.shop-story ol li:nth-child(2) p',
  shop_story_step_3_title: '.shop-story ol li:nth-child(3) strong',
  shop_story_step_3_body: '.shop-story ol li:nth-child(3) p',
  footer_contact_blurb: '.footer-contact > p',
};

const headlineParts = {
  home_hero_second_lead: ['.hero-second h2', 'first'],
  home_hero_second_emphasis: ['.hero-second h2', 'em'],
  home_welcome_lead: ['.intro-copy h2', 'first'],
  home_welcome_emphasis: ['.intro-copy h2', 'em'],
  home_treatments_lead: ['.treatments .section-heading h2', 'first'],
  home_treatments_emphasis: ['.treatments .section-heading h2', 'em'],
  home_film_lead: ['.home-film-act .film-content h2', 'first'],
  home_film_emphasis: ['.home-film-act .film-content h2', 'em'],
  home_reviews_lead: ['.testimonials .section-heading h2', 'first'],
  home_reviews_emphasis: ['.testimonials .section-heading h2', 'em'],
  home_pricing_lead: ['.pricing .section-heading h2', 'first'],
  home_pricing_emphasis: ['.pricing .section-heading h2', 'em'],
  home_teaser_lead: ['.product-teaser .section-heading h2', 'first'],
  home_teaser_emphasis: ['.product-teaser .section-heading h2', 'em'],
  home_visit_lead: ['.visit h2', 'first'],
  home_visit_emphasis: ['.visit h2', 'em'],
  treatment_hero_lead: ['.treatment-page-hero h1', 'first'],
  treatment_hero_emphasis: ['.treatment-page-hero h1', 'em'],
  treatment_closing_lead: ['.treatment-cta h2', 'first'],
  treatment_closing_emphasis: ['.treatment-cta h2', 'em'],
  information_hero_lead: ['.info-hero h1', 'first'],
  information_hero_emphasis: ['.info-hero h1', 'em'],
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

const actionSelectors = {
  home_hero_book_label: '.hero-actions .button-primary',
  home_hero_explore_label: '.hero-actions .text-link',
  home_hero_second_link: '.hero-second .underline-link',
  home_welcome_link: '.intro-copy .underline-link',
  home_film_link: '.home-film-act .film-content .button-light',
  home_teaser_link: '.product-teaser .button-primary',
  home_reviews_read_link: '.testimonials .testimonial:first-child .underline-link',
  home_reviews_write_link: '.testimonials .testimonial:nth-child(2) .underline-link',
  home_team_link: '.team-copy .underline-link',
  home_visit_link: '.visit .underline-link',
  treatment_hero_link: '.treatment-page-hero .button-primary',
  treatment_wet_link: '#wet .underline-link',
  treatment_dry_link: '#dry .underline-link',
  treatment_massage_link: '#massage .underline-link',
  treatment_closing_link: '.treatment-cta .button-light',
  information_tradition_link: '#hijama .underline-link',
  information_visit_link: '#your-visit .underline-link',
};

function applyPageFields(content, route, root) {
  const seo = seoKeys[route];
  if (seo && content?.[seo.title]) root.title = content[seo.title];
  if (seo && content?.[seo.description]) root.querySelector('meta[name="description"]')?.setAttribute('content', content[seo.description]);
  for (const [key, path] of Object.entries(navPages)) {
    if (content?.[key]) root.querySelectorAll(`:is(.desktop-nav, .mobile-nav, .footer-bottom) a[href="${path}"]`).forEach(link => { link.textContent = content[key]; });
  }
  const heading = root.querySelector('[data-booking-heading]');
  if (heading && content?.booking_heading) {
    const [first, second] = content.booking_heading.split('\n');
    heading.replaceChildren(first);
    if (second) { const emphasis = document.createElement('em'); emphasis.textContent = second; heading.append(document.createElement('br'), emphasis); }
  }
  const intro = root.querySelector('[data-booking-intro]');
  if (intro && content?.booking_intro) intro.textContent = content.booking_intro;
}

// This mapping is intentionally closed: the editor cannot publish arbitrary
// image URLs, scripts, or file paths. It also updates descriptive alt text.
export function applyExtendedContent(content, route, root = document) {
  applyBrandLogos(content, root);
  applyPageFields(content, route, root);
  if (route === '/more-information') {
    ['treatments', 'location', 'booking', 'therapist', 'prices'].forEach((topic, index) => {
      const detail = root.querySelector(`#questions details:nth-of-type(${index + 1})`);
      if (!detail) return;
      detail.querySelector('.faq-editorial-note')?.remove();
      const note = String(content?.[`faq_${topic}_note`] || '').trim();
      if (note) {
        const paragraph = document.createElement('div');
        paragraph.className = 'faq-editorial-note';
        paragraph.textContent = note;
        detail.append(paragraph);
      }
    });
  }
  const applicable = route === '/' ? new Set(['Home', 'Footer'])
    : route === '/cupping-therapy' ? new Set(['Treatments', 'Footer'])
    : route === '/more-information' ? new Set(['More information', 'Footer'])
    : route === '/products' ? new Set(['Shop', 'Footer'])
    : new Set(['Footer']);
  for (const field of extendedContentFields) {
    if (field.group === 'Brand') continue;
    if (!applicable.has(field.group)) continue;
    if (operationalFields.has(field.key)) continue;
    const value = content?.[field.key];
    if (typeof value !== 'string' || !value.trim()) continue;
    if (field.kind === 'choice' && !field.choices.includes(value)) continue;
    if (field.key === 'shop_story_step_1_body' && value === 'Search and explore seven collections.') continue;
    if (field.options) {
      const option = field.options.find(([path]) => path === value);
      if (field.key === 'treatment_hero_image' && !option) continue;
      if (Object.hasOwn(homeMediaDefaults, field.key)) {
        if (option || uploadedImage(value)) applyHomeMedia(field.key, value, root);
        continue;
      }
      const image = root.querySelector(mediaSelectors[field.key]);
      if ((option || uploadedImage(value)) && image) {
        image.dataset.contentFallback = '0';
        image.style.display = '';
        image.onerror = () => {
          if (image.dataset.contentFallback === '1') {
            image.onerror = null;
            image.style.display = 'none';
            return;
          }
          image.dataset.contentFallback = '1';
          image.src = field.fallback;
          image.alt = field.key === 'treatment_hero_image' ? treatmentHeroAltForImage(field.fallback)
            : extendedContentFields.find(item => item.key === `${field.key}_alt`)?.fallback || 'Casa Hijama studio';
        };
        if (field.key === 'home_intro_image' && image.hasAttribute('data-src')) image.dataset.src = value;
        else image.src = value;
        image.alt = field.key === 'treatment_hero_image' ? treatmentHeroAltForImage(value) : String(content?.[`${field.key}_alt`] || option?.[1] || '').trim();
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
    if (actionSelectors[field.key]) {
      const link = root.querySelector(actionSelectors[field.key]);
      if (link?.firstChild?.nodeType === 3) link.firstChild.textContent = `${value} `;
      continue;
    }
    if (field.key === 'shop_hero_link') {
      const link = root.querySelector('.shop-hero-link');
      if (link?.firstChild) link.firstChild.textContent = `${value} `;
      continue;
    }
    const element = root.querySelector(selectors[field.key]);
    if (element) element.textContent = field.key === 'home_hero_second_eyebrow' && value === 'CARE, IN YOUR OWN SPACE' ? 'Care, in your own space.'
      : field.key === 'shop_hero_eyebrow' && value === 'THE WELLNESS EDIT' ? 'The wellness edit.' : value;
  }
}
