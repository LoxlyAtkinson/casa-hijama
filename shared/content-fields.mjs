// Public copy defaults mirror the existing HTML. Older content versions did not
// contain these keys, so a rollback must inherit these safe original values.
export const extendedContentFields = [
  { key: 'home_intro_lead', label: 'Home welcome line', group: 'Home', limit: 180, kind: 'input', fallback: 'Mi Casa es Su Casa. Marhaban Ahlan Wa Sahlan.' },
  { key: 'home_intro_body', label: 'Home studio introduction', group: 'Home', limit: 600, kind: 'textarea', fallback: 'We are a therapeutic studio in Cape Town offering Hijama, cupping and massage in private, separate spaces with male and female therapists.' },
  { key: 'home_intro_closing', label: 'Home welcome closing paragraph', group: 'Home', limit: 600, kind: 'textarea', fallback: 'Rooted in a tradition practiced for more than 1,400 years, each session is an invitation to slow down and make room for your wellbeing.' },
  { key: 'home_treatments_intro', label: 'Home treatments introduction', group: 'Home', limit: 300, kind: 'textarea', fallback: 'A considered mix of traditional therapy and restorative touch.' },
  { key: 'home_intro_image', label: 'Home studio image', group: 'Home', limit: 100, kind: 'select', fallback: '/assets/studio.jpg', options: [
    ['/assets/studio.jpg', 'Cupping vessels and eucalyptus'],
    ['/assets/private-room.png', 'Private treatment room'],
    ['/assets/studio-film-frame.jpg', 'Casa studio film still'],
  ] },
  { key: 'home_intro_image_alt', label: 'Home image description', group: 'Home', limit: 160, kind: 'input', fallback: 'Clear cupping vessels and eucalyptus in a softly lit studio' },
  { key: 'treatment_hero_body', label: 'Treatment page introduction', group: 'Treatments', limit: 350, kind: 'textarea', fallback: 'Traditional Hijama, dry cupping and restorative massage, offered with privacy and care.' },
  { key: 'treatment_hero_image', label: 'Treatment page image', group: 'Treatments', limit: 100, kind: 'select', fallback: '/assets/studio.jpg', options: [
    ['/assets/studio.jpg', 'Cupping vessels and eucalyptus'],
    ['/assets/treatment-wet.png', 'Wet cupping treatment'],
    ['/assets/treatment-dry.png', 'Dry cupping treatment'],
    ['/assets/treatment-massage.png', 'Massage treatment'],
  ] },
  { key: 'treatment_hero_image_alt', label: 'Treatment image description', group: 'Treatments', limit: 160, kind: 'input', fallback: 'Glass cupping vessels in the studio' },
  { key: 'wet_cupping_lead', label: 'Wet cupping lead', group: 'Treatments', limit: 250, kind: 'textarea', fallback: 'An established therapeutic practice with more than 1,400 years of tradition.' },
  { key: 'wet_cupping_body', label: 'Wet cupping details', group: 'Treatments', limit: 700, kind: 'textarea', fallback: 'Casa Hijama offers wet cupping with male and female therapists in private, separate studios. New patient and monthly options are available, and each listed wet cupping session includes a 15-minute massage.' },
  { key: 'dry_cupping_lead', label: 'Dry cupping lead', group: 'Treatments', limit: 250, kind: 'textarea', fallback: 'A non-incision cupping treatment for a considered pause in your wellness routine.' },
  { key: 'dry_cupping_body', label: 'Dry cupping details', group: 'Treatments', limit: 700, kind: 'textarea', fallback: 'Ask our team about a session tailored to your needs and which approach is right for you.' },
  { key: 'massage_lead', label: 'Massage lead', group: 'Treatments', limit: 250, kind: 'textarea', fallback: 'Restorative touch, thoughtful attention and room to unwind.' },
  { key: 'massage_body', label: 'Massage details', group: 'Treatments', limit: 700, kind: 'textarea', fallback: 'Massage is available as a treatment and is included for 15 minutes with the listed wet cupping sessions.' },
  { key: 'information_hero_body', label: 'Information page introduction', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Get to know the treatments, the tradition, and what a visit to Casa Hijama can look like.' },
  { key: 'information_hijama_body', label: 'What is Hijama?', group: 'More information', limit: 700, kind: 'textarea', fallback: 'Hijama is also known as cupping therapy. The practice has a long history in Sunnah healing, and Casa Hijama offers both wet and dry cupping in Cape Town.' },
  { key: 'information_hijama_followup', label: 'Hijama treatment choice', group: 'More information', limit: 400, kind: 'textarea', fallback: 'We can talk you through the difference between treatments and help you choose a session that suits you.' },
  { key: 'information_visit_body', label: 'What to expect from a visit', group: 'More information', limit: 700, kind: 'textarea', fallback: 'We have male and female therapists who treat in private, separate studios. Appointments are requested online and confirmed with the Casa Hijama team via WhatsApp.' },
  { key: 'faq_treatments_answer', label: 'FAQ: treatments offered', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Wet cupping (Hijama), dry cupping, massage and combined Hijama plus massage sessions.' },
  { key: 'faq_location_answer', label: 'FAQ: studio location', group: 'More information', limit: 350, kind: 'textarea', fallback: '77 Belgravia Road, Athlone, Cape Town, 7764.' },
  { key: 'faq_booking_answer', label: 'FAQ: how to book', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Use the appointment request form or call 083 873 8292. A request is confirmed by the team before it becomes an appointment.' },
  { key: 'faq_therapist_answer', label: 'FAQ: therapist preference', group: 'More information', limit: 350, kind: 'textarea', fallback: 'You can request a male or female therapist when completing the appointment form.' },
  { key: 'faq_prices_answer', label: 'FAQ: where to see prices', group: 'More information', limit: 350, kind: 'textarea', fallback: 'Current wet cupping prices and appointment notes are listed on the home page.' },
  { key: 'shop_hero_eyebrow', label: 'Shop hero eyebrow', group: 'Shop', limit: 80, kind: 'input', fallback: 'THE WELLNESS EDIT' },
  { key: 'shop_hero_lead', label: 'Shop hero first line', group: 'Shop', limit: 90, kind: 'input', fallback: 'Wellbeing,' },
  { key: 'shop_hero_emphasis', label: 'Shop hero emphasized line', group: 'Shop', limit: 90, kind: 'input', fallback: 'beyond the studio.' },
  { key: 'shop_hero_body', label: 'Shop hero introduction', group: 'Shop', limit: 400, kind: 'textarea', fallback: 'Sunnah-inspired oils, herbs, ZamZam water and holistic essentials to support your daily ritual. Explore the collection, then ask our team about availability via WhatsApp.' },
  { key: 'shop_hero_image', label: 'Shop hero image', group: 'Shop', limit: 100, kind: 'select', fallback: '/assets/catalog-hero.png', options: [
    ['/assets/catalog-hero.png', 'Amber jars and botanicals on pale stone'],
    ['/assets/studio.jpg', 'Cupping vessels and eucalyptus'],
    ['/assets/private-room.png', 'Private treatment room'],
  ] },
  { key: 'shop_hero_image_alt', label: 'Shop hero image description', group: 'Shop', limit: 160, kind: 'input', fallback: 'Amber wellness jars and botanicals on pale stone' },
  { key: 'shop_hero_link', label: 'Shop hero link text', group: 'Shop', limit: 80, kind: 'input', fallback: 'Discover the collection' },
  { key: 'shop_story_lead', label: 'Shop journey first line', group: 'Shop', limit: 90, kind: 'input', fallback: 'Find what feels' },
  { key: 'shop_story_emphasis', label: 'Shop journey emphasized line', group: 'Shop', limit: 90, kind: 'input', fallback: 'right for you.' },
  { key: 'shop_story_step_1_title', label: 'Shop journey step 1 title', group: 'Shop', limit: 80, kind: 'input', fallback: 'Discover' },
  { key: 'shop_story_step_1_body', label: 'Shop journey step 1 details', group: 'Shop', limit: 180, kind: 'textarea', fallback: 'Search and explore seven collections.' },
  { key: 'shop_story_step_2_title', label: 'Shop journey step 2 title', group: 'Shop', limit: 80, kind: 'input', fallback: 'Take a closer look' },
  { key: 'shop_story_step_2_body', label: 'Shop journey step 2 details', group: 'Shop', limit: 180, kind: 'textarea', fallback: 'View details and add what interests you.' },
  { key: 'shop_story_step_3_title', label: 'Shop journey step 3 title', group: 'Shop', limit: 80, kind: 'input', fallback: 'Ask Casa Hijama' },
  { key: 'shop_story_step_3_body', label: 'Shop journey step 3 details', group: 'Shop', limit: 180, kind: 'textarea', fallback: 'Review your bag and send an enquiry on WhatsApp.' },
  { key: 'shop_catalog_lead', label: 'Shop catalogue first line', group: 'Shop', limit: 90, kind: 'input', fallback: 'Choose your' },
  { key: 'shop_catalog_emphasis', label: 'Shop catalogue emphasized line', group: 'Shop', limit: 90, kind: 'input', fallback: 'everyday ritual.' },
  { key: 'footer_contact_blurb', label: 'Footer contact line', group: 'Footer', limit: 220, kind: 'textarea', fallback: 'Visit us in Athlone, Cape Town' },
];

export const extendedContentDefaults = Object.fromEntries(extendedContentFields.map(field => [field.key, field.fallback]));
export const extendedContentKeys = extendedContentFields.map(field => field.key);
export const extendedContentLimits = Object.fromEntries(extendedContentFields.map(field => [field.key, field.limit]));
export function normalizeExtendedContent(content) { return { ...extendedContentDefaults, ...content }; }
