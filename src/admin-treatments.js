import './admin-treatments.css';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
const price = cents => cents === null ? 'Price on request' : `R${(cents / 100).toLocaleString('en-ZA', { minimumFractionDigits: cents % 100 ? 2 : 0 })}`;
const blank = { id: null, name: '', durationMinutes: 60, bufferMinutes: 60, priceCents: null, therapistIds: [], offered: true };

export async function mountTreatments(root, api, shell) {
  let data = await api('/api/admin/treatments');

  const fields = item => `<label class="treatment-name">Treatment name<input name="name" value="${escapeHtml(item.name)}" maxlength="140" required></label>
    <div class="treatment-row"><label>Session length (minutes)<input name="durationMinutes" type="number" min="15" max="240" step="15" value="${item.durationMinutes}" required></label><label>Gap after session (minutes)<input name="bufferMinutes" type="number" min="0" max="180" step="15" value="${item.bufferMinutes}" required></label></div>
    <label>Price in rand<input name="price" type="number" min="1" step="0.01" inputmode="decimal" value="${item.priceCents === null ? '' : item.priceCents / 100}" placeholder="Leave empty to show “Price on request”"></label>
    <fieldset class="treatment-therapists"><legend>Who gives it</legend>${data.therapists.map(person => `<label><input type="checkbox" name="therapist" value="${Number(person.id)}" ${item.therapistIds.includes(person.id) ? 'checked' : ''}> ${escapeHtml(person.name)}</label>`).join('')}</fieldset>`;
  const summary = item => [`${item.durationMinutes} min`, price(item.priceCents), data.therapists.filter(person => item.therapistIds.includes(person.id)).map(person => person.name).join(' and ') || 'No therapist'].map(escapeHtml).join(' · ');
  const card = item => `<li><details class="treatment" data-treatment="${item.id}"><summary><span><strong>${escapeHtml(item.name)}</strong><small>${summary(item)}</small></span><span class="treatment-edit">Edit</span></summary>
    <form data-id="${item.id}">${fields(item)}<p class="treatment-feedback" role="alert" hidden></p><div class="treatment-actions"><button class="admin-primary" type="submit">${item.offered ? 'Save changes' : 'Save and put on the website'}</button>${item.offered ? '<button class="treatment-remove" type="button" data-remove>Remove from the website</button>' : ''}</div></form></details></li>`;

  function draw(message = '') {
    const offered = data.treatments.filter(item => item.offered);
    const removed = data.treatments.filter(item => !item.offered);
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">CARE</span><h1>Treatments.</h1><p>What visitors can read about and book. Changes show on the website straight away.</p></div></section>
      <p class="treatments-status" role="status" tabindex="-1" ${message ? '' : 'hidden'}>${escapeHtml(message)}</p>
      <div class="admin-treatments"><details class="treatment treatment--new"><summary><strong>+ Add a treatment</strong></summary><form>${fields(blank)}<p class="treatment-feedback" role="alert" hidden></p><div class="treatment-actions"><button class="admin-primary" type="submit">Add to the website</button></div></form></details>
      <h2>On the website</h2>${offered.length ? `<ul>${offered.map(card).join('')}</ul>` : '<p>No treatments are on the website.</p>'}
      ${removed.length ? `<h2>Removed</h2><ul>${removed.map(card).join('')}</ul>` : ''}</div>`);
    if (message) root.querySelector('.treatments-status').focus();
    root.querySelectorAll('.treatment form').forEach(form => form.addEventListener('submit', event => { event.preventDefault(); void save(form); }));
    root.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => void remove(button)));
  }

  async function run(form, button, busy, request, done) {
    const feedback = form.querySelector('.treatment-feedback');
    const label = button.textContent;
    form.inert = true;
    button.textContent = busy;
    try { data = await request(); }
    catch (error) {
      form.inert = false;
      button.textContent = label;
      feedback.textContent = error instanceof TypeError ? 'Casa cannot tell whether this was saved. Check your connection, then reload this page.' : error.message;
      feedback.hidden = false;
      feedback.scrollIntoView({ block: 'nearest' });
      return;
    }
    draw(done);
  }

  function save(form) {
    const values = new FormData(form);
    const name = String(values.get('name')).trim();
    const typed = String(values.get('price')).trim();
    const therapistIds = values.getAll('therapist').map(Number);
    if (!therapistIds.length) {
      const feedback = form.querySelector('.treatment-feedback');
      feedback.textContent = 'Choose at least one therapist who gives this treatment.';
      feedback.hidden = false;
      form.querySelector('[name="therapist"]')?.focus();
      return undefined;
    }
    const body = JSON.stringify({ name, durationMinutes: Number(values.get('durationMinutes')), bufferMinutes: Number(values.get('bufferMinutes')),
      priceCents: typed ? Math.round(Number(typed) * 100) : null, therapistIds });
    const id = form.dataset.id;
    return run(form, form.querySelector('[type="submit"]'), 'Saving…', () => api(`/api/admin/treatments${id ? `/${id}` : ''}`, { method: id ? 'PATCH' : 'POST', body }), `${name} is saved and on the website.`);
  }

  function remove(button) {
    const form = button.closest('form');
    const item = data.treatments.find(row => String(row.id) === form.dataset.id);
    if (!window.confirm(`Remove “${item.name}” from the website? Visitors can no longer book it. You can put it back at any time.`)) return undefined;
    return run(form, button, 'Removing…', () => api(`/api/admin/treatments/${item.id}`, { method: 'DELETE' }), `${item.name} is off the website. It is under Removed if you want it back.`);
  }

  draw();
}
