import './content-editor.css';
import { extendedContentFields, filmChoices, newlyEditableKeys, protectedEditorialKeys } from '../shared/content-fields.mjs';

const originalFields = [
  ['home_hero_title', 'Home headline', 140, 'input'],
  ['home_hero_body', 'Home introduction', 400, 'textarea'],
  ['shop_intro', 'Shop introduction', 400, 'textarea'],
  ['team_title', 'People section title', 140, 'input'],
  ['team_body', 'People section introduction', 500, 'textarea'],
  ...[1, 2, 3, 4, 5].map(index => [`team_caption_${index}`, `People card ${index} caption`, 100, 'input']),
];
const editorExcludedKeys = new Set([...protectedEditorialKeys, 'footer_contact_blurb']);
const inlineHelp = key => /^home_(quote|reviews|pricing)_/.test(key) || newlyEditableKeys.has(key);
const faqTopics = ['treatments', 'location', 'booking', 'therapist', 'prices'];
const faqField = key => /^faq_(treatments|location|booking|therapist|prices)_(question|note)$/.test(key);
const fields = [...originalFields, ...extendedContentFields.filter(field => !editorExcludedKeys.has(field.key)).map(field => [field.key, field.label, field.limit, field.kind, field.options ?? field.choices])];
const imageFields = extendedContentFields.filter(field => field.options).map(field => field.key);
const homeMediaKeys = new Set(['home_hero_image_desktop', 'home_hero_image_mobile', 'home_hero_detail_image', 'home_film_poster_image']);
const brandMediaKeys = new Set(['brand_logo_light', 'brand_logo_dark']);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const dateLabel = value => value ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' }) : '—';

async function stripWebpMetadata(blob) {
  const source = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(source.buffer);
  const label = (offset, length) => String.fromCharCode(...source.subarray(offset, offset + length));
  if (source.length < 30 || label(0, 4) !== 'RIFF' || label(8, 4) !== 'WEBP') throw new Error('The prepared image is invalid.');
  const chunks = [];
  let offset = 12;
  while (offset + 8 <= source.length) {
    const type = label(offset, 4);
    const length = view.getUint32(offset + 4, true);
    const end = offset + 8 + length + (length % 2);
    if (end > source.length) throw new Error('The prepared image is invalid.');
    if (!['ICCP', 'EXIF', 'XMP '].includes(type)) {
      const chunk = source.slice(offset, end);
      if (type === 'VP8X') chunk[8] &= ~0x2c;
      chunks.push(chunk);
    }
    offset = end;
  }
  if (offset !== source.length) throw new Error('The prepared image is invalid.');
  const size = 12 + chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(size);
  output.set(source.subarray(0, 12));
  new DataView(output.buffer).setUint32(4, size - 8, true);
  let position = 12;
  for (const chunk of chunks) { output.set(chunk, position); position += chunk.length; }
  return new Blob([output], { type: 'image/webp' });
}

export async function normalizedImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file?.type) || file.size > 10_000_000) {
    throw new Error('Choose a JPG, PNG or WebP image under 10 MB.');
  }
  if (!('createImageBitmap' in window)) throw new Error('This browser cannot prepare images. Try a current browser.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') throw new Error('The browser could not prepare this image.');
    const clean = await stripWebpMetadata(blob);
    if (clean.size > 1_500_000) throw new Error('The image is still over 1.5 MB after conversion. Choose a smaller image.');
    return clean;
  } finally { bitmap.close(); }
}

export async function imageBase64(blob) {
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(blob);
  });
  return String(url).split(',')[1];
}

function fieldMarkup([key, label, limit, kind, options], value, media = []) {
  const choices = kind === 'select' ? [...options, ...(key === 'treatment_hero_image' ? [] : media.map(image => [image.url, `Uploaded: ${image.name}`, image.alt]))]
    : kind === 'choice' ? options.map(text => [text, filmChoices[text] || text]) : [];
  const control = key === 'treatment_hero_image_alt'
    ? `<textarea name="${key}" maxlength="${limit}" rows="2" required readonly>${escapeHtml(value)}</textarea>`
    : kind === 'textarea'
    ? `<textarea name="${key}" maxlength="${limit}" rows="3" ${key.endsWith('_note') ? '' : 'required'}>${escapeHtml(value)}</textarea>`
    : kind === 'select' || kind === 'choice'
      ? `<select name="${key}" ${key.endsWith('_note') ? '' : 'required'}>${choices.map(([path, text, alt]) => `<option value="${escapeHtml(path)}" data-alt="${escapeHtml(alt || text)}" ${value === path ? 'selected' : ''}>${escapeHtml(text || 'No added line')}</option>`).join('')}</select>`
    : `<input name="${key}" maxlength="${limit}" required value="${escapeHtml(value)}">`;
  const preview = brandMediaKeys.has(key)
    ? `<div class="content-brand-preview ${key.endsWith('_dark') ? 'content-brand-preview--dark' : 'content-brand-preview--light'}" data-brand-media-preview="${key}"><img src="${escapeHtml(value)}" alt="" data-brand-fallback="${value === '/assets/logo.png' ? '1' : '0'}"><small role="status">Checking image dimensions and transparency…</small></div>`
    : homeMediaKeys.has(key) ? `<div class="content-home-media-preview" data-home-media-preview="${key}"><img src="${escapeHtml(value)}" alt="" loading="lazy"><small>Selected image preview. Decorative image; the nearby heading carries the meaning.</small></div>` : '';
  const bridgeHelp = inlineHelp(key) && kind !== 'choice' ? `<small class="content-field-limit">Up to ${limit} characters</small><small class="content-field-error" role="alert" data-content-field-error="${key}" hidden></small>` : '';
  return `<label>${label}${control}${bridgeHelp}</label>${preview}`;
}

