import './fonts.css';
import './styles.css';
import './scroll-motion.css';
import { applyBusinessProfile, setBusinessProfilePending } from './business-profile.js';
import { initBooking, mountBookingDialog } from './booking.js';
import { initWhatsappEnquiry } from './whatsapp-enquiry.js';
import { loadSiteContent, showContentPreviewStatus } from './content-preview.js';
import { applyExtendedContent } from './expanded-content.js';
import { extendedContentDefaults, extendedContentFields, filmChoices, seoKeys } from '../shared/content-fields.mjs';
import { hydrateServiceFacts, serviceFactsPreviewId } from './service-facts.js';
import { brandLogoMarkup } from './brand-logo.js';

let bodyJourney, initBodyJourney, initScrollMotion, initHomeProducts, teamSection, initTeamSection, initHomeMediaFallback;

const app = document.querySelector('#app');
const privateOrderFragment = location.pathname.replace(/\/$/, '') === '/order-status' ? location.hash : '';
if (privateOrderFragment) history.replaceState(null, '', location.pathname + location.search);
const BASE = import.meta.env.BASE_URL;
const A = `${BASE}assets/`;
let phone = '27838738292';
const whatsapp = (message) => `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
const safe = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// The server writes the published menu labels and film here. A static preview has none and uses the built-in words.
let served = {};
try { served = JSON.parse(document.querySelector('#home-media-config').textContent); } catch { /* Built-in words are used. */ }
const label = (key) => safe(served[key] || extendedContentDefaults[key]);
const filmPosterField = extendedContentFields.find(field => field.key === 'home_film_poster_image');
const filmPoster = filmPosterField?.options.some(([path]) => path === served.home_film_poster_image)
  || /^\/api\/media\/[1-9]\d{0,14}\/[a-f0-9]{64}\.webp$/.test(served.home_film_poster_image)
  ? served.home_film_poster_image : `${A}private-room.webp`;
const icon = (name) => ({arrow:'↗',down:'↓',moon:'◐',menu:'☰',close:'×',left:'←',right:'→'}[name] || name);
function showFaqRetry() {
  const questions = document.querySelector('#questions');
  if (!questions || questions.querySelector('.faq-retry')) return;
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'button faq-retry';
  button.textContent = 'Retry current information ↻';
  button.addEventListener('click', () => location.reload());
  questions.append(button);
}

const savedTheme = localStorage.getItem('casa-theme');
document.documentElement.dataset.theme = savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

function header(active) {
  return `<header class="site-header"><div class="nav-shell">
    <a class="brand" href="/" aria-label="Casa Hijama home">${brandLogoMarkup()}</a>
    <nav class="desktop-nav" aria-label="Primary navigation">
      <a class="${active==='home'?'active':''}" href="/">${label('nav_home_label')}</a><a class="${active==='treatments'?'active':''}" href="/cupping-therapy">${label('nav_treatments_label')}</a><a class="${active==='products'?'active':''}" href="/products">${label('nav_products_label')}</a><a class="${active==='information'?'active':''}" href="/more-information">${label('nav_information_label')}</a>
    </nav><div class="nav-actions"><a class="nav-book" href="/#book" aria-label="Book a session"><span class="nav-book-full">Book a session</span><span class="nav-book-short">Book</span><span aria-hidden="true">↗</span></a><button class="theme-toggle" type="button" aria-label="Toggle dark mode" title="Toggle dark mode"><span aria-hidden="true">◐</span></button><button class="menu-toggle" type="button" aria-label="Open menu" aria-expanded="false">☰</button></div>
  </div><nav class="mobile-nav" aria-label="Mobile navigation" hidden><a href="/">${label('nav_home_label')}</a><a href="/cupping-therapy">${label('nav_treatments_label')}</a><a href="/products">${label('nav_products_label')}</a><a href="/more-information">${label('nav_information_label')}</a><a href="/#book">Book a session</a></nav></header>`;
}

function footer() {
  return `<footer class="footer"><div class="footer-top wrap"><div><div class="eyebrow">YOUR SPACE TO RESET</div><h2>Ready to feel<br><em>restored?</em></h2><a class="button button-light" href="/#book">Request an appointment <span>↗</span></a></div><div class="footer-contact"><p>Visit us in Athlone, Cape Town</p><a href="https://maps.google.com/?q=77+Belgravia+Road+Athlone+Cape+Town+7764" target="_blank" rel="noopener">77 Belgravia Road<br>Athlone, Cape Town 7764 <span>↗</span></a><a href="tel:0838738292">083 873 8292</a><a href="mailto:casahijama.cpt@gmail.com" data-site-content="contact_email">casahijama.cpt@gmail.com</a></div></div><div class="footer-bottom wrap"><span class="footer-brand">${brandLogoMarkup('footer')}© ${new Date().getFullYear()} Casa Hijama</span><div><a href="/cupping-therapy">${label('nav_treatments_label')}</a><a href="/products">${label('nav_products_label')}</a><a href="/more-information">${label('nav_information_label')}</a><a href="https://instagram.com/casahijema/" target="_blank" rel="noopener">Instagram ↗</a><a href="https://facebook.com/share/18sTRGJrso" target="_blank" rel="noopener">Facebook ↗</a></div></div></footer>`;
}

function sectionTitle(kicker,title,body='') { return `<div class="section-heading">${kicker ? `<span class="eyebrow">${kicker}</span>` : ''}<h2>${title}</h2>${body?`<p>${body}</p>`:''}</div>`; }

function home(film) {
 return `${header('home')}<main>
 <section class="hero home-motion-hero" id="top" data-sc-act="pin" data-sc-span="2.15"><div class="home-hero-stage" data-sc-stage><div class="hero-media" aria-hidden="true"><picture><source media="(max-width: 560px)" srcset="${A}hero-cup-macro-mobile.webp"><img src="${A}hero-cup-macro-desktop.webp" alt="" fetchpriority="high" decoding="async"></picture></div><div class="hero-detail-media" aria-hidden="true"><img src="${A}private-room.webp" alt="" loading="lazy" decoding="async"></div><div class="hero-shade"></div><div class="hero-inner wrap"><div class="hero-copy" data-sc-cue="0 0.62 0 0"><span class="eyebrow"><span class="eyebrow-line"></span> CASA HIJAMA · CAPE TOWN</span><h1>Feel at home.</h1><p>Thoughtful cupping and massage therapy. A space to pause, reconnect, and begin again.</p><div class="hero-actions"><a class="button button-primary" href="/?booking=open">Book a session <span>↗</span></a><a class="text-link" href="#about">Explore Casa Hijama <span>↓</span></a></div></div><div class="hero-second" data-sc-cue="0.62 1 0 0"><h2>Private rooms.<br><em>Personal<br>attention.</em></h2><p><span class="hero-second-context">Care, in your own space.</span> <span class="hero-second-body">Ask our team about your visit and current treatment choices.</span></p><a class="underline-link" href="#treatments">Explore treatments <span>↗</span></a></div></div><div class="hero-caption wrap"><span>CUPPING · MASSAGE · THERAPY</span><span>ATHLONE · CAPE TOWN</span></div><div class="hero-progress" aria-hidden="true"></div></div></section>
 <section class="intro section-pad" id="about" data-sc-act="flow"><div class="wrap intro-grid"><div class="intro-visual" data-sc-in><img data-src="${A}treatment-wet.webp" alt="Therapist preparing cupping vessels for a session" loading="lazy" fetchpriority="low" decoding="async" data-sc-parallax="-0.06"><span class="visual-label">A place to find your balance.</span></div><div class="intro-copy" data-sc-in><h2>Thoughtful care.<br><em>A fresh beginning.</em></h2><p class="lead">Mi Casa es Su Casa. Marhaban Ahlan Wa Sahlan.</p><p>Casa Hijama is a Cape Town studio where you can ask about cupping, massage and a visit that suits you.</p><p>We will talk you through the current treatments before you choose a session.</p><a class="underline-link" href="/cupping-therapy">Discover our approach <span>↗</span></a></div></div></section>
 <section class="treatments section-pad" id="treatments"><div class="wrap">${sectionTitle('','Care that meets you<br><em>where you are.</em>','A considered mix of traditional therapy and restorative touch.')}
 <div class="treatment-grid" data-sc-in data-sc-stagger="140"><a href="/cupping-therapy#wet" class="treatment-card" data-service-key="wet"><div class="treatment-number">01 / WET CUPPING</div><div class="treatment-art art-wet"><div class="cup-illustration"><i></i><i></i><i></i></div></div><div class="treatment-bottom"><h3 data-service-name>Checking treatments…</h3><span class="round-arrow">↗</span></div></a><a href="/cupping-therapy#dry" class="treatment-card" data-service-key="dry"><div class="treatment-number">02 / DRY CUPPING</div><div class="treatment-art art-dry"><div class="cup-illustration"><i></i><i></i></div></div><div class="treatment-bottom"><h3 data-service-name>Checking treatments…</h3><span class="round-arrow">↗</span></div></a><a href="/cupping-therapy#massage" class="treatment-card" data-service-key="massage"><div class="treatment-number">03 / MASSAGE</div><div class="treatment-art art-massage"><div class="massage-orb"></div></div><div class="treatment-bottom"><h3 data-service-name>Checking treatments…</h3><span class="round-arrow">↗</span></div></a></div></div></section>
 ${bodyJourney()}
 <section class="film-section home-film-act" data-sc-act="scrub" data-sc-span="2.35" data-sc-dwell="0.35"><div class="home-film-stage" data-sc-stage><div class="film-bg"><img class="film-fallback sc-stage__poster" src="${safe(filmPoster)}" alt="" loading="lazy"><video id="studio-film" data-sc-scrub data-sc-src="${A}${Object.hasOwn(filmChoices, film) ? film : extendedContentDefaults.film_choice}.mp4" muted playsinline preload="none" aria-hidden="true"></video><canvas class="film-freeze" hidden aria-hidden="true"></canvas></div><div class="film-overlay"></div><div class="wrap film-content" data-sc-cue="0 0.92 0"><h2>Make space for<br><em>yourself.</em></h2><p>Private studios. Attentive care. A moment that belongs entirely to you.</p><a class="button button-light" href="#book">Plan your visit <span>↗</span></a></div><span class="film-disclosure">Illustrative treatment-room atmosphere · Scroll to explore</span><button class="film-control" type="button" aria-label="Pause film motion" aria-pressed="false" hidden>Pause motion</button><div class="film-progress" aria-hidden="true"></div></div></section>
 <section class="quote-section section-pad"><div class="wrap quote-wrap"><p class="quote-copy" data-claim-slot="home_tradition_quote">Ask our team about the approach and what to expect at your visit.</p></div></section>
 <section class="testimonials section-pad"><div class="wrap">${sectionTitle('','The feeling is<br><em>mutual.</em>')}<div class="testimonial-grid"><article class="testimonial reveal"><span class="eyebrow">PUBLIC REVIEWS</span><h3>Hear from visitors.</h3><p>Read current independent reviews on Google.</p><a class="underline-link" href="https://g.page/r/CYU2OlrJH0wrEAI/" target="_blank" rel="noopener">Read reviews <span>↗</span></a></article><article class="testimonial reveal"><span class="eyebrow">YOUR EXPERIENCE</span><h3>Tell us how it went.</h3><p>Your feedback helps Casa Hijama care for every visitor.</p><a class="underline-link" href="https://g.page/r/CYU2OlrJH0wrEAI/review" target="_blank" rel="noopener">Review us on Google <span>↗</span></a></article></div></div></section>
 <section class="pricing section-pad" id="prices"><div class="wrap">${sectionTitle('','Your care, clearly<br><em>considered.</em>','Ask us for current prices, inclusions and availability.')}
 <div class="price-grid" data-service-facts-status><p>Checking current treatment details…</p></div><div class="price-notes"><p>Casa Hijama confirms all appointment requests. Ask the team about current terms before booking.</p></div></div></section>
 <section class="product-teaser section-pad"><div class="wrap product-teaser-grid"><div>${sectionTitle('','Support the ritual<br><em>at home.</em>','Sunnah-inspired oils, herbs, soaps, ZamZam water and holistic essentials.') }<a class="button button-primary" href="/products">Explore all products <span>↗</span></a></div><div class="teaser-products"><p class="teaser-status" role="status">Finding the current collection…</p></div></div></section>
 ${teamSection()}
 ${booking()}
 <section class="visit section-pad"><div class="wrap visit-grid"><div><span class="eyebrow">FIND CASA HIJAMA</span><h2>Right here<br><em>when you need us.</em></h2><p>77 Belgravia Road<br>Athlone, Cape Town 7764</p><a class="underline-link" href="https://maps.google.com/?q=77+Belgravia+Road+Athlone+Cape+Town+7764" target="_blank" rel="noopener">Get directions <span>↗</span></a></div><div class="map-frame"><iframe title="Map showing Casa Hijama in Athlone, Cape Town" src="https://maps.google.com/maps?q=77%20Belgravia%20Road%2C%20Athlone%2C%20Cape%20Town%207764&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe><div class="map-fallback"><span>CASA HIJAMA · ATHLONE</span><strong>Find us on Belgravia Road.</strong><a href="https://maps.google.com/?q=77+Belgravia+Road+Athlone+Cape+Town+7764" target="_blank" rel="noopener">Open directions ↗</a></div></div></div></section>
 </main>${footer()}`;
}

const bookingHeading = (text) => text.split('\n').map((line, index) => index ? `<br><em>${safe(line)}</em>` : safe(line)).join('');
function booking(){return `<section class="booking section-pad" id="book"><div class="wrap booking-grid"><div class="booking-intro"><span class="eyebrow">COME AS YOU ARE</span><h2 data-booking-heading>${bookingHeading(extendedContentDefaults.booking_heading)}</h2><p><span data-booking-intro>${safe(extendedContentDefaults.booking_intro)}</span> Only an available exact session time holds a slot for review. The team confirms every appointment.</p><div class="booking-contact"><span>Prefer to talk?</span><a href="tel:0838738292">083 873 8292 ↗</a><a href="mailto:casahijama.cpt@gmail.com" data-site-content="contact_email">casahijama.cpt@gmail.com ↗</a></div></div><form id="booking-form" class="booking-form"><div class="form-heading"><span>REQUEST AN APPOINTMENT</span><span>REQUEST + WHATSAPP</span></div><div class="field-row"><label>Full name *<input name="name" autocomplete="name" required placeholder="Your name"></label><label>Phone / WhatsApp *<input name="phone" type="tel" autocomplete="tel" required placeholder="Your number"></label></div><label>Email<input name="email" type="email" autocomplete="email" placeholder="you@example.com"></label><div class="field-row"><label>Treatment *<select name="treatment" required><option value="">Select a treatment</option></select></label><label>Preferred date *<input name="date" type="date" required></label></div><div class="field-row"><label>Preferred time *<select name="time" required><option value="">Select a time</option></select></label><label>Preferred therapist<select name="therapist"><option value="any">No preference</option></select></label></div><label>Number of people<select name="people"><option>1</option><option>2</option><option>3</option><option>4+</option></select></label><label>Additional information<textarea name="notes" rows="3" placeholder="Scheduling or accessibility details (optional). Please avoid medical details here."></textarea></label><label class="check"><input type="checkbox" name="confirm" required><span>I agree to share these details with Casa Hijama so the team can respond. I understand this is a request, not a confirmed booking.</span></label><button class="button button-primary form-submit" type="submit">Continue to WhatsApp <span>↗</span></button><p class="form-help">Your details are saved before you choose whether to continue on WhatsApp. Casa Hijama will confirm the appointment or help arrange a preferred time.</p><p class="form-status" role="status" aria-live="polite"></p></form></div></section>`;}

function treatments(){return `${header('treatments')}<main><section class="page-hero treatment-page-hero"><div class="wrap"><span class="eyebrow">TREATMENTS / CAPE TOWN</span><h1>Care with<br><em>deep roots.</em></h1><p>Ask Casa Hijama about the currently offered treatments and what a visit involves.</p><a class="button button-primary" href="/#book">Book a session <span>↗</span></a></div><img src="${A}private-room.webp" alt="A private treatment room with a prepared bed"></section><section class="treatment-detail section-pad" id="wet" data-service-key="wet"><div class="wrap detail-grid"><div><span class="eyebrow">01 / HIJAMA</span><h2 data-service-name>Checking treatment…</h2></div><div><p class="lead" data-claim-slot="treatment_wet_lead">Ask our team what a wet cupping session involves.</p><p data-service-details>Current session details and prices are being confirmed.</p><a class="underline-link" href="/#prices">View wet cupping prices <span>↗</span></a></div></div></section><section class="treatment-detail alt section-pad" id="dry" data-service-key="dry"><div class="wrap detail-grid"><div><span class="eyebrow">02 / CUPPING</span><h2 data-service-name>Checking treatment…</h2></div><div><p class="lead">A non-incision cupping treatment for a considered pause in your wellness routine.</p><p data-service-details>Current session details and prices are being confirmed.</p><a class="underline-link" href="/#book">Ask about dry cupping <span>↗</span></a></div></div></section><section class="treatment-detail section-pad" id="massage" data-service-key="massage"><div class="wrap detail-grid"><div><span class="eyebrow">03 / RESTORE</span><h2 data-service-name>Checking treatment…</h2></div><div><p class="lead">Restorative touch, thoughtful attention and room to unwind.</p><p data-service-details>Current session details and prices are being confirmed.</p><a class="underline-link" href="/#book">Request a massage <span>↗</span></a></div></div></section><section class="treatment-detail alt section-pad" id="hijama" data-service-key="combined" hidden><div class="wrap detail-grid"><div><span class="eyebrow">04 / COMBINED CARE</span><h2 data-service-name>Treatment details to confirm</h2></div><div><p class="lead">Ask Casa Hijama about this treatment.</p><p data-service-details>Current session details and prices are being confirmed.</p><a class="underline-link" href="/?booking=open">Ask about this session <span>↗</span></a></div></div></section><section class="treatment-cta section-pad"><div class="wrap"><span class="eyebrow">PRIVATE SPACES. PERSONAL CARE.</span><h2>A moment for<br><em>yourself.</em></h2><a class="button button-light" href="/#book">Request an appointment <span>↗</span></a></div></section></main>${footer()}`;}

let category='all', sort='default';
function initDeferredIntroImage(bookingEntry = false) {
 const image=document.querySelector('.intro-visual img[data-src]');
 if(!image)return;
 const load=()=>{if(image.dataset.src){image.src=image.dataset.src;delete image.dataset.src;}};
 if(!('IntersectionObserver'in window)){load();return;}
 const compactEntry=bookingEntry||matchMedia('(prefers-reduced-motion: reduce)').matches;
 const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();load();}},{rootMargin:compactEntry?'300px 0px':'800px 0px'});
 if(compactEntry&&window.scrollY<1){
  const arm=()=>{if(window.scrollY>0){window.removeEventListener('scroll',arm);observer.observe(image);}};
  window.addEventListener('scroll',arm,{passive:true});
  return;
 }
 observer.observe(image);
}

const categories=['all','supplements','oils','skincare','tablets','soaps','zamzam','equipment'];
const catLabel={all:'All',supplements:'Supplements',oils:'Oils',skincare:'Skincare',tablets:'Tablets',soaps:'Soaps',zamzam:'ZamZam',equipment:'Equipment'};

function information(){return `${header('information')}<main><section class="info-hero"><div class="wrap"><span class="eyebrow">MORE INFORMATION</span><h1>Curiosity is<br><em>part of care.</em></h1><p>Get to know the current treatments and what a visit to Casa Hijama can look like.</p></div></section><section class="info-content section-pad"><div class="wrap info-grid"><div class="info-index"><span class="eyebrow">EXPLORE</span><a href="#hijama">01 &nbsp; Hijama & cupping</a><a href="#your-visit">02 &nbsp; Your visit</a><a href="#questions">03 &nbsp; Common questions</a></div><div class="info-stories"><article id="hijama"><span class="eyebrow">01 / THE TRADITION</span><h2>What is Hijama?</h2><p data-claim-slot="information_hijama_body">Hijama is also known as cupping therapy. Ask Casa Hijama which cupping sessions are currently offered.</p><p>We can talk you through the difference between treatments and help you choose a session that suits you.</p><a class="underline-link" href="/cupping-therapy">Explore the treatments <span>↗</span></a></article><article id="your-visit"><span class="eyebrow">02 / THE EXPERIENCE</span><h2>A visit that feels personal.</h2><p>Appointments are requested online. Casa Hijama confirms each request with you before it becomes an appointment.</p><a class="underline-link" href="/#book">Request an appointment <span>↗</span></a></article><article id="questions"><span class="eyebrow">03 / GOOD TO KNOW</span><h2>Common questions.</h2><details><summary>What treatments do you offer?</summary><p>Current treatment details are being confirmed. Please contact Casa Hijama for available sessions.</p></details><details><summary>Where is the studio?</summary><p>77 Belgravia Road, Athlone, Cape Town, 7764.</p></details><details><summary>How do I book?</summary><p>Use the appointment request form or call 083 873 8292. A request is confirmed by the team before it becomes an appointment.</p></details><details><summary>Can I choose a therapist?</summary><p>Ask Casa Hijama about therapist availability for your chosen treatment.</p></details><details><summary>Where can I see prices?</summary><p>Please contact Casa Hijama for current prices and appointment details.</p></details></article></div></div></section></main>${footer()}`;}

async function init(){const route=(location.pathname.startsWith(BASE)?location.pathname.slice(BASE.length-1):location.pathname).replace(/\/$/,'')||'/';const bookingEntry=route==='/'&&(new URLSearchParams(location.search).get('booking')==='open'||location.hash==='#book');const contentLoaded=loadSiteContent();const film=route==='/'&&new URLSearchParams(location.search).get('cms-preview')==='1'?(await contentLoaded).film_choice:served.film_choice;const routeModule=route==='/products'?await import('./shop.js'):route==='/admin'||route==='/super-admin'?await import('./admin.js'):route==='/order-payment'?await import('./order-payment.js'):route==='/order-status'?await import('./order-status.js'):null;const markup=route==='/products'?routeModule.shopPage(header,footer):route==='/cupping-therapy'?treatments():route==='/more-information'?information():route==='/order-status'?routeModule.orderStatusPage(header,footer):route==='/order-payment'?routeModule.orderPaymentPage(header,footer):route==='/admin'||route==='/super-admin'?routeModule.adminPage(header,footer):home(film);const renderedMarkup=BASE==='/'?markup:markup.replace(/(href|src)="\/(?!\/)([^"]*)"/g,(match,attribute,path)=>path.startsWith(BASE.slice(1))?match:`${attribute}="${BASE}${path}"`);const firstHeader=route==='/'?app.querySelector('.site-header'):null;const firstHero=route==='/'?app.querySelector('.home-motion-hero'):null;if(firstHeader&&firstHero){const rendered=document.createElement('template');rendered.innerHTML=renderedMarkup.replace(/^<header[\s\S]*?<\/header>/,'').replace(/<section class=\"hero home-motion-hero\"[\s\S]*?<\/section>/,'');const renderedMain=rendered.content.querySelector('main');app.querySelector('main').append(...renderedMain.childNodes);renderedMain.remove();app.append(...rendered.content.childNodes);const detail=firstHero.querySelector('.hero-detail-media img[data-src]');if(detail){const loadDetail=()=>{if(window.scrollY<Math.max(150,window.innerHeight*.28))return;detail.src=detail.dataset.src;window.removeEventListener('scroll',loadDetail);};window.addEventListener('scroll',loadDetail,{passive:true});loadDetail();}}else{app.innerHTML=renderedMarkup};if(!seoKeys[route]||!served.film_choice)document.title=seoKeys[route]?extendedContentDefaults[seoKeys[route].title]:route==='/order-status'?'Private order status — Casa Hijama':route==='/order-payment'?'Order status — Casa Hijama':route==='/admin'?'Casa Hijama — Staff CMS':route==='/super-admin'?'Casa Hijama — Super Admin CMS':extendedContentDefaults.seo_home_title;if(serviceFactsPreviewId && ['/', '/cupping-therapy', '/more-information'].includes(route)){let robots=document.querySelector('meta[name="robots"]');if(!robots){robots=document.createElement('meta');robots.name='robots';document.head.append(robots);}robots.content='noindex, nofollow';const previewQuery=`service-facts-preview=${serviceFactsPreviewId}`;document.querySelectorAll('a[href]').forEach(link=>{const url=new URL(link.href,location.href);if(url.origin!==location.origin||!['/','/cupping-therapy','/more-information'].includes(url.pathname))return;url.searchParams.set('service-facts-preview',serviceFactsPreviewId);link.href=url.pathname+url.search+url.hash;});document.addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();},true);}if(route==='/'){initDeferredIntroImage(bookingEntry);initHomeMediaFallback(BASE);initBodyJourney();if(!bookingEntry)initScrollMotion();initTeamSection();void initHomeProducts();}if(route==='/admin'||route==='/super-admin')routeModule.initAdmin();if(route==='/order-payment')routeModule.initOrderPayment();if(route==='/order-status')routeModule.initOrderStatus(privateOrderFragment);
 document.querySelector('.theme-toggle')?.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;localStorage.setItem('casa-theme',next);document.querySelector('.theme-toggle').setAttribute('aria-label',`Switch to ${next==='dark'?'light':'dark'} mode`)});
 const menu=document.querySelector('.mobile-nav');const menuButton=document.querySelector('.menu-toggle');menuButton?.addEventListener('click',e=>{menu.hidden=!menu.hidden;e.currentTarget.setAttribute('aria-expanded',String(!menu.hidden));e.currentTarget.setAttribute('aria-label',menu.hidden?'Open menu':'Close menu');e.currentTarget.textContent=menu.hidden?'☰':'×'});
 document.querySelectorAll('.mobile-nav a').forEach(a=>a.addEventListener('click',()=>{menu.hidden=true;menuButton.setAttribute('aria-expanded','false');menuButton.setAttribute('aria-label','Open menu');menuButton.textContent='☰'}));
 const date=document.querySelector('input[name=date]');if(date){const now=new Date();date.min=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;}
 mountBookingDialog({ bookingMarkup: booking(), route });
 if(bookingEntry){const dialog=document.querySelector('#booking-dialog');if(dialog)dialog.addEventListener('close',()=>requestAnimationFrame(initScrollMotion),{once:true});else requestAnimationFrame(initScrollMotion);}
 applyBusinessProfile();
 initBooking({ whatsapp });
 if (!serviceFactsPreviewId) initWhatsappEnquiry(route);
 if (route === '/products') routeModule.initShop();
 if (route === '/more-information') window.addEventListener('casa:service-facts-unavailable', showFaqRetry);
 if (route === '/' || route === '/cupping-therapy' || route === '/more-information') void hydrateServiceFacts();
 contentLoaded.then(content => {
  if (!content) return;
  showContentPreviewStatus(content);
  applyExtendedContent(content, route);
  if (/^\d{8,15}$/.test(String(content.whatsapp_phone || ''))) { phone = String(content.whatsapp_phone); if (route === '/products') routeModule.setShopWhatsappPhone(phone); }
  if (route === '/' && content.home_hero_title) document.querySelector('.hero-copy h1').textContent = content.home_hero_title;
  if (route === '/' && content.home_hero_body) document.querySelector('.hero-copy>p').textContent = content.home_hero_body;
  if (route === '/') {
   const teamTitle = String(content.team_title || '').trim();
   const teamHeading = document.querySelector('[data-site-content="team_title"]');
   if (teamTitle && teamHeading) {
    const parts = teamTitle.split(/\s*\|\s*/);
    teamHeading.innerHTML = parts.length === 2 ? `${safe(parts[0])}<br><em>${safe(parts[1])}</em>` : safe(teamTitle);
   }
   const teamBody = document.querySelector('[data-site-content="team_body"]');
   if (content.team_body && teamBody) teamBody.textContent = content.team_body;
   for (let index = 1; index <= 5; index += 1) {
    const caption = String(content[`team_caption_${index}`] || '').trim();
    const label = document.querySelector(`[data-site-content="team_caption_${index}"]`);
    if (caption && label) {
     label.textContent = caption;
     label.closest('.team-orbit-card')?.setAttribute('aria-label', `${caption}. Illustrative portrait, not a Casa Hijama staff photograph.`);
    }
   }
  }
  if (content.contact_email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.contact_email)) {
   document.querySelectorAll('[data-site-content="contact_email"]').forEach(contact => { contact.href = `mailto:${content.contact_email}`; contact.textContent = content.contact_email; });
  }
  if (route === '/products' && content.shop_intro) document.querySelector('.catalog-intro>p').textContent = content.shop_intro;
  if (content._contentFallback) { setBusinessProfilePending(document, true); if (route === '/more-information') showFaqRetry(); }
  else if (!applyBusinessProfile(content.business_profile) && route === '/more-information') { setBusinessProfilePending(document, true); showFaqRetry(); }
 }).catch(() => { setBusinessProfilePending(document, true); if (route === '/more-information') showFaqRetry(); });
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;if(!reduced&&'IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>entries.forEach(x=>{if(x.isIntersecting){x.target.classList.add('in-view');observer.unobserve(x.target)}}),{threshold:.1});document.querySelectorAll('.reveal').forEach(x=>observer.observe(x))}else document.querySelectorAll('.reveal').forEach(x=>x.classList.add('in-view'));
 if(location.hash && location.hash !== '#book')setTimeout(()=>document.querySelector(location.hash)?.scrollIntoView(),80);
}
async function start() {
  const route = (location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length - 1) : location.pathname).replace(/\/$/, '') || '/';
  if (route === '/' || !['/products', '/cupping-therapy', '/more-information', '/admin', '/super-admin', '/order-payment', '/order-status'].includes(route)) {
    ({ bodyJourney, initBodyJourney, initScrollMotion, initHomeProducts, teamSection, initTeamSection, initHomeMediaFallback } = await import('./home-runtime.js'));
  }
  await init();
}
void start();
