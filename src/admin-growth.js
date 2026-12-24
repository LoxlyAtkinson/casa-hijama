import './admin-growth.css';

const statuses = {
  enquiries: ['NEW', 'CONTACTED', 'RESOLVED'],
  bookingRequests: ['REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED'],
  orderRequests: ['REQUESTED', 'CONFIRMED', 'AWAITING_PAYMENT', 'PAYMENT_REVIEW', 'PAID', 'FULFILLED', 'CANCELLED'],
  scheduledAppointments: ['REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED'],
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const sastMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit' }).format(new Date());
const monthLabel = value => new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' }).format(new Date(`${value}-15T12:00:00Z`));
const shifted = (value, amount) => {
  const [year, month] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + amount, 1));
  return date.toISOString().slice(0, 7);
};

function breakdown(metric, type) {
  const rows = metric.byCurrentStatus || {};
  const ordered = [...statuses[type], ...Object.keys(rows).filter(status => !statuses[type].includes(status)).sort()];
  return ordered.map(status => `<li><span>${esc(status.replaceAll('_', ' ').toLowerCase())}</span><strong>${Number(rows[status] || 0)}</strong></li>`).join('');
}

function metricCard(title, count, description, type, data) {
  return `<article class="admin-growth-card"><p class="admin-kicker">${esc(title)}</p><strong class="admin-growth-number">${Number(count || 0)}</strong><p>${esc(description)}</p><details><summary>Current status breakdown</summary><ul>${breakdown(data, type)}</ul></details></article>`;
}

function exportRows(data) {
  const rows = [['month_sast', 'measure', 'current_status', 'count']];
  const labels = { enquiries: 'enquiries_created', bookingRequests: 'booking_requests_created', orderRequests: 'order_requests_created', scheduledAppointments: 'appointments_scheduled' };
  for (const [key, label] of Object.entries(labels)) {
    rows.push([data.month, label, 'TOTAL', data[key].total]);
    for (const [status, count] of Object.entries(data[key].byCurrentStatus || {})) rows.push([data.month, label, status, count]);
  }
  rows.push(['', 'source', '', data.source], ['', 'timezone', '', data.timezone], ['', 'status_snapshot_at_utc', '', data.generatedAt]);
  const cell = value => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
  return rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export async function mountMonthlyGrowth(root, api, shell, month = sastMonth()) {
  let activeMonth = month;
  let sequence = 0;
  const render = async (nextMonth, focus = false) => {
    const ownSequence = ++sequence;
    activeMonth = nextMonth;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">LOCAL GROWTH</span><h1>Monthly view.</h1><p>First-party requests and appointments from your Casa records.</p></div></section><section class="admin-growth" aria-busy="true"><p role="status">Loading ${esc(monthLabel(nextMonth))}…</p></section>`);
    let data;
    try { data = await api(`/api/admin/monthly-growth?month=${encodeURIComponent(nextMonth)}`); }
    catch (error) {
      if (error.message === 'A newer admin view is loading.') return;
      if (ownSequence !== sequence) return;
      shell(`<section class="admin-page-heading"><div><span class="admin-kicker">LOCAL GROWTH</span><h1>Monthly view.</h1><p>First-party requests and appointments from your Casa records.</p></div></section><section class="admin-growth admin-panel" role="alert"><h2>Could not load this month.</h2><p>${esc(error.message)}</p><button type="button" class="admin-outline" data-growth-retry>Try again</button></section>`);
      root.querySelector('[data-growth-retry]')?.addEventListener('click', () => render(activeMonth, true), { once: true });
      return;
    }
    if (ownSequence !== sequence) return;
    shell(`<section class="admin-page-heading"><div><span class="admin-kicker">LOCAL GROWTH / CASA RECORDS</span><h1>Monthly view.</h1><p>What reached Casa this month, and where those requests stand now.</p></div></section><section class="admin-growth" aria-label="Monthly growth report"><div class="admin-growth-toolbar"><div><span class="admin-kicker">MONTH IN SOUTH AFRICA</span><h2>${esc(monthLabel(data.month))}</h2></div><div class="admin-growth-controls"><button type="button" class="admin-outline" data-growth-prev aria-label="Previous month" ${data.month === '2000-01' ? 'disabled' : ''}>←</button><label>Choose month<input type="month" data-growth-month value="${esc(data.month)}" min="2000-01" max="2100-12"></label><button type="button" class="admin-outline" data-growth-next aria-label="Next month" ${data.month === '2100-12' ? 'disabled' : ''}>→</button></div></div><div class="admin-growth-grid">${metricCard('Enquiries received', data.enquiries.total, 'Enquiry forms saved in this month.', 'enquiries', data.enquiries)}${metricCard('Booking requests', data.bookingRequests.total, 'Requests submitted in this month, whatever appointment date was chosen.', 'bookingRequests', data.bookingRequests)}${metricCard('Product order requests', data.orderRequests.total, 'Shop requests submitted in this month; this is not a sales total.', 'orderRequests', data.orderRequests)}</div><section class="admin-growth-scheduled"><div><span class="admin-kicker">A DIFFERENT DATE BASIS</span><h2>Appointments scheduled for ${esc(monthLabel(data.month))}</h2><p>This counts appointment dates in the selected month, even when the request was sent earlier. It is separate from booking requests above.</p></div><strong>${Number(data.scheduledAppointments.total || 0)}</strong><details><summary>Current status breakdown</summary><ul>${breakdown(data.scheduledAppointments, 'scheduledAppointments')}</ul></details></section><section class="admin-growth-method"><h2>How to read this report</h2><p>Source: ${esc(data.source)}. All months follow Africa/Johannesburg time. The status breakdown is each record’s <strong>current status as of ${esc(new Date(data.generatedAt).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' }))}</strong>, not a history of status changes. Cancelled and rejected records stay counted in the month they were submitted or scheduled.</p><p>These are operational counts, not Google traffic, search rankings, confirmed WhatsApp delivery, completed treatments or realised sales. A booking request still needs staff confirmation; an order request is not proof of payment.</p><button type="button" class="admin-outline" data-growth-export>Download aggregate CSV</button></section></section>`);
    const report = root.querySelector('.admin-growth');
    report.querySelector('[data-growth-prev]').addEventListener('click', () => render(shifted(activeMonth, -1), true));
    report.querySelector('[data-growth-next]').addEventListener('click', () => render(shifted(activeMonth, 1), true));
    report.querySelector('[data-growth-month]').addEventListener('change', event => {
      if (/^(20\d\d|2100)-(0[1-9]|1[0-2])$/.test(event.target.value)) render(event.target.value, true);
    });
    report.querySelector('[data-growth-export]').addEventListener('click', () => {
      const file = new Blob([exportRows(data)], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = `casa-monthly-growth-${data.month}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    if (focus) report.querySelector('[data-growth-month]')?.focus({ preventScroll: true });
  };
  await render(activeMonth);
}
