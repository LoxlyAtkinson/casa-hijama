import './content-editor.css';
import { extendedContentFields } from '../shared/content-fields.mjs';

const originalFields = [
  ['home_hero_title', 'Home headline', 140, 'input'],
  ['home_hero_body', 'Home introduction', 400, 'textarea'],
  ['shop_intro', 'Shop introduction', 400, 'textarea'],
  ['team_title', 'People section title', 140, 'input'],
  ['team_body', 'People section introduction', 500, 'textarea'],
  ...[1, 2, 3, 4, 5].map(index => [`team_caption_${index}`, `People card ${index} caption`, 100, 'input']),
];
const fields = [...originalFields, ...extendedContentFields.map(field => [field.key, field.label, field.limit, field.kind, field.options])];
const imageFields = extendedContentFields.filter(field => field.options).map(field => field.key);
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

async function normalizedImage(file) {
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

async function imageBase64(blob) {
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(blob);
  });
  return String(url).split(',')[1];
}

function fieldMarkup([key, label, limit, kind, options], value, media = []) {
  const choices = kind === 'select' ? [...options, ...media.map(image => [image.url, `Uploaded: ${image.name}`, image.alt])] : [];
  const control = kind === 'textarea'
    ? `<textarea name="${key}" maxlength="${limit}" rows="3">${escapeHtml(value)}</textarea>`
    : kind === 'select'
      ? `<select name="${key}">${choices.map(([path, text, alt]) => `<option value="${escapeHtml(path)}" data-alt="${escapeHtml(alt || text)}" ${value === path ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select>`
    : `<input name="${key}" maxlength="${limit}" value="${escapeHtml(value)}">`;
  return `<label>${label}${control}</label>`;
}

function markup(status, media) {
  const { published, draft, history } = status;
  const changed = fields.filter(([key]) => String(draft.content[key] ?? '') !== String(published.content[key] ?? '')).length;
  const stale = draft.baseVersionId !== published.versionId;
  return `<section class="admin-page-heading"><div><span class="admin-kicker">WEBSITE EDITOR</span><h1>Content studio.</h1><p>Edit your public words, review a private draft, then publish when you are ready. Published content stays visible until you choose Publish.</p></div><span class="admin-status ${changed ? 'admin-status--pending' : 'admin-status--confirmed'}">${changed} UNPUBLISHED CHANGE${changed === 1 ? '' : 'S'}</span></section>
    <div class="content-editor-layout"><section class="admin-panel content-editor-main"><div class="admin-panel-heading"><span class="admin-kicker">CURRENT DRAFT · REVISION ${draft.revision}</span><h2>Words visitors will see</h2><p>Save your draft first. Preview opens the real website using your saved draft in a signed-in tab.</p></div>
    ${stale ? '<p class="content-editor-warning" role="alert">Published content changed after this draft began. Review the live version and discard the old draft before publishing.</p>' : ''}
    <form class="content-editor-form" data-content-action="save"><div class="content-editor-fields"><fieldset><legend>Home and shop</legend>${originalFields.slice(0, 3).map(field => fieldMarkup(field, draft.content[field[0]])).join('')}${extendedContentFields.filter(field => field.group === 'Home').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key], media)).join('')}</fieldset><fieldset><legend>Treatments</legend>${extendedContentFields.filter(field => field.group === 'Treatments').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key], media)).join('')}</fieldset><fieldset><legend>More information</legend>${extendedContentFields.filter(field => field.group === 'More information').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key])).join('')}</fieldset><fieldset><legend>Footer</legend>${extendedContentFields.filter(field => field.group === 'Footer').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key])).join('')}</fieldset><fieldset><legend>The people you talk to</legend>${originalFields.slice(3).map(field => fieldMarkup(field, draft.content[field[0]])).join('')}</fieldset></div>
    <div class="content-editor-actions"><button class="admin-primary" type="submit">Save draft <span aria-hidden="true">↗</span></button><a class="admin-outline" href="/?cms-preview=1" target="_blank" rel="noopener">Preview Home ↗</a><a class="admin-outline" href="/cupping-therapy?cms-preview=1" target="_blank" rel="noopener">Preview Treatments ↗</a><a class="admin-outline" href="/more-information?cms-preview=1" target="_blank" rel="noopener">Preview Information ↗</a><a class="admin-outline" href="/products?cms-preview=1" target="_blank" rel="noopener">Preview Shop ↗</a><button class="admin-outline" type="button" data-content-publish ${stale ? 'disabled' : ''}>Publish draft</button></div>
    <p class="content-editor-unsaved" role="status" hidden>Unsaved edits are on this page. Save draft before previewing or publishing.</p></form></section>
    <aside class="content-editor-side"><section class="admin-panel content-media-panel"><div class="admin-panel-heading"><span class="admin-kicker">IMAGE LIBRARY</span><h2>Images for your pages</h2><p>Upload a JPG, PNG or WebP. Casa converts it to a still WebP and removes camera metadata before saving it. Add a useful image description.</p></div><form class="content-media-upload"><label>Choose image<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required></label><label>Image description<input name="alt" maxlength="160" required placeholder="What the image shows"></label><button class="admin-outline" type="submit">Upload image</button><p class="content-media-feedback" role="status" aria-live="polite"></p></form><label class="content-media-search">Find saved image<input type="search" placeholder="Search name or description" aria-label="Search saved images"></label><div class="content-media-list" aria-label="Uploaded images">${media.map(image => `<article class="content-media-item"><img src="${escapeHtml(image.url)}" alt=""><span><strong>${escapeHtml(image.name)}</strong><small>${escapeHtml(image.alt)}</small></span></article>`).join('') || '<p>No uploaded images yet. The built-in choices remain available.</p>'}</div><p class="content-media-empty" role="status" hidden>No saved images match this search. Clear it to see the library.</p><p class="content-editor-meta">${media.length} saved image${media.length === 1 ? '' : 's'}. Uploaded images remain available for earlier content versions.</p></section><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">LIVE VERSION ${published.versionId}</span><h2>What is published</h2></div><p>The live site uses version ${published.versionId}. Your draft does not change it until you publish.</p><p class="content-editor-meta">Draft updated ${escapeHtml(dateLabel(draft.updatedAt))}</p><button class="admin-outline" type="button" data-content-reset>Discard draft and reload live words</button></section>
    <section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">VERSION HISTORY</span><h2>Restore an earlier version</h2></div><p>Restoring publishes a new version and replaces the current draft. Review before confirming.</p><ul class="content-version-list">${history.map(item => `<li><div><strong>Version ${item.id}</strong><small>${escapeHtml(item.reason.replaceAll('_', ' ').toLowerCase())} · ${escapeHtml(dateLabel(item.createdAt))} · ${escapeHtml(item.actor)}</small></div>${item.id !== published.versionId ? `<button class="admin-outline" type="button" data-content-rollback="${item.id}">Restore</button>` : '<span class="content-live-chip">LIVE</span>'}</li>`).join('')}</ul></section></aside></div>`;
}