function reviewFieldMarkup(key, label, value) {
  if (faqField(key)) return `<div class="content-review-faq"><strong>${escapeHtml(label)}</strong><p>${escapeHtml(value || '(no added answer line)')}</p><label>Review category<select data-content-review-type="${key}"><option value="">Choose review type</option><option value="EDITORIAL">Editorial wording linked to live facts</option></select></label><label>Owner approval or source and wording rights<input data-content-review-source="${key}" maxlength="500" placeholder="Record who approved this wording and its source"></label><label class="content-review-attestation"><input type="checkbox" data-content-review-claim-free="${key}">This wording adds no factual, treatment, price, contact or medical claim.</label><label class="content-review-attestation"><input type="checkbox" data-content-review-factual="${key}">I checked the question and answer line against current business and service facts.</label><label class="content-review-attestation"><input type="checkbox" data-content-review-clinical="${key}">I checked clinical wording; this is no diagnosis or medical advice.</label><label class="content-review-attestation"><input type="checkbox" data-content-review-consistency="${key}">This line supports the generated answer and does not contradict it.</label><label class="content-review-attestation"><input type="checkbox" data-content-review-rights="${key}">Casa has approved or has rights to use this wording.</label></div>`;
  if (homeMediaKeys.has(key) || brandMediaKeys.has(key)) return `<div class="content-review-media ${brandMediaKeys.has(key) ? `content-review-logo ${key.endsWith('_dark') ? 'content-review-logo--dark' : 'content-review-logo--light'}` : ''}"><strong>${escapeHtml(label)}</strong><img src="${escapeHtml(value)}" alt="" loading="lazy" data-brand-fallback="${value === '/assets/logo.png' ? '1' : '0'}"><small>Selected asset: ${escapeHtml(value)}</small><label>Image review type<select data-content-review-type="${escapeHtml(key)}"><option value="">Choose review type</option><option value="EDITORIAL">${brandMediaKeys.has(key) ? 'Brand logo selection' : 'Decorative image selection'}</option></select></label><label>Image source, usage rights and suitability<input data-content-review-source="${escapeHtml(key)}" maxlength="500" placeholder="Record image source, usage rights and why it fits this section"></label><label class="content-review-attestation"><input type="checkbox" data-content-review-claim-free="${escapeHtml(key)}">I checked that this image may be used here and does not imply an unsupported treatment result or service detail.</label></div>`;
  return `${newlyEditableKeys.has(key) ? `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(filmChoices[value] || value)}</p>` : ''}<label>${escapeHtml(label)}<select data-content-review-type="${escapeHtml(key)}"><option value="">Choose claim type</option><option value="EDITORIAL">Ordinary editorial copy</option><option value="MEDICAL">Medical claim</option><option value="HISTORICAL">Historical claim</option><option value="RELIGIOUS">Religious claim</option><option value="EFFICACY">Efficacy claim</option></select><input data-content-review-source="${escapeHtml(key)}" maxlength="500" placeholder="Your source or owner attestation"></label><label class="content-review-attestation"><input type="checkbox" data-content-review-claim-free="${escapeHtml(key)}">I verified this wording contains no factual, medical, religious, efficacy, service inclusion or price claim. Otherwise I will use Treatment details.</label>`;
}

const sourceLabels = { businessProfile: 'Business profile', serviceFacts: 'Treatment facts', catalogue: 'Product catalogue' };
const shortVersion = value => String(value ?? 'Unknown').slice(0, 12);
function sourceSummaryMarkup(status) {
  const { current, reviewed, changed, needsReview } = status.sources || {};
  const currentRows = Object.entries(sourceLabels).map(([key, label]) => {
    const item = current?.[key];
    const saved = reviewed?.[key];
    return `<li class="${changed?.includes(key) ? 'content-source-changed' : ''}"><strong>${label}</strong><span>Current ${escapeHtml(shortVersion(item?.version))}${item?.updatedAt ? ` · updated ${escapeHtml(dateLabel(item.updatedAt))}` : ''}</span><span>Reviewed ${escapeHtml(shortVersion(saved?.version))}</span></li>`;
  }).join('');
  return `<section class="content-source-summary" aria-label="Linked public information"><h3>Linked public information</h3><p>Website copy is versioned here. Contact details, treatment facts and products are managed separately and may change after a draft is saved. Inventory remains live and can change with orders. This preview is not a frozen full-site snapshot.</p><p><strong>Content:</strong> live version ${Number(status.published.versionId)} · draft revision ${Number(status.draft.revision)} · saved ${escapeHtml(dateLabel(status.draft.updatedAt))}</p><p><strong>Linked sources:</strong> reviewed ${escapeHtml(dateLabel(reviewed?.observedAt))} · checked ${escapeHtml(dateLabel(current?.observedAt))}</p><ul>${currentRows}</ul>${needsReview ? `<div class="content-source-warning" role="alert"><strong>Linked information changed${changed?.length ? `: ${changed.map(key => sourceLabels[key]).join(', ')}` : ''}.</strong> Your saved words remain intact. Review the current information, then refresh this snapshot and reopen each affected preview before publishing.<button class="admin-outline" type="button" data-content-refresh-sources>Refresh linked information for review</button><p class="content-source-feedback" role="status" aria-live="polite"></p></div>` : '<p class="content-source-ready" role="status">Linked information matches the saved review snapshot.</p>'}</section>`;
}

