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
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const dateLabel = value => value ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' }) : '—';

function fieldMarkup([key, label, limit, kind, options], value) {
  const control = kind === 'textarea'
    ? `<textarea name="${key}" maxlength="${limit}" rows="3">${escapeHtml(value)}</textarea>`
    : kind === 'select'
      ? `<select name="${key}">${options.map(([path, text]) => `<option value="${escapeHtml(path)}" ${value === path ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select>`
    : `<input name="${key}" maxlength="${limit}" value="${escapeHtml(value)}">`;
  return `<label>${label}${control}</label>`;
}

function markup(status) {
  const { published, draft, history } = status;
  const changed = fields.filter(([key]) => String(draft.content[key] ?? '') !== String(published.content[key] ?? '')).length;
  const stale = draft.baseVersionId !== published.versionId;
  return `<section class="admin-page-heading"><div><span class="admin-kicker">WEBSITE EDITOR</span><h1>Content studio.</h1><p>Edit your public words, review a private draft, then publish when you are ready. Published content stays visible until you choose Publish.</p></div><span class="admin-status ${changed ? 'admin-status--pending' : 'admin-status--confirmed'}">${changed} UNPUBLISHED CHANGE${changed === 1 ? '' : 'S'}</span></section>
    <div class="content-editor-layout"><section class="admin-panel content-editor-main"><div class="admin-panel-heading"><span class="admin-kicker">CURRENT DRAFT · REVISION ${draft.revision}</span><h2>Words visitors will see</h2><p>Save your draft first. Preview opens the real website using your saved draft in a signed-in tab.</p></div>
    ${stale ? '<p class="content-editor-warning" role="alert">Published content changed after this draft began. Review the live version and discard the old draft before publishing.</p>' : ''}
    <form class="content-editor-form" data-content-action="save"><div class="content-editor-fields"><fieldset><legend>Home and shop</legend>${originalFields.slice(0, 3).map(field => fieldMarkup(field, draft.content[field[0]])).join('')}${extendedContentFields.filter(field => field.group === 'Home').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key])).join('')}</fieldset><fieldset><legend>Treatments</legend>${extendedContentFields.filter(field => field.group === 'Treatments').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key])).join('')}</fieldset><fieldset><legend>More information</legend>${extendedContentFields.filter(field => field.group === 'More information').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key])).join('')}</fieldset><fieldset><legend>Footer</legend>${extendedContentFields.filter(field => field.group === 'Footer').map(field => fieldMarkup([field.key, field.label, field.limit, field.kind, field.options], draft.content[field.key])).join('')}</fieldset><fieldset><legend>The people you talk to</legend>${originalFields.slice(3).map(field => fieldMarkup(field, draft.content[field[0]])).join('')}</fieldset></div>
    <div class="content-editor-actions"><button class="admin-primary" type="submit">Save draft <span aria-hidden="true">↗</span></button><a class="admin-outline" href="/?cms-preview=1" target="_blank" rel="noopener">Preview Home ↗</a><a class="admin-outline" href="/cupping-therapy?cms-preview=1" target="_blank" rel="noopener">Preview Treatments ↗</a><a class="admin-outline" href="/more-information?cms-preview=1" target="_blank" rel="noopener">Preview Information ↗</a><a class="admin-outline" href="/products?cms-preview=1" target="_blank" rel="noopener">Preview Shop ↗</a><button class="admin-outline" type="button" data-content-publish ${stale ? 'disabled' : ''}>Publish draft</button></div>
    <p class="content-editor-unsaved" role="status" hidden>Unsaved edits are on this page. Save draft before previewing or publishing.</p></form></section>
    <aside class="content-editor-side"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">LIVE VERSION ${published.versionId}</span><h2>What is published</h2></div><p>The live site uses version ${published.versionId}. Your draft does not change it until you publish.</p><p class="content-editor-meta">Draft updated ${escapeHtml(dateLabel(draft.updatedAt))}</p><button class="admin-outline" type="button" data-content-reset>Discard draft and reload live words</button></section>
    <section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">VERSION HISTORY</span><h2>Restore an earlier version</h2></div><p>Restoring publishes a new version and replaces the current draft. Review before confirming.</p><ul class="content-version-list">${history.map(item => `<li><div><strong>Version ${item.id}</strong><small>${escapeHtml(item.reason.replaceAll('_', ' ').toLowerCase())} · ${escapeHtml(dateLabel(item.createdAt))} · ${escapeHtml(item.actor)}</small></div>${item.id !== published.versionId ? `<button class="admin-outline" type="button" data-content-rollback="${item.id}">Restore</button>` : '<span class="content-live-chip">LIVE</span>'}</li>`).join('')}</ul></section></aside></div>`;
}

export async function mountContentEditor(root, api, shell, notice) {
  let status = await api('/api/admin/content');
  const render = () => {
    shell(markup(status));
    const form = root.querySelector('.content-editor-form');
    const unsaved = root.querySelector('.content-editor-unsaved');
    const publish = root.querySelector('[data-content-publish]');
    const markUnsaved = () => { unsaved.hidden = false; publish.disabled = true; };
    form.addEventListener('input', markUnsaved);
    form.addEventListener('change', markUnsaved);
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
