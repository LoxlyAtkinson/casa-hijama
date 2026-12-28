import './admin-product-guidance.css';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// A separate editor deliberately keeps product facts and recommendation approval in different saves.
export async function mountProductGuidance(panel, product, api) {
  if (!panel || !product?.id) return;
  const host = document.createElement('section');
  host.className = 'admin-guidance';
  host.setAttribute('aria-label', 'Shopping guidance');
  host.innerHTML = '<h3>Shopping guidance</h3><p>Choose a non-clinical shopping need, then approve only Casa-confirmed product wording. Product and need wording changes require another review.</p><p role="status">Loading saved guidance…</p>';
  panel.append(host);
  let saved;
  let draft;
  let mustCheckSaved = false;
  const status = message => { const target = host.querySelector('.admin-guidance-status'); if (target) target.textContent = message; };
  const capture = () => [...host.querySelectorAll('[data-guidance-row]')].map(row => ({
    intentId: Number(row.dataset.intentId), explanation: row.querySelector('textarea').value.trim(),
    sortOrder: 0, approve: row.querySelector('input[type="checkbox"]').checked,
  })).filter(row => row.explanation || row.approve);
  const draw = () => {
    if (!host.isConnected) return;
    const matches = new Map((draft || saved.matches).map(item => [Number(item.intentId), item]));
    const intents = saved.intents;
    host.innerHTML = `<h3>Shopping guidance</h3><p class="admin-guidance-intro">Create a shopping need, then explain why this product belongs there. Guidance is separate from Save product. Only approved, current wording on an available product appears in Shop.</p>
      <details class="admin-guidance-manager"><summary>Manage shopping needs</summary><div class="admin-guidance-manager-body">
      ${intents.map(item => `<form data-guidance-intent="${item.id}" data-revision="${item.revision}" data-slug="${esc(item.slug)}"><label>Label<input name="label" maxlength="80" required value="${esc(item.label)}"></label><label>Introduction<input name="intro" maxlength="240" value="${esc(item.intro)}"></label><label>Order<input name="sortOrder" type="number" value="${item.sortOrder}"></label><label class="admin-guidance-check"><input name="active" type="checkbox" ${item.active ? 'checked' : ''}> Visible choice</label><button type="submit" class="admin-outline">Save need</button></form>`).join('')}
      <form data-guidance-intent="new"><h4>Add a shopping need</h4><label>Identifier<input name="slug" required pattern="[a-z][a-z0-9-]{1,39}" placeholder="e.g. body-care"></label><label>Label<input name="label" maxlength="80" required placeholder="e.g. Body care"></label><label>Introduction<input name="intro" maxlength="240"></label><label>Order<input name="sortOrder" type="number" value="0"></label><label class="admin-guidance-check"><input name="active" type="checkbox"> Visible choice</label><button type="submit" class="admin-outline">Add need</button></form></div></details>
      ${intents.length ? `<form class="admin-guidance-form"><p class="admin-guidance-revision">Saved revision ${saved.revision}. Choose a need, write a plain explanation, and check Approve only after checking Casa's facts.</p>${saved.publicEligible ? '' : '<p class="admin-guidance-eligibility">This product is not currently shown in Shop by need. Check its visibility, available stock, price and pack photo.</p>'}${intents.map(item => {
        const match = matches.get(item.id);
        return `<div class="admin-guidance-row" data-guidance-row data-intent-id="${item.id}"><label><strong>${esc(item.label)}</strong><span>${esc(item.intro || 'Optional shopping choice')}</span><textarea maxlength="240" rows="2" placeholder="Why this product fits this shopping choice">${esc(match?.explanation || '')}</textarea></label><label class="admin-guidance-check"><input type="checkbox" ${match?.approve ?? match?.approved ? 'checked' : ''} ${item.active ? '' : 'disabled'}> Approve this explanation</label>${match?.needsReview ? '<small>Needs review after product or need wording changed.</small>' : match?.approved ? '<small>Approved wording is current.</small>' : '<small>Draft: not shown in Shop.</small>'}</div>`;
      }).join('')}<button type="submit" class="admin-primary" ${mustCheckSaved ? 'disabled' : ''}>Save guidance</button><button type="button" class="admin-outline" data-guidance-check>Check saved version</button></form>` : '<p class="admin-guidance-empty">No shopping needs yet. Add one above. Shop continues to show the ordinary collection.</p>'}<p class="admin-guidance-status" role="status" aria-live="polite"></p>`;
    host.querySelectorAll('[data-guidance-intent]').forEach(form => form.addEventListener('submit', saveIntent));
    host.querySelector('.admin-guidance-form')?.addEventListener('submit', saveGuidance);
    host.querySelector('.admin-guidance-form')?.addEventListener('input', event => {
      const row = event.target.closest('[data-guidance-row]');
      if (row) row.querySelector('small').textContent = 'Unsaved draft — Shop still shows the saved wording.';
    });
    host.querySelector('[data-guidance-check]')?.addEventListener('click', checkSaved);
  };
  async function refresh() {
    saved = await api(`/api/admin/products/${product.id}/guidance`);
    draw();
  }
  async function checkSaved() {
    draft = capture();
    try {
      const current = await api(`/api/admin/products/${product.id}/guidance`);
      if (!host.isConnected) return;
      saved = current;
      mustCheckSaved = false;
      draw();
      status(`Saved revision ${current.revision} loaded. Your draft is retained. Compare it with the saved version before deliberately saving again.`);
    } catch (error) { status(`Could not check the saved version. Your draft is retained. ${error.message}`); }
  }
  async function saveGuidance(event) {
    event.preventDefault();
    draft = capture();
    const button = event.currentTarget.querySelector('[type="submit"]'); button.disabled = true;
    try {
      const result = await api(`/api/admin/products/${product.id}/guidance`, { method: 'PUT', body: JSON.stringify({ expectedRevision: saved.revision, matches: draft }) });
      if (!host.isConnected) return;
      draft = null;
      mustCheckSaved = false;
      await refresh();
      status(`Guidance saved as revision ${result.revision}. Review the public Shop for eligible approved wording.`);
    } catch (error) {
      if (!host.isConnected) return;
      mustCheckSaved = error.status !== 400 && error.status !== 403;
      button.disabled = mustCheckSaved;
      status(error.status === 409 ? 'Another edit was saved first. Your draft is retained. Choose Check saved version, compare, then save deliberately.' : error.status === 400 ? `Correct this guidance and save again. ${error.message}` : error.status === 403 ? `Access was refused. Your draft remains in this tab. ${error.message}` : 'Save may be uncertain. Your draft is retained. Choose Check saved version before retrying. The connection did not return a confirmed result.');
    } finally { if (button.isConnected) button.disabled = mustCheckSaved; }
  }
  async function saveIntent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const isNew = form.dataset.guidanceIntent === 'new';
    const values = new FormData(form);
    const payload = { slug: isNew ? String(values.get('slug')).trim() : form.dataset.slug,
      label: String(values.get('label')).trim(), intro: String(values.get('intro')).trim(),
      sortOrder: Number(values.get('sortOrder')), active: values.has('active'),
      ...(isNew ? {} : { expectedRevision: Number(form.dataset.revision) }) };
    const button = form.querySelector('[type="submit"]'); button.disabled = true;
    try {
      draft = host.querySelector('.admin-guidance-form') ? capture() : null;
      await api(isNew ? '/api/admin/shopping-intents' : `/api/admin/shopping-intents/${form.dataset.guidanceIntent}`,
        { method: isNew ? 'POST' : 'PATCH', body: JSON.stringify(payload) });
      if (!host.isConnected) return;
      await refresh();
      host.querySelector('.admin-guidance-manager').open = true;
      status('Shopping need saved. Check product explanations before approving them.');
    } catch (error) {
      if (!host.isConnected) return;
      status(error.status === 409 ? 'Shopping need changed elsewhere. Your inputs remain here. Reload this product to compare before saving again.' : `Shopping need was not confirmed as saved. Your inputs remain here. ${error.message}`);
    } finally { if (button.isConnected) button.disabled = false; }
  }
  try { await refresh(); }
  catch (error) { if (host.isConnected) host.innerHTML = `<h3>Shopping guidance</h3><p role="alert">Could not load saved guidance. Reload Products before editing. ${esc(error.message)}</p>`; }
}