const pageGroups = [
  ['SEO', 'Search results', 'The page title shows in the browser tab and in search results. The description may show under it. Search engines can take days to pick up a change.'],
  ['Navigation', 'Menu labels', 'These names show in the menu, the footer and the no-JavaScript page. The links themselves stay the same. Short labels fit best.'],
  ['Booking', 'Booking section', 'Edit the heading and the introduction. A line break in the heading puts the second line in italics. The consent wording, the two lines saying a request is not yet confirmed, and the contact links stay fixed.'],
  ['Film', 'Room film', 'Choose which of the website’s own films plays while visitors scroll. “Cups and greenery” has faint marks that look like a stock watermark: confirm the right to use it before publishing it. A new film needs a developer.'],
];
const pageGroupMarkup = content => pageGroups.map(([group, legend, note]) => `<fieldset id="content-group-${group.toLowerCase()}"><legend>${legend}</legend><p class="content-editor-boundary">${note}</p>${extendedContentFields.filter(field => field.group === group).map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.choices], content[field.key])).join('')}${group === 'Film' ? '<p class="content-editor-warning" role="status" data-film-warning hidden>You changed the film. Check the “Studio film fallback image” under Home editorial, Film overlay: visitors who turn motion off see that picture instead of either film.</p>' : ''}</fieldset>`).join('');

function markup(status, media, superPortal = false) {
  const { published, draft, history } = status;
  const changed = fields.filter(([key]) => String(draft.content[key] ?? '') !== String(published.content[key] ?? '')).length;
  const changedFields = fields.filter(([key]) => String(draft.content[key] ?? '') !== String(published.content[key] ?? ''));
  const stale = draft.baseVersionId !== published.versionId;
  return `<section class="admin-page-heading"><div><span class="admin-kicker">WEBSITE EDITOR</span><h1>Content studio.</h1><p>Edit your public words, review a private draft, then publish when you are ready. Published content stays visible until you choose Publish.</p></div><span class="admin-status ${changed ? 'admin-status--pending' : 'admin-status--confirmed'}">${changed} UNPUBLISHED CHANGE${changed === 1 ? '' : 'S'}</span></section>
    <div class="content-editor-layout"><section class="admin-panel content-editor-main"><div class="admin-panel-heading"><span class="admin-kicker">CURRENT DRAFT · REVISION ${draft.revision}</span><h2>Words visitors will see</h2><p>Save your draft first. Preview opens the real website using your saved draft in a signed-in tab.</p></div>
    ${stale ? '<p class="content-editor-warning" role="alert">Published content changed after this draft began. Review the live version and discard the old draft before publishing.</p>' : ''}
    ${sourceSummaryMarkup(status)}
    <form class="content-editor-form" data-content-action="save"><div class="content-editor-fields"><fieldset><legend>Home and shop</legend>${originalFields.slice(0, 3).map(field => fieldMarkup(field, draft.content[field[0]])).join('')}${extendedContentFields.filter(field => field.group === 'Home').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options ?? field.choices], draft.content[field.key], media)).join('')}</fieldset><fieldset><legend>Treatments</legend>${extendedContentFields.filter(field => field.group === 'Treatments' && !editorExcludedKeys.has(field.key)).map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options ?? field.choices], draft.content[field.key], media)).join('')}</fieldset><fieldset><legend>More information</legend>${extendedContentFields.filter(field => field.group === 'More information' && !editorExcludedKeys.has(field.key)).map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options ?? field.choices], draft.content[field.key])).join('')}</fieldset><fieldset><legend>Footer</legend>${extendedContentFields.filter(field => field.group === 'Footer' && !editorExcludedKeys.has(field.key)).map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options ?? field.choices], draft.content[field.key])).join('')}</fieldset>${pageGroupMarkup(draft.content)}<fieldset><legend>The people you talk to</legend>${originalFields.slice(3).map(field => fieldMarkup(field, draft.content[field[0]])).join('')}</fieldset></div>
    <div class="content-editor-actions"><button class="admin-primary" type="submit">Save draft <span aria-hidden="true">↗</span></button><p class="content-editor-save-feedback" role="alert" data-content-save-feedback hidden></p><a class="admin-outline" href="/?cms-preview=1" target="_blank" rel="noopener">Preview Home ↗</a><a class="admin-outline" href="/cupping-therapy?cms-preview=1" target="_blank" rel="noopener">Preview Treatments ↗</a><a class="admin-outline" href="/more-information?cms-preview=1" target="_blank" rel="noopener">Preview Information ↗</a><a class="admin-outline" href="/products?cms-preview=1" target="_blank" rel="noopener">Preview Shop ↗</a></div>
    <p class="content-editor-unsaved" role="status" hidden>Unsaved edits are on this page. Save draft before previewing or publishing.</p></form>${superPortal ? `<div class="content-review"><h3>Independent publication review</h3><p>Review the saved draft and preview each affected page. Confirm ordinary editorial copy below. Factual, clinical, historical, religious and efficacy statements belong in Treatment details. Review decorative images for usage rights and misleading implications.</p>${changedFields.map(([key,label]) => reviewFieldMarkup(key, label, draft.content[key])).join('')}${changedFields.some(([key]) => /^home_(quote|reviews|pricing)_/.test(key)) ? '<label class="content-review-attestation"><input type="checkbox" data-content-bridge-reviewed>I opened the saved Home preview and checked both complete Google cards and the pricing introduction against their real destinations, current treatment offers, notes and booking terms. These frames add no rating, testimonial, quote attribution, price, inclusion or availability claim.</label>' : ''}<button class="admin-outline" type="button" data-content-publish ${stale || !changed || status.sources?.needsReview ? 'disabled' : ''}>Review and publish saved draft</button><p class="content-review-feedback" role="status" aria-live="polite"></p></div>` : '<p class="content-review-waiting" role="status">Draft changes wait for a separate Super Admin to review and publish them.</p>'}</section>
    <aside class="content-editor-side"><section class="admin-panel content-media-panel"><div class="admin-panel-heading"><span class="admin-kicker">IMAGE LIBRARY</span><h2>Images for your pages</h2><p>Upload a JPG, PNG or WebP. Casa converts it to a still WebP and removes camera metadata before saving it. Add a useful image description.</p></div><form class="content-media-upload"><label>Choose image<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required></label><label>Image description<input name="alt" maxlength="160" required placeholder="What the image shows"></label><button class="admin-outline" type="submit">Upload image</button><p class="content-media-feedback" role="status" aria-live="polite"></p></form><label class="content-media-search">Find saved image<input type="search" placeholder="Search name or description" aria-label="Search saved images"></label><div class="content-media-list" aria-label="Uploaded images">${media.map(image => `<article class="content-media-item"><img src="${escapeHtml(image.url)}" alt=""><span><strong>${escapeHtml(image.name)}</strong><small>${escapeHtml(image.alt)}</small></span></article>`).join('') || '<p>No uploaded images yet. The built-in choices remain available.</p>'}</div><p class="content-media-empty" role="status" hidden>No saved images match this search. Clear it to see the library.</p><p class="content-editor-meta">${media.length} saved image${media.length === 1 ? '' : 's'}. Uploaded images remain available for earlier content versions.</p></section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">LIVE VERSION ${published.versionId}</span><h2>What is published</h2></div><p>The live site uses version ${published.versionId}. Your draft does not change it until you publish.</p><p class="content-editor-meta">Draft updated ${escapeHtml(dateLabel(draft.updatedAt))}</p><button class="admin-outline" type="button" data-content-reset>Discard draft and reload live words</button></section>
    <section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">VERSION HISTORY</span><h2>Restore an earlier version</h2></div><p>Restoring publishes a new version and replaces the current draft. Review before confirming.</p><ul class="content-version-list">${history.map(item => `<li><div><strong>Version ${item.id}</strong><small>${escapeHtml(item.reason.replaceAll('_', ' ').toLowerCase())} · ${escapeHtml(dateLabel(item.createdAt))} · ${escapeHtml(item.actor)}</small></div>${item.id !== published.versionId && superPortal ? `<button class="admin-outline" type="button" data-content-rollback="${item.id}">Restore</button>` : '<span class="content-live-chip">LIVE</span>'}</li>`).join('')}</ul></section></aside></div>`;
}

