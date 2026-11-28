import './admin-operations.css';

const date = value => value ? new Date(value).toLocaleString('en-ZA', {
  timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short',
}) : 'Time unavailable';

export function operationsPage() {
  return `<section class="admin-page-heading"><div><span class="admin-kicker">SUPER ADMIN / OPERATIONS</span><h1>Records and activity.</h1><p>Review changes to your CMS and export the business records you own.</p></div></section>
  <div class="admin-ops-grid"><section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">RECENT ACTIVITY</span><h2>Who changed what</h2><p>Recent administrator actions, newest first. Customer details are not copied into this log.</p></div><p class="admin-ops-feedback" role="status" aria-live="polite">Loading activity…</p><ol class="admin-ops-list"></ol><button class="admin-outline admin-ops-more" type="button" hidden>Load earlier activity</button></section>
  <section class="admin-panel"><div class="admin-panel-heading"><span class="admin-kicker">DATA PORTABILITY</span><h2>Export Casa records</h2><p>Download products, orders, appointments, enquiries, check-ins, settings and activity as one JSON file. This file includes private client data.</p></div><form class="admin-ops-export"><label class="admin-ops-consent"><input type="checkbox" name="acknowledge" required><span>I understand this export contains private client information and will store it securely.</span></label><button class="admin-primary" type="submit">Download business data <span aria-hidden="true">↗</span></button><p class="admin-ops-export-feedback" role="status" aria-live="polite"></p></form><p class="admin-ops-caveat">This is a data export, not a restorable database backup. Password hashes and sign-in sessions are excluded.</p></section></div>`;
}

export function mountOperations(root, csrfToken) {
  const list = root.querySelector('.admin-ops-list');
  const feedback = root.querySelector('.admin-ops-feedback');
  const more = root.querySelector('.admin-ops-more');
  const form = root.querySelector('.admin-ops-export');
  if (!list || !form) return;
  window.scrollTo({ top: 0, behavior: 'instant' });
  let beforeId = null;
  let loading = false;
  async function load() {
    if (loading) return;
    loading = true;
    more.disabled = true;
    feedback.textContent = 'Loading activity…';
    try {
      const url = `/api/admin/audit${beforeId ? `?beforeId=${encodeURIComponent(beforeId)}` : ''}`;
      const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || 'Activity could not be loaded.');
      for (const event of body.data?.events || []) {
        const item = document.createElement('li');
        item.className = 'admin-ops-event';
        const title = document.createElement('strong');
        title.textContent = `${event.action.replaceAll('_', ' ').toLowerCase()} · ${event.subjectType.replaceAll('_', ' ').toLowerCase()}${event.subjectId ? ` #${event.subjectId}` : ''}`;
        const meta = document.createElement('span');
        meta.textContent = `${event.actorEmail} · ${date(event.createdAt)}`;
        item.append(title, meta);
        list.append(item);
      }
      beforeId = body.data?.nextBeforeId || null;
      more.hidden = !beforeId;
      more.textContent = 'Load earlier activity';
      feedback.textContent = list.children.length ? `${list.children.length} recorded action${list.children.length === 1 ? '' : 's'} shown.` : 'No recorded actions yet.';
    } catch (error) {
      feedback.textContent = `${error.message} Try again.`;
      more.hidden = false;
      more.textContent = list.children.length ? 'Retry loading earlier activity' : 'Retry loading activity';
    } finally { loading = false; more.disabled = false; }
  }
  more.addEventListener('click', load);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const status = form.querySelector('.admin-ops-export-feedback');
    const button = form.querySelector('button[type=submit]');
    if (!form.reportValidity() || button.disabled) return;
    button.disabled = true;
    status.textContent = 'Preparing your private download…';
    try {
      const response = await fetch('/api/admin/export', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({ confirmSensitive: true }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error?.message || 'The export could not be prepared.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `casa-business-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      status.textContent = 'Download started. Keep this file private.';
      form.elements.acknowledge.checked = false;
    } catch (error) { status.textContent = `${error.message} Try again.`; }
    finally { button.disabled = false; }
  });
  void load();
}
