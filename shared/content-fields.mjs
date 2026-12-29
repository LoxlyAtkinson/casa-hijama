// Public copy defaults mirror the existing HTML. Older content versions did not
// contain these keys, so a rollback must inherit these safe original values.
const approvedFraming = (key, label, group, limit, fallback, alternate) => ({
  key, label, group, limit, kind: 'choice', fallback, choices: [fallback, alternate],
});
// The eight introductions the owner opened to staff (D13). Each falls back to the words already on the page.
export const unlockedEditorialKeys = [
  'home_hero_second_body', 'home_intro_body', 'home_intro_closing', 'treatment_hero_body',
  'dry_cupping_lead', 'massage_lead', 'information_hero_body', 'information_hijama_followup',
];
// Films shipped with the site: /assets/<value>.mp4. Adding one is a developer task (D9).
export const filmChoices = { 'private-room-film': 'Treatment room with a prepared bed', 'studio-film': 'Cups and greenery' };
export const seoKeys = {
  '/': { title: 'seo_home_title', description: 'seo_home_description' },
  '/cupping-therapy': { title: 'seo_treatments_title', description: 'seo_treatments_description' },
  '/more-information': { title: 'seo_information_title', description: 'seo_information_description' },
  '/products': { title: 'seo_products_title', description: 'seo_products_description' },
};
export const navPages = { nav_home_label: '/', nav_treatments_label: '/cupping-therapy', nav_products_label: '/products', nav_information_label: '/more-information' };
const pageFields = [
  ...[
    ['home', 'Home', 'Casa Hijama — Cupping & Wellness in Cape Town', 'Explore Casa Hijama in Athlone, Cape Town. Learn about cupping and massage, browse wellness products, and request an appointment.'],
    ['treatments', 'Treatments', 'Cupping therapy in Athlone | Casa Hijama', 'Learn about Casa Hijama cupping sessions in Athlone, Cape Town, including what to expect and how to request an appointment.'],
    ['information', 'More information', 'Visit Casa Hijama in Athlone | Information', 'Find Casa Hijama contact, location and practical information for planning a visit or asking the team a question.'],
    ['products', 'Shop', 'Wellness products | Casa Hijama', 'Browse Casa Hijama wellness products and ask the team about availability, prices, collection and suitability.'],
  ].flatMap(([page, name, title, description]) => [
    { key: `seo_${page}_title`, label: `${name} page title`, group: 'SEO', limit: 70, kind: 'input', fallback: title },
    { key: `seo_${page}_description`, label: `${name} search description`, group: 'SEO', limit: 170, kind: 'textarea', fallback: description },
  ]),
  { key: 'nav_home_label', label: 'Menu label: Home', group: 'Navigation', limit: 30, kind: 'input', fallback: 'Home' },
  { key: 'nav_treatments_label', label: 'Menu label: Treatments', group: 'Navigation', limit: 30, kind: 'input', fallback: 'Treatments' },
  { key: 'nav_products_label', label: 'Menu label: Products', group: 'Navigation', limit: 30, kind: 'input', fallback: 'Products' },
  { key: 'nav_information_label', label: 'Menu label: More information', group: 'Navigation', limit: 30, kind: 'input', fallback: 'More information' },
  { key: 'booking_heading', label: 'Booking heading', group: 'Booking', limit: 90, kind: 'textarea', fallback: "Let's begin\nwith you." },
  { key: 'booking_intro', label: 'Booking introduction', group: 'Booking', limit: 300, kind: 'textarea', fallback: 'Choose a treatment and preferred time. We’ll save your appointment request or preferred-time enquiry, then let you choose whether to continue on WhatsApp.' },
  { key: 'film_choice', label: 'Room film', group: 'Film', limit: 100, kind: 'choice', fallback: 'private-room-film', choices: Object.keys(filmChoices) },
];
export const pageFieldKeys = pageFields.map(field => field.key);
/** Every key S2 opened to staff: publishing one needs a private preview, and restoring one reruns the claim check. */
export const newlyEditableKeys = new Set([...unlockedEditorialKeys, ...pageFieldKeys]);
export const extendedContentFields = [
  { key: 'brand_logo_light', label: 'Logo for light header and CMS', group: 'Brand', limit: 100, kind: 'select', fallback: '/assets/logo.png', options: [
    ['/assets/logo.png', 'Current Casa mark (fallback)'],
  ] },
  { key: 'brand_logo_dark', label: 'Logo for dark header, footer and CMS', group: 'Brand', limit: 100, kind: 'select', fallback: '/assets/logo.png', options: [
    ['/assets/logo.png', 'Current Casa mark (fallback)'],
  ] },
  { key: 'home_hero_image_desktop', label: 'First hero image · desktop (decorative)', group: 'Home', limit: 100, kind: 'select', fallback: '/assets/hero-cup-macro-desktop.webp', options: [
    ['/assets/hero-cup-macro-desktop.webp', 'Casa cup detail · desktop'],
    ['/assets/private-room.webp', 'Private treatment room'],
    ['/assets/treatment-wet.webp', 'Cupping preparation'],
  ] },
  { key: 'home_hero_image_mobile', label: 'First hero image · phone (decorative)', group: 'Home', limit: 100, kind: 'select', fallback: '/assets/hero-cup-macro-mobile.webp', options: [
    ['/assets/hero-cup-macro-mobile.webp', 'Casa cup detail · phone'],
    ['/assets/private-room.webp', 'Private treatment room'],
    ['/assets/treatment-wet.webp', 'Cupping preparation'],
  ] },
  { key: 'home_hero_detail_image', label: 'Second hero image (decorative)', group: 'Home', limit: 100, kind: 'select', fallback: '/assets/private-room.webp', options: [
    ['/assets/private-room.webp', 'Private treatment room'],
    ['/assets/treatment-wet.webp', 'Cupping preparation'],
  ] },
  { key: 'home_film_poster_image', label: 'Studio film fallback image (decorative)', group: 'Home', limit: 100, kind: 'select', fallback: '/assets/private-room.webp', options: [
    ['/assets/private-room.webp', 'Private treatment room'],
    ['/assets/treatment-wet.webp', 'Cupping preparation'],
  ] },
  { key: 'home_hero_book_label', label: 'First hero booking action', group: 'Home', limit: 55, kind: 'input', fallback: 'Book a session' },
  { key: 'home_hero_explore_label', label: 'First hero explore action', group: 'Home', limit: 55, kind: 'input', fallback: 'Explore Casa Hijama' },
  { key: 'home_hero_caption_left', label: 'First hero lower left caption', group: 'Home', limit: 70, kind: 'input', fallback: 'CUPPING · MASSAGE · THERAPY' },
  { key: 'home_hero_caption_right', label: 'First hero lower right caption', group: 'Home', limit: 70, kind: 'input', fallback: 'ATHLONE · CAPE TOWN' },
  { key: 'home_hero_second_eyebrow', label: 'Second hero supporting sentence', group: 'Home', limit: 70, kind: 'input', fallback: 'Care, in your own space.' },
  { key: 'home_hero_second_lead', label: 'Second hero first line', group: 'Home', limit: 90, kind: 'input', fallback: 'Private rooms.' },
  { key: 'home_hero_second_emphasis', label: 'Second hero emphasized line', group: 'Home', limit: 90, kind: 'input', fallback: 'Personal attention.' },
  { key: 'home_hero_second_body', label: 'Second hero introduction', group: 'Home', limit: 240, kind: 'textarea', fallback: 'Ask our team about your visit and current treatment choices.' },
  { key: 'home_hero_second_link', label: 'Second hero treatments action', group: 'Home', limit: 55, kind: 'input', fallback: 'Explore treatments' },
  { key: 'home_welcome_eyebrow', label: 'Welcome eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'WELCOME TO CASA HIJAMA' },
  { key: 'home_welcome_lead', label: 'Welcome heading first line', group: 'Home', limit: 90, kind: 'input', fallback: 'Ancient care.' },
  { key: 'home_welcome_emphasis', label: 'Welcome heading emphasized line', group: 'Home', limit: 90, kind: 'input', fallback: 'A fresh beginning.' },
  { key: 'home_welcome_caption', label: 'Welcome image caption', group: 'Home', limit: 100, kind: 'input', fallback: 'A place to find your balance.' },
  { key: 'home_welcome_link', label: 'Welcome approach action', group: 'Home', limit: 55, kind: 'input', fallback: 'Discover our approach' },
  { key: 'home_treatments_eyebrow', label: 'Treatments eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'THE TREATMENTS' },
  { key: 'home_treatments_lead', label: 'Treatments heading first line', group: 'Home', limit: 90, kind: 'input', fallback: 'Care that meets you' },
  { key: 'home_treatments_emphasis', label: 'Treatments heading emphasized line', group: 'Home', limit: 90, kind: 'input', fallback: 'where you are.' },
  { key: 'home_film_eyebrow', label: 'Film eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'THE CASA EXPERIENCE' },
  { key: 'home_film_lead', label: 'Film heading first line', group: 'Home', limit: 90, kind: 'input', fallback: 'Make space for' },
  { key: 'home_film_emphasis', label: 'Film heading emphasized line', group: 'Home', limit: 90, kind: 'input', fallback: 'yourself.' },
  { key: 'home_film_body', label: 'Film introduction', group: 'Home', limit: 240, kind: 'textarea', fallback: 'Private studios. Attentive care. A moment that belongs entirely to you.' },
  { key: 'home_film_link', label: 'Film booking action', group: 'Home', limit: 55, kind: 'input', fallback: 'Plan your visit' },
  { key: 'home_quote_eyebrow', label: 'Quote section eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'A TRADITION OF CARE' },
  { key: 'home_reviews_eyebrow', label: 'Reviews eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'KIND WORDS' },
  { key: 'home_reviews_lead', label: 'Reviews heading first line', group: 'Home', limit: 65, kind: 'input', fallback: 'The feeling is' },
  { key: 'home_reviews_emphasis', label: 'Reviews heading emphasized line', group: 'Home', limit: 65, kind: 'input', fallback: 'mutual.' },
  { key: 'home_reviews_read_eyebrow', label: 'Read reviews card eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'PUBLIC REVIEWS' },
  { key: 'home_reviews_read_heading', label: 'Read reviews card heading', group: 'Home', limit: 65, kind: 'input', fallback: 'Hear from visitors.' },
  { key: 'home_reviews_read_body', label: 'Read reviews card explanation', group: 'Home', limit: 130, kind: 'textarea', fallback: 'Read current independent reviews on Google.' },
  { key: 'home_reviews_read_link', label: 'Read reviews action label', group: 'Home', limit: 55, kind: 'input', fallback: 'Read reviews' },
  { key: 'home_reviews_write_eyebrow', label: 'Leave a review card eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'YOUR EXPERIENCE' },
  { key: 'home_reviews_write_heading', label: 'Leave a review card heading', group: 'Home', limit: 65, kind: 'input', fallback: 'Tell us how it went.' },
  { key: 'home_reviews_write_body', label: 'Leave a review card explanation', group: 'Home', limit: 130, kind: 'textarea', fallback: 'Your feedback helps Casa Hijama care for every visitor.' },
  { key: 'home_reviews_write_link', label: 'Leave a review action label', group: 'Home', limit: 55, kind: 'input', fallback: 'Review us on Google' },
  { key: 'home_pricing_eyebrow', label: 'Pricing eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'SIMPLE & TRANSPARENT' },
  { key: 'home_pricing_lead', label: 'Pricing heading first line', group: 'Home', limit: 45, kind: 'input', fallback: 'Your care, clearly' },
  { key: 'home_pricing_emphasis', label: 'Pricing heading emphasized line', group: 'Home', limit: 45, kind: 'input', fallback: 'considered.' },
  { key: 'home_pricing_body', label: 'Pricing short introduction', group: 'Home', limit: 130, kind: 'textarea', fallback: 'Ask us for current prices, inclusions and availability.' },
  { key: 'home_teaser_eyebrow', label: 'Product teaser eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'THE WELLNESS EDIT' },
  { key: 'home_teaser_lead', label: 'Product teaser heading first line', group: 'Home', limit: 90, kind: 'input', fallback: 'Support the ritual' },
  { key: 'home_teaser_emphasis', label: 'Product teaser heading emphasized line', group: 'Home', limit: 90, kind: 'input', fallback: 'at home.' },
  { key: 'home_teaser_body', label: 'Product teaser introduction', group: 'Home', limit: 240, kind: 'textarea', fallback: 'Sunnah-inspired oils, herbs, soaps, ZamZam water and holistic essentials.' },
  { key: 'home_teaser_link', label: 'Product catalogue action', group: 'Home', limit: 55, kind: 'input', fallback: 'Explore all products' },
  { key: 'home_team_eyebrow', label: 'People section eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'PERSONAL FROM THE FIRST HELLO' },
  { key: 'home_team_center_caption', label: 'People illustration center caption', group: 'Home', limit: 100, kind: 'input', fallback: 'Care begins with a conversation.' },
  { key: 'home_team_link', label: 'People booking action', group: 'Home', limit: 55, kind: 'input', fallback: 'Start a conversation' },
  { key: 'home_visit_eyebrow', label: 'Visit eyebrow', group: 'Home', limit: 70, kind: 'input', fallback: 'FIND CASA HIJAMA' },
  { key: 'home_visit_lead', label: 'Visit heading first line', group: 'Home', limit: 90, kind: 'input', fallback: 'Right here' },
  { key: 'home_visit_emphasis', label: 'Visit heading emphasized line', group: 'Home', limit: 90, kind: 'input', fallback: 'when you need us.' },
  { key: 'home_visit_link', label: 'Visit directions action', group: 'Home', limit: 55, kind: 'input', fallback: 'Get directions' },
  { key: 'home_intro_lead', label: 'Home welcome line', group: 'Home', limit: 180, kind: 'input', fallback: 'Mi Casa es Su Casa. Marhaban Ahlan Wa Sahlan.' },
  { key: 'home_intro_body', label: 'Home studio introduction', group: 'Home', limit: 600, kind: 'textarea', fallback: 'Casa Hijama is a Cape Town studio where you can ask about cupping, massage and a visit that suits you.' },
  { key: 'home_intro_closing', label: 'Home welcome closing paragraph', group: 'Home', limit: 600, kind: 'textarea', fallback: 'We will talk you through the current treatments before you choose a session.' },
  { key: 'home_treatments_intro', label: 'Home treatments introduction', group: 'Home', limit: 300, kind: 'textarea', fallback: 'A considered mix of traditional therapy and restorative touch.' },
  { key: 'home_intro_image', label: 'Home welcome image', group: 'Home', limit: 100, kind: 'select', fallback: '/assets/treatment-wet.webp', options: [
    ['/assets/treatment-wet.webp', 'Therapist preparing cupping cups in a treatment room'],
    ['/assets/private-room.webp', 'Private treatment room'],
    ['/assets/studio-film-frame.jpg', 'Casa studio film still'],
  ] },
  { key: 'home_intro_image_alt', label: 'Home image description', group: 'Home', limit: 160, kind: 'input', fallback: 'Therapist preparing cupping cups in a treatment room' },
  approvedFraming('treatment_hero_eyebrow', 'Treatments hero eyebrow', 'Treatments', 70, 'TREATMENTS / CAPE TOWN', 'CARE AT CASA HIJAMA'),
  approvedFraming('treatment_hero_lead', 'Treatments hero first line', 'Treatments', 75, 'Care with', 'A considered'),
  approvedFraming('treatment_hero_emphasis', 'Treatments hero emphasized line', 'Treatments', 75, 'deep roots.', 'moment of care.'),
  approvedFraming('treatment_hero_link', 'Treatments hero booking action', 'Treatments', 55, 'Book a session', 'Request a time'),
  { key: 'treatment_hero_body', label: 'Treatment page introduction', group: 'Treatments', limit: 350, kind: 'textarea', fallback: 'Ask Casa Hijama about the currently offered treatments and what a visit involves.' },
  { key: 'treatment_hero_image', label: 'Treatment page image', group: 'Treatments', limit: 100, kind: 'select', fallback: '/assets/private-room.png', options: [
    ['/assets/private-room.png', 'A private treatment room with a prepared bed'],
    ['/assets/treatment-wet.png', 'Therapist preparing cupping cups in a treatment room'],
    ['/assets/treatment-dry.png', 'Vacuum hand pump held above glass cupping vessels'],
    ['/assets/treatment-massage.png', 'Therapist placing hands on a seated person’s shoulders'],
  ] },
  { key: 'treatment_hero_image_alt', label: 'Approved treatment image description', group: 'Treatments', limit: 160, kind: 'input', fallback: 'A private treatment room with a prepared bed' },
  { key: 'wet_cupping_lead', label: 'Wet cupping lead', group: 'Treatments', limit: 250, kind: 'textarea', fallback: 'An established therapeutic practice with more than 1,400 years of tradition.' },
  { key: 'wet_cupping_body', label: 'Wet cupping details', group: 'Treatments', limit: 700, kind: 'textarea', fallback: 'Casa Hijama offers wet cupping with male and female therapists in private, separate studios. New patient and monthly options are available, and each listed wet cupping session includes a 15-minute massage.' },
  { key: 'dry_cupping_lead', label: 'Dry cupping lead', group: 'Treatments', limit: 250, kind: 'textarea', fallback: 'A non-incision cupping treatment for a considered pause in your wellness routine.' },
  { key: 'dry_cupping_body', label: 'Dry cupping details', group: 'Treatments', limit: 700, kind: 'textarea', fallback: 'Ask our team about a session tailored to your needs and which approach is right for you.' },
  { key: 'massage_lead', label: 'Massage lead', group: 'Treatments', limit: 250, kind: 'textarea', fallback: 'Restorative touch, thoughtful attention and room to unwind.' },
  { key: 'massage_body', label: 'Massage details', group: 'Treatments', limit: 700, kind: 'textarea', fallback: 'Massage is available as a treatment and is included for 15 minutes with the listed wet cupping sessions.' },
  approvedFraming('treatment_wet_eyebrow', 'Wet section eyebrow', 'Treatments', 60, '01 / HIJAMA', '01 / WET CUPPING'),
  approvedFraming('treatment_wet_link', 'Wet section prices action', 'Treatments', 65, 'View wet cupping prices', 'See the current prices'),
  approvedFraming('treatment_dry_eyebrow', 'Dry section eyebrow', 'Treatments', 60, '02 / CUPPING', '02 / DRY CUPPING'),
  approvedFraming('treatment_dry_link', 'Dry section booking action', 'Treatments', 65, 'Ask about dry cupping', 'Request dry cupping'),
  approvedFraming('treatment_massage_eyebrow', 'Massage section eyebrow', 'Treatments', 60, '03 / RESTORE', '03 / MASSAGE'),
  approvedFraming('treatment_massage_link', 'Massage section booking action', 'Treatments', 65, 'Request a massage', 'Ask about massage'),
  approvedFraming('treatment_closing_eyebrow', 'Treatments closing eyebrow', 'Treatments', 70, 'PRIVATE SPACES. PERSONAL CARE.', 'A SPACE FOR YOU'),
  approvedFraming('treatment_closing_lead', 'Treatments closing first line', 'Treatments', 75, 'A moment for', 'Make time for'),
  approvedFraming('treatment_closing_emphasis', 'Treatments closing emphasized line', 'Treatments', 75, 'yourself.', 'your wellbeing.'),
  approvedFraming('treatment_closing_link', 'Treatments closing booking action', 'Treatments', 65, 'Request an appointment', 'Plan your visit'),
  approvedFraming('information_hero_eyebrow', 'Information hero eyebrow', 'More information', 70, 'MORE INFORMATION', 'GET TO KNOW CASA'),
  approvedFraming('information_hero_lead', 'Information hero first line', 'More information', 75, 'Curiosity is', 'A little more'),
  approvedFraming('information_hero_emphasis', 'Information hero emphasized line', 'More information', 75, 'part of care.', 'about your visit.'),
  { key: 'information_hero_body', label: 'Information page introduction', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Get to know the current treatments and what a visit to Casa Hijama can look like.' },
  { key: 'information_hijama_body', label: 'What is Hijama?', group: 'More information', limit: 700, kind: 'textarea', fallback: 'Hijama is also known as cupping therapy. The practice has a long history in Sunnah healing, and Casa Hijama offers both wet and dry cupping in Cape Town.' },
  { key: 'information_hijama_followup', label: 'Hijama treatment choice', group: 'More information', limit: 400, kind: 'textarea', fallback: 'We can talk you through the difference between treatments and help you choose a session that suits you.' },
  { key: 'information_visit_body', label: 'What to expect from a visit', group: 'More information', limit: 700, kind: 'textarea', fallback: 'We have male and female therapists who treat in private, separate studios. Appointments are requested online and confirmed with the Casa Hijama team via WhatsApp.' },
  { key: 'faq_treatments_answer', label: 'FAQ: treatments offered', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Wet cupping (Hijama), dry cupping, massage and combined Hijama plus massage sessions.' },
  { key: 'faq_location_answer', label: 'FAQ: studio location', group: 'More information', limit: 350, kind: 'textarea', fallback: '77 Belgravia Road, Athlone, Cape Town, 7764.' },
  { key: 'faq_booking_answer', label: 'FAQ: how to book', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Use the appointment request form or call 083 873 8292. A request is confirmed by the team before it becomes an appointment.' },
  { key: 'faq_therapist_answer', label: 'FAQ: therapist preference', group: 'More information', limit: 350, kind: 'textarea', fallback: 'You can request a male or female therapist when completing the appointment form.' },
  { key: 'faq_prices_answer', label: 'FAQ: where to see prices', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Current wet cupping prices and appointment notes are listed on the home page.' },
  ...[
    ['treatments', 'What treatments do you offer?', 'Which treatments can I ask about?', 'What care is available?'],
    ['location', 'Where is the studio?', 'Where can I find your studio?', 'What is the studio location?'],
    ['booking', 'How do I book?', 'How can I request a visit?', 'How do I request an appointment?'],
    ['therapist', 'Can I choose a therapist?', 'How do therapist preferences work?', 'Can I request a therapist preference?'],
    ['prices', 'Where can I see prices?', 'Where are current prices shown?', 'How can I check current prices?'],
  ].flatMap(([topic, question, alternate, third]) => [
    { key: `faq_${topic}_question`, label: `FAQ: ${topic} question`, group: 'More information', limit: 120, kind: 'choice', fallback: question, choices: [question, alternate, third] },
    { key: `faq_${topic}_note`, label: `FAQ: ${topic} answer line`, group: 'More information', limit: 240, kind: 'choice', fallback: '', choices: topic === 'booking'
      ? ['', 'Our team can help you plan a visit.', 'Our team can help you prepare for a visit.']
      : ['', 'Please ask our team if you would like more information.', 'Our team can help with your questions.'] },
  ]),
  approvedFraming('information_index_eyebrow', 'Information index eyebrow', 'More information', 60, 'EXPLORE', 'ON THIS PAGE'),
  approvedFraming('information_tradition_eyebrow', 'Tradition article eyebrow', 'More information', 60, '01 / THE TRADITION', '01 / HIJAMA'),
  approvedFraming('information_tradition_link', 'Tradition article treatments action', 'More information', 65, 'Explore the treatments', 'See the treatments'),
  approvedFraming('information_visit_eyebrow', 'Visit article eyebrow', 'More information', 60, '02 / THE EXPERIENCE', '02 / YOUR VISIT'),
  approvedFraming('information_visit_link', 'Visit article booking action', 'More information', 65, 'Request an appointment', 'Plan your visit'),
  approvedFraming('information_questions_eyebrow', 'Questions article eyebrow', 'More information', 60, '03 / GOOD TO KNOW', '03 / QUESTIONS'),
  approvedFraming('information_questions_heading', 'Questions section heading', 'More information', 90, 'Common questions.', 'Good to know.'),
  { key: 'shop_hero_eyebrow', label: 'Shop hero supporting sentence', group: 'Shop', limit: 80, kind: 'input', fallback: 'The wellness edit.' },
  { key: 'shop_hero_lead', label: 'Shop hero first line', group: 'Shop', limit: 90, kind: 'input', fallback: 'Wellbeing,' },
  { key: 'shop_hero_emphasis', label: 'Shop hero emphasized line', group: 'Shop', limit: 90, kind: 'input', fallback: 'beyond the studio.' },
  { key: 'shop_hero_body', label: 'Shop hero introduction', group: 'Shop', limit: 400, kind: 'textarea', fallback: 'Sunnah-inspired oils, herbs, ZamZam water and holistic essentials to support your daily ritual. Explore the collection, then ask our team about availability via WhatsApp.' },
  { key: 'shop_hero_image', label: 'Shop hero image', group: 'Shop', limit: 100, kind: 'select', fallback: '/assets/catalog-hero.webp', options: [
    ['/assets/catalog-hero.webp', 'Amber jars and botanicals on pale stone'],
    ['/assets/treatment-wet.webp', 'Therapist preparing cupping cups in a treatment room'],
    ['/assets/private-room.webp', 'Private treatment room'],
  ] },
  { key: 'shop_hero_image_alt', label: 'Shop hero image description', group: 'Shop', limit: 160, kind: 'input', fallback: 'Amber wellness jars and botanicals on pale stone' },
  { key: 'shop_hero_link', label: 'Shop hero link text', group: 'Shop', limit: 80, kind: 'input', fallback: 'Discover the collection' },
  { key: 'shop_story_lead', label: 'Shop journey first line', group: 'Shop', limit: 90, kind: 'input', fallback: 'Find what feels' },
  { key: 'shop_story_emphasis', label: 'Shop journey emphasized line', group: 'Shop', limit: 90, kind: 'input', fallback: 'right for you.' },
  { key: 'shop_story_step_1_title', label: 'Shop journey step 1 title', group: 'Shop', limit: 80, kind: 'input', fallback: 'Discover' },
  { key: 'shop_story_step_1_body', label: 'Shop journey step 1 details', group: 'Shop', limit: 180, kind: 'textarea', fallback: 'Search and explore the current collection.' },
  { key: 'shop_story_step_2_title', label: 'Shop journey step 2 title', group: 'Shop', limit: 80, kind: 'input', fallback: 'Take a closer look' },
  { key: 'shop_story_step_2_body', label: 'Shop journey step 2 details', group: 'Shop', limit: 180, kind: 'textarea', fallback: 'View details and add what interests you.' },
  { key: 'shop_story_step_3_title', label: 'Shop journey step 3 title', group: 'Shop', limit: 80, kind: 'input', fallback: 'Ask Casa Hijama' },
  { key: 'shop_story_step_3_body', label: 'Shop journey step 3 details', group: 'Shop', limit: 180, kind: 'textarea', fallback: 'Review your bag and send an enquiry on WhatsApp.' },
  { key: 'shop_catalog_lead', label: 'Shop catalogue first line', group: 'Shop', limit: 90, kind: 'input', fallback: 'Choose your' },
  { key: 'shop_catalog_emphasis', label: 'Shop catalogue emphasized line', group: 'Shop', limit: 90, kind: 'input', fallback: 'everyday ritual.' },
  { key: 'footer_contact_blurb', label: 'Footer contact line', group: 'Footer', limit: 220, kind: 'textarea', fallback: 'Visit us in Athlone, Cape Town' },
  ...pageFields,
];

export const extendedContentDefaults = Object.fromEntries(extendedContentFields.map(field => [field.key, field.fallback]));
export const extendedContentKeys = extendedContentFields.map(field => field.key);
export const extendedContentLimits = Object.fromEntries(extendedContentFields.map(field => [field.key, field.limit]));
export function treatmentHeroAltForImage(path) {
  const approved = extendedContentFields.find(field => field.key === 'treatment_hero_image')?.options.find(([optionPath]) => optionPath === path);
  return approved?.[1] || extendedContentDefaults.treatment_hero_image_alt;
}
// Retain legacy keys in old snapshots and database rows, but never let unreviewed
// claims or appointment facts from those versions become published page copy.
export const protectedEditorialKeys = new Set([
  'wet_cupping_lead', 'wet_cupping_body', 'dry_cupping_body', 'massage_body',
  'information_hijama_body', 'information_visit_body',
  'faq_treatments_answer', 'faq_location_answer', 'faq_booking_answer',
  'faq_therapist_answer', 'faq_prices_answer',
]);
const safeEditorialCopy = {
  wet_cupping_lead: 'Ask about wet cupping at Casa Hijama.',
  wet_cupping_body: 'The team can explain what a session involves, current availability and pricing.',
  dry_cupping_body: 'The team can explain what a session involves and whether it is available.',
  massage_body: 'Contact the team for current session details and availability.',
  information_hijama_body: 'Ask the Casa Hijama team about Hijama and the current treatment options.',
  information_visit_body: 'Contact the team for current studio and appointment arrangements.',
  faq_treatments_answer: 'See the current treatment list or ask the Casa Hijama team.',
  faq_location_answer: 'Contact the team for the current studio address.',
  faq_booking_answer: 'Submit a request. The team confirms appointments separately.',
  faq_therapist_answer: 'Ask the team about current therapist preferences.',
  faq_prices_answer: 'Ask the team for current prices and inclusions.',
};
export function normalizeExtendedContent(content) {
  const normalized = { ...extendedContentDefaults, ...content };
  if (normalized.home_intro_image === '/assets/studio.jpg') {
    normalized.home_intro_image = '/assets/treatment-wet.webp';
    normalized.home_intro_image_alt = 'Therapist preparing cupping cups in a treatment room';
  }
  const optimizedShopImages = {
    '/assets/studio.jpg': '/assets/catalog-hero.webp',
    '/assets/catalog-hero.png': '/assets/catalog-hero.webp',
    '/assets/treatment-wet.png': '/assets/treatment-wet.webp',
    '/assets/private-room.png': '/assets/private-room.webp',
  };
  normalized.shop_hero_image = optimizedShopImages[normalized.shop_hero_image] || normalized.shop_hero_image;
  const optimizedIntroImages = {
    '/assets/treatment-wet.png': '/assets/treatment-wet.webp',
    '/assets/private-room.png': '/assets/private-room.webp',
  };
  normalized.home_intro_image = optimizedIntroImages[normalized.home_intro_image] || normalized.home_intro_image;
  for (const key of protectedEditorialKeys) normalized[key] = safeEditorialCopy[key];
  for (const field of extendedContentFields) {
    if (field.kind === 'choice' && !field.choices.includes(normalized[field.key])) normalized[field.key] = field.fallback;
    if ((/^home_(quote|reviews|pricing)_/.test(field.key) || newlyEditableKeys.has(field.key)) && (typeof normalized[field.key] !== 'string' || normalized[field.key].length > field.limit)) normalized[field.key] = field.fallback;
  }
  const treatmentImage = extendedContentFields.find(field => field.key === 'treatment_hero_image');
  if (!treatmentImage.options.some(([path]) => path === normalized.treatment_hero_image)) normalized.treatment_hero_image = treatmentImage.fallback;
  normalized.treatment_hero_image_alt = treatmentHeroAltForImage(normalized.treatment_hero_image);
  return normalized;
}