export async function mountContentEditor(root, api, shell, notice) {
  let status = await api('/api/admin/content');
  let media = (await api('/api/admin/media')).images;
  const render = () => {
    shell(markup(status, media));
    const form = root.querySelector('.content-editor-form');
    const homeFields = form.querySelector('fieldset');
    homeFields.querySelector('legend').textContent = 'Home';
    const shopFields = document.createElement('fieldset');
    shopFields.innerHTML = `<legend>Shop</legend>${extendedContentFields.filter(field => field.group === 'Shop').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], status.draft.content[field.key], media)).join('')}`;
    const shopIntro = homeFields.querySelector('[name="shop_intro"]')?.closest('label');
    if (shopIntro) shopFields.insertBefore(shopIntro, shopFields.children[1]);
    homeFields.insertAdjacentElement('afterend', shopFields);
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
    const publish = root.querySelector('[data-content-publish]');
    const markUnsaved = () => { unsaved.hidden = false; publish.disabled = true; };
    form.addEventListener('input', markUnsaved);
    form.addEventListener('change', markUnsaved);
    for (const key of imageFields) {
      const select = form.elements[key];
      select.addEventListener('change', () => {
        form.elements[`${key}_alt`].value = select.selectedOptions[0]?.dataset.alt || '';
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
      const content = Object.fromEntries(fields.map(([key]) => [key, String(new FormData(form).get(key) || '')]));
      try {
        await api('/api/admin/content/draft', { method: 'POST', body: JSON.stringify({ revision: status.draft.revision, content }) });
        status = await api('/api/admin/content'); render(); notice('Draft saved. Preview it before publishing.');
      } catch (error) { notice(error.message, 'error'); }
    });
    publish.addEventListener('click', async () => {
      if (!window.confirm('Publish this saved draft to the public website now?')) return;
      try {
        await api('/api/admin/content/publish', { method: 'POST', body: JSON.stringify({ revision: status.draft.revision }) });
        status = await api('/api/admin/content'); render(); notice('Content published. The live website now uses this version.');
      } catch (error) { notice(error.message, 'error'); }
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
      try {
        await api('/api/admin/content/rollback', { method: 'POST', body: JSON.stringify({ versionId, expectedPublishedVersionId: status.published.versionId, revision: status.draft.revision, acknowledgeDraftDiscard: true }) });
        status = await api('/api/admin/content'); render(); notice(`Version ${versionId} restored and published.`);
      } catch (error) { notice(error.message, 'error'); }
    }));
  };
  render();
}