export async function mountContentEditor(root, api, shell, notice, superPortal = false) {
  let status = await api('/api/admin/content');
  let media = (await api('/api/admin/media')).images;
  const render = () => {
    shell(markup(status, media, superPortal));
    const history = root.querySelector('.content-version-list');
    if (history) {
      const feedback = document.createElement('p');
      feedback.className = 'content-rollback-feedback';
      feedback.setAttribute('role', 'status');
      feedback.setAttribute('aria-live', 'polite');
      feedback.hidden = true;
      history.before(feedback);
    }
    const form = root.querySelector('.content-editor-form');
    const faqSection = [...form.querySelectorAll('fieldset')].find(item => item.querySelector('legend')?.textContent === 'More information');
    if (faqSection) {
      faqSection.id = 'content-more-information';
      const jump = document.createElement('a');
      jump.className = 'admin-outline content-editor-jump';
      jump.href = '#content-more-information';
      jump.textContent = 'Jump to More information ↓';
      const pages = document.createElement('a');
      pages.className = 'admin-outline content-pages-jump';
      pages.href = '#content-group-seo';
      pages.textContent = 'Jump to page titles, menu, booking and film ↓';
      root.querySelector('.admin-page-heading > div')?.append(jump, pages);
    }
    for (const [index, topic] of faqTopics.entries()) {
      const pair = document.createElement('div');
      pair.className = 'content-faq-pair';
      pair.innerHTML = `<h3>Question ${index + 1}</h3><p>Main answer: current business and treatment facts.</p>`;
      for (const part of ['question', 'note']) {
        const label = faqSection?.querySelector(`[name="faq_${topic}_${part}"]`)?.closest('label');
        if (label) pair.append(label);
      }
      faqSection?.append(pair);
    }
    if (faqSection) {
      const explanation = document.createElement('p');
      explanation.className = 'content-editor-boundary content-faq-explanation';
      explanation.textContent = 'The five main answers update from current business and treatment facts. Choose a question and optional reviewed editorial line for each topic. New addresses, prices, service details and clinical wording belong in their separate fact controls.';
      faqSection.querySelector('.content-faq-pair')?.before(explanation);
    }
    const homeFields = form.querySelector('fieldset');
    const brandFields = document.createElement('fieldset');
    brandFields.innerHTML = `<legend>Brand logo</legend><p class="content-editor-boundary">Choose a wide logo for the light header and CMS. The dark choice also appears on the always-dark footer. Upload an approved file in the image library, then select it here. Transparent PNG or WebP artwork usually blends best; saved logos are converted to WebP and must be under 300 KB for fast page loading. Record the source and usage rights during publication review. The current mark remains a fallback until Casa approves its official artwork.</p>${extendedContentFields.filter(field => field.group === 'Brand').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], status.draft.content[field.key], media)).join('')}`;
    homeFields.before(brandFields);
    homeFields.querySelector('legend').textContent = 'Home';
    const shopFields = document.createElement('fieldset');
    shopFields.innerHTML = `<legend>Shop</legend>${extendedContentFields.filter(field => field.group === 'Shop' && !editorExcludedKeys.has(field.key)).map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options ?? field.choices], status.draft.content[field.key], media)).join('')}`;
    const shopIntro = homeFields.querySelector('[name="shop_intro"]')?.closest('label');
    if (shopIntro) shopFields.insertBefore(shopIntro, shopFields.children[1]);
    homeFields.insertAdjacentElement('afterend', shopFields);
    homeFields.querySelector('legend').textContent = 'Home editorial';
    for (const [legend, copy] of [
      ['Treatments', 'Edit the page introduction and the dry cupping and massage introductions. Wording about results, prices or what a session includes is refused when publishing; propose it in Treatment details. Choose approved framing phrases and a built-in studio image with its reviewed description. Uploaded images, service names, treatment details, prices and clinical claims need a separate review.'],
      ['More information', 'Edit the page introduction and the paragraph about choosing a treatment. Wording about results, prices or what a session includes is refused when publishing; propose it in Treatment details. Choose approved page framing. Each FAQ question and optional editorial answer line is versioned together. Current business and treatment facts remain linked to their source controls.'],
    ]) {
      const section = [...form.querySelectorAll('fieldset')].find(item => item.querySelector('legend')?.textContent === legend);
      if (!section) continue;
      const note = document.createElement('p');
      note.className = 'content-editor-boundary';
      note.textContent = copy;
      section.querySelector('legend').insertAdjacentElement('afterend', note);
    }
    const homeGroups = [
      ['First hero', ['home_hero_title', 'home_hero_body', ...extendedContentFields.filter(field => field.key.startsWith('home_hero_') && !field.key.startsWith('home_hero_second_')).map(field => field.key)]],
      ['Second hero', extendedContentFields.filter(field => field.key.startsWith('home_hero_second_')).map(field => field.key)],
      ['Welcome', extendedContentFields.filter(field => field.key.startsWith('home_welcome_') || field.key.startsWith('home_intro_')).map(field => field.key)],
      ['Treatments bridge', extendedContentFields.filter(field => field.key.startsWith('home_treatments_')).map(field => field.key)],
      ['Film overlay', extendedContentFields.filter(field => field.key.startsWith('home_film_')).map(field => field.key)],
      ['Tradition quote framing', extendedContentFields.filter(field => field.key.startsWith('home_quote_')).map(field => field.key)],
      ['Reviews and Google actions', extendedContentFields.filter(field => field.key.startsWith('home_reviews_')).map(field => field.key)],
      ['Pricing introduction', extendedContentFields.filter(field => field.key.startsWith('home_pricing_')).map(field => field.key)],
      ['Product teaser', extendedContentFields.filter(field => field.key.startsWith('home_teaser_')).map(field => field.key)],
      ['People and visit', extendedContentFields.filter(field => field.key.startsWith('home_team_') || field.key.startsWith('home_visit_')).map(field => field.key)],
    ];
    const boundary = document.createElement('p');
    boundary.className = 'content-editor-boundary';
    boundary.textContent = 'These fields change narrative prose and action labels. The quote eyebrow, review framing and pricing introduction are ordinary editorial copy only. Religious quotation and citation, visitor identities, Google destinations, service names, prices, contact details, booking policy, clinical guidance and testimonials are managed separately.';
    homeFields.append(boundary);
    for (const [title, keys] of homeGroups) {
      const group = document.createElement('div');
      group.className = 'content-editor-group';
      const heading = document.createElement('h3');
      heading.textContent = title;
      group.append(heading);
      for (const key of keys) {
        const label = form.elements[key]?.closest('label');
        if (label) group.append(label);
      }
      homeFields.append(group);
    }
    const addDeleteControl = (item, image) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'content-media-delete';
      button.dataset.mediaDelete = String(image.id);
      button.setAttribute('aria-label', `Delete unused image ${image.name}`);
      button.textContent = 'Delete';
      item.append(button);
    };
    root.querySelectorAll('.content-media-item').forEach((item, index) => addDeleteControl(item, media[index]));
    const unsaved = root.querySelector('.content-editor-unsaved');
    const saveFeedback = root.querySelector('[data-content-save-feedback]');
    const publish = root.querySelector('[data-content-publish]');
    const markUnsaved = () => { unsaved.hidden = false; if (publish) publish.disabled = true; saveFeedback.hidden = true; };
    root.querySelectorAll('.content-home-media-preview img').forEach(image => {
      const label = image.nextElementSibling;
      const update = () => { label.textContent = image.naturalWidth ? `${image.naturalWidth} × ${image.naturalHeight} px · Decorative image; nearby heading carries the meaning.` : 'Selected image unavailable. Choose another image before saving.'; };
      image.addEventListener('load', update);
      image.addEventListener('error', update);
      if (image.complete) update();
    });
    root.querySelectorAll('.content-brand-preview img').forEach(image => {
      const label = image.nextElementSibling;
      const update = () => {
        if (!image.naturalWidth) { image.hidden = true; label.textContent = 'Selected logo unavailable. Choose another image before saving.'; return; }
        image.hidden = false;
        let transparency = 'Transparency could not be checked.';
        try {
          const canvas = document.createElement('canvas'); canvas.width = 48; canvas.height = 24;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          context.clearRect(0, 0, 48, 24);
          context.drawImage(image, 0, 0, 48, 24);
          const rgba = context.getImageData(0, 0, 48, 24).data;
          transparency = rgba.some((channel, index) => index % 4 === 3 && channel < 250)
            ? 'Transparency detected.' : 'Opaque image; check its edges against both headers.';
        } catch { /* Same-origin media is expected; retain an honest status if inspection fails. */ }
        label.textContent = `${image.naturalWidth} × ${image.naturalHeight} px · ${transparency} ${image.naturalWidth / image.naturalHeight < 2 ? 'A wider logo may read better in the header.' : 'Check the full mark at phone width.'}`;
      };
      image.addEventListener('load', update);
      image.addEventListener('error', update);
      if (image.complete) update();
    });
    form.addEventListener('input', event => {
      markUnsaved();
      const field = event.target;
      const error = field.name && form.querySelector(`[data-content-field-error="${field.name}"]`);
      if (error && field.validity.valid) { error.hidden = true; error.textContent = ''; field.removeAttribute('aria-invalid'); }
    });
    form.addEventListener('change', markUnsaved);
    const filmWarning = form.querySelector('[data-film-warning]');
    const checkFilm = () => { filmWarning.hidden = form.elements.film_choice.value === status.published.content.film_choice; };
    form.elements.film_choice.addEventListener('change', checkFilm);
    checkFilm();
    form.addEventListener('invalid', event => {
      if (inlineHelp(event.target.name || '')) event.preventDefault();
      const label = event.target.closest('label')?.firstChild?.textContent?.trim() || 'This field';
      const message = event.target.validity.tooLong
        ? `${label} is too long. Keep it within ${event.target.maxLength} characters.`
        : `${label} cannot be empty. Add text before saving the draft.`;
      const error = form.querySelector(`[data-content-field-error="${event.target.name}"]`);
      if (error) { error.textContent = message; error.hidden = false; event.target.setAttribute('aria-invalid', 'true'); event.target.scrollIntoView({ block: 'center', behavior: 'instant' }); }
      notice(message, 'error');
    }, true);
    form.addEventListener('paste', event => {
      const control = event.target;
      if (!control.matches('input[maxlength], textarea[maxlength]')) return;
      const pasted = event.clipboardData?.getData('text') || '';
      const nextLength = control.value.length - (control.selectionEnd - control.selectionStart) + pasted.length;
      if (nextLength <= control.maxLength) return;
      event.preventDefault();
      const label = control.closest('label')?.firstChild?.textContent?.trim() || 'This field';
      const message = `${label} allows at most ${control.maxLength} characters. Shorten the pasted text and try again.`;
      const error = form.querySelector(`[data-content-field-error="${control.name}"]`);
      if (error) { error.textContent = message; error.hidden = false; control.setAttribute('aria-invalid', 'true'); control.scrollIntoView({ block: 'center', behavior: 'instant' }); }
      notice(message, 'error');
    });
    root.querySelectorAll('a[href*="cms-preview=1"]').forEach(link => link.addEventListener('click', event => {
      if (status.draft.baseVersionId !== status.published.versionId || status.sources?.needsReview || !unsaved.hidden) {
        event.preventDefault();
        notice(status.draft.baseVersionId !== status.published.versionId
          ? 'Preview is stale because the live version changed. Discard the old draft and reload live words before previewing.'
          : status.sources?.needsReview
            ? 'Linked public information changed. Review and refresh it above, then reopen the private preview.'
          : 'Save your unsaved edits before opening a private preview.', 'error');
      }
    }));
    root.querySelector('[data-content-refresh-sources]')?.addEventListener('click', async event => {
      if (!unsaved.hidden) { notice('Save your current edits before refreshing linked information.', 'error'); return; }
      const button = event.currentTarget;
      button.disabled = true;
      const feedback = root.querySelector('.content-source-feedback');
      feedback.textContent = 'Checking the latest business, treatment and product information…';
      try {
        await api('/api/admin/content/refresh-sources', { method: 'POST', body: JSON.stringify({ revision: status.draft.revision, acknowledgeLinkedReview: true }) });
        status = await api('/api/admin/content'); render();
        notice('Linked information refreshed. Your saved words remain intact. Reopen the private previews before publishing a draft, or retry a reviewed restore.');
      } catch (error) {
        button.disabled = false;
        feedback.textContent = error.message || 'Linked information could not be refreshed. Reload this editor and try again.';
        notice(feedback.textContent, 'error');
        if (error.status === 409) { status = await api('/api/admin/content'); render(); }
      }
    });
    for (const key of imageFields) {
      const select = form.elements[key];
      select.addEventListener('change', () => {
        const alt = form.elements[`${key}_alt`];
        if (alt) alt.value = select.selectedOptions[0]?.dataset.alt || '';
        const preview = form.querySelector(`[data-home-media-preview="${key}"] img`);
        if (preview) preview.src = select.value;
        const logoPreview = form.querySelector(`[data-brand-media-preview="${key}"] img`);
        if (logoPreview) { logoPreview.hidden = false; logoPreview.dataset.brandFallback = select.value === '/assets/logo.png' ? '1' : '0'; logoPreview.src = select.value; }
        markUnsaved();
      });
    }
    const upload = root.querySelector('.content-media-upload');
    const list = root.querySelector('.content-media-list');
    const feedback = upload.querySelector('.content-media-feedback');
    const mediaSearch = root.querySelector('.content-media-search input');
    const filterMedia = () => {
      const query = mediaSearch.value.trim().toLocaleLowerCase();
      let visible = 0;
      root.querySelectorAll('.content-media-item').forEach(item => {
        item.hidden = !item.textContent.toLocaleLowerCase().includes(query);
        if (!item.hidden) visible++;
      });
      root.querySelector('.content-media-empty').hidden = !query || visible > 0;
    };
    mediaSearch.addEventListener('input', filterMedia);
    list.addEventListener('click', async event => {
      const button = event.target.closest('[data-media-delete]');
      if (!button) return;
      const image = media.find(item => item.id === Number(button.dataset.mediaDelete));
      if (!image) { feedback.textContent = 'That image is no longer listed. Reload the editor.'; return; }
      if (imageFields.some(key => form.elements[key].value === image.url)) {
        feedback.textContent = 'This image is selected in the editor. Choose another image before deleting it.';
        return;
      }
      if (!window.confirm(`Permanently delete unused image “${image.name}”?`)) return;
      button.disabled = true;
      feedback.textContent = 'Checking and deleting image…';
      try {
        await api(`/api/admin/media/${image.id}`, { method: 'DELETE' });
        media = media.filter(item => item.id !== image.id);
        button.closest('.content-media-item').remove();
        for (const key of imageFields) {
          [...form.elements[key].options].find(option => option.value === image.url)?.remove();
        }
        if (!media.length) list.innerHTML = '<p>No uploaded images yet. The built-in choices remain available.</p>';
        root.querySelector('.content-media-panel > .content-editor-meta').textContent = `${media.length} saved image${media.length === 1 ? '' : 's'}. Uploaded images remain available for earlier content versions.`;
        filterMedia();
        feedback.textContent = 'Unused image deleted. Space is available for another upload.';
      } catch (error) {
        button.disabled = false;
        feedback.textContent = error.message || 'The image could not be deleted.';
      }
    });
    upload.addEventListener('submit', async event => {
      event.preventDefault();
      const button = upload.querySelector('button[type=submit]');
      const file = upload.elements.image.files?.[0];
      button.disabled = true;
      feedback.textContent = 'Preparing and saving image…';
      try {
        const blob = await normalizedImage(file);
        const saved = await api('/api/admin/media', { method: 'POST', body: JSON.stringify({ name: file.name, alt: upload.elements.alt.value.trim(), mimeType: 'image/webp', dataBase64: await imageBase64(blob) }) });
        media = [saved, ...media];
        for (const key of imageFields) {
          if (key === 'treatment_hero_image') continue;
          const option = document.createElement('option');
          option.value = saved.url; option.textContent = `Uploaded: ${saved.name}`; option.dataset.alt = saved.alt;
          form.elements[key].append(option);
        }
        if (list.querySelector('p')) list.innerHTML = '';
        const item = document.createElement('article');
        item.className = 'content-media-item';
        item.innerHTML = `<img src="${escapeHtml(saved.url)}" alt=""><span><strong>${escapeHtml(saved.name)}</strong><small>${escapeHtml(saved.alt)}</small></span>`;
        addDeleteControl(item, saved);
        list.prepend(item);
        filterMedia();
        root.querySelector('.content-media-panel > .content-editor-meta').textContent = `${media.length} saved images. Uploaded images remain available for earlier content versions.`;
        upload.reset();
        feedback.textContent = 'Image saved. Choose it in a page image field, then save your draft.';
      } catch (error) { feedback.textContent = error.message || 'The image could not be saved.'; }
      finally { button.disabled = false; }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      saveFeedback.hidden = true;
      const content = Object.fromEntries(fields.map(([key]) => [key, String(new FormData(form).get(key) || '')]));
      try {
        await api('/api/admin/content/draft', { method: 'POST', body: JSON.stringify({ revision: status.draft.revision, content }) });
        status = await api('/api/admin/content'); render(); notice('Draft saved. Preview it before publishing.');
      } catch (error) {
        saveFeedback.textContent = error.status ? error.message || 'The draft could not be saved. Try again.'
          : 'The connection was lost, so Casa cannot tell whether the draft was saved. Your words are still on this page. Check the connection, then save again.';
        saveFeedback.hidden = false;
        saveFeedback.scrollIntoView({ block: 'nearest' });
        notice(saveFeedback.textContent, 'error');
      }
    });
    publish?.addEventListener('click', async () => {
      if (!unsaved.hidden) { notice('Save the draft before review.', 'error'); return; }
      const changedKeys = fields.map(([key]) => key).filter(key => String(status.draft.content[key] ?? '') !== String(status.published.content[key] ?? ''));
      const fieldReviews = {};
      const labelOf = key => fields.find(([item]) => item === key)[1];
      for (const key of changedKeys) {
        const claimType = root.querySelector(`[data-content-review-type="${key}"]`)?.value;
        const sourceNote = root.querySelector(`[data-content-review-source="${key}"]`)?.value.trim();
        if (!claimType || !sourceNote) { notice(`Choose a claim type and add a source or owner attestation for “${labelOf(key)}”.`, 'error'); root.querySelector(`[data-content-review-type="${key}"]`)?.focus(); return; }
        if (claimType !== 'EDITORIAL') { notice(`“${labelOf(key)}” contains a factual claim. Propose it in Treatment details for a separate review.`, 'error'); return; }
        const claimFreeAttested = root.querySelector(`[data-content-review-claim-free="${key}"]`)?.checked === true;
        if (!claimFreeAttested) { notice(`Confirm “${labelOf(key)}” contains no factual or treatment claim before publishing.`, 'error'); root.querySelector(`[data-content-review-claim-free="${key}"]`)?.focus(); return; }
        fieldReviews[key] = { claimType, sourceNote, claimFreeAttested };
        if (faqField(key)) {
          for (const part of ['factual', 'clinical', 'consistency', 'rights']) {
            if (root.querySelector(`[data-content-review-${part}="${key}"]`)?.checked !== true) { notice(`Complete ${part} review for “${labelOf(key)}”.`, 'error'); root.querySelector(`[data-content-review-${part}="${key}"]`)?.focus(); return; }
          }
          Object.assign(fieldReviews[key], { factualReviewed: true, clinicalReviewed: true, consistencyReviewed: true, rightsReviewed: true });
        }
      }
      const bridgeContextReviewed = !changedKeys.some(key => /^home_(quote|reviews|pricing)_/.test(key)) || root.querySelector('[data-content-bridge-reviewed]')?.checked === true;
      if (!bridgeContextReviewed) { notice('Check the complete Home reviews and pricing frames against current linked facts before publishing.', 'error'); root.querySelector('[data-content-bridge-reviewed]')?.focus(); return; }
      if (!window.confirm('Publish these reviewed ordinary editorial changes to the public website now?')) return;
      try {
        await api('/api/admin/content/publish', { method: 'POST', body: JSON.stringify({ revision: status.draft.revision, fieldReviews, bridgeContextReviewed }) });
        status = await api('/api/admin/content'); render(); notice(`Content version ${status.published.versionId} published. Open the public Home to check the reviewed wording.`);
        const feedback = root.querySelector('.content-review-feedback');
        if (feedback) { feedback.innerHTML = `Version ${status.published.versionId} is live. <a href="/" target="_blank" rel="noopener">View public Home ↗</a>`; feedback.scrollIntoView({ block: 'center', behavior: 'instant' }); }
      } catch (error) {
        if (error.status === 409 && error.code !== 'CONTENT_PREVIEW_REQUIRED') {
          notice(error.message, 'error');
          status = await api('/api/admin/content'); render();
          return;
        }
        // Nothing changed on the server, so the finished review stays filled in and the reason shows beside the button.
        const feedback = root.querySelector('.content-review-feedback');
        feedback.dataset.type = 'error';
        feedback.textContent = error.status ? error.message : 'The connection was lost, so Casa cannot tell whether this was published. Check the live website, then reload this page before trying again.';
      }
    });
    root.querySelector('[data-content-reset]').addEventListener('click', async () => {
      if (!window.confirm('Discard this draft and copy the current live words into the editor?')) return;
      try {
        await api('/api/admin/content/reset', { method: 'POST', body: JSON.stringify({ revision: status.draft.revision, acknowledgeDiscard: true }) });
        status = await api('/api/admin/content'); render(); notice('Draft reset to the live version.');
      } catch (error) { notice(error.message, 'error'); }
    });
    root.querySelectorAll('[data-content-rollback]').forEach(button => button.addEventListener('click', async () => {
      const versionId = Number(button.dataset.contentRollback);
      if (!window.confirm(`Restore version ${versionId}? This publishes it now and replaces your current draft.`)) return;
      const reason = window.prompt('Record why this older reviewed version is appropriate for the current website:');
      if (!reason?.trim()) { notice('A current reason is required before restore.', 'error'); return; }
      try {
        await api('/api/admin/content/rollback', { method: 'POST', body: JSON.stringify({ versionId, expectedPublishedVersionId: status.published.versionId, revision: status.draft.revision, acknowledgeDraftDiscard: true, reason: reason.trim() }) });
        status = await api('/api/admin/content'); render(); notice(`Version ${versionId} restored and published.`);
        const feedback = root.querySelector('.content-rollback-feedback');
        if (feedback) { feedback.textContent = `Version ${versionId} restored and published. Review the public Home to confirm current wording.`; feedback.hidden = false; feedback.scrollIntoView({ block: 'center', behavior: 'instant' }); }
      } catch (error) {
        let currentVersionLoaded = false;
        if (error.code === 'CONTENT_SOURCES_STALE' || error.code === 'CONTENT_CONFLICT') {
          try { status = await api('/api/admin/content'); render(); currentVersionLoaded = true; }
          catch { /* Preserve the original rollback error if status cannot reload. */ }
        }
        notice(error.message, 'error');
        const feedback = root.querySelector('.content-rollback-feedback');
        if (feedback) { feedback.textContent = error.code === 'CONTENT_SOURCES_STALE' ? error.message : error.code === 'CONTENT_CONFLICT' ? `${error.message} Restore was not applied. ${currentVersionLoaded ? 'The current live version is shown here; review it before trying again.' : 'Reload to review the current live version before trying again.'}` : `${error.message} Restore was not applied. Review current facts or propose a new draft.`; feedback.hidden = false; feedback.scrollIntoView({ block: 'center', behavior: 'instant' }); }
        if (error.code === 'CONTENT_SOURCES_STALE') {
          const warning = root.querySelector('.content-source-warning');
          warning?.setAttribute('tabindex', '-1');
          warning?.focus();
          warning?.scrollIntoView({ block: 'center', behavior: 'instant' });
        }
      }
    }));
  };
  render();
}
