const johannesburgTime = value => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value || 'Not set')
    : parsed.toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'medium' });
};

const readableText = (label, value) => {
  if (!value) return 'Not set';
  if (label === 'Offer deadline') return johannesburgTime(value);
  if (label === 'Tax rate' && Number.isFinite(Number(value))) return `${Number(value) / 100}%`;
  if (label === 'Tax treatment') return String(value).replace(/^./, letter => letter.toUpperCase());
  if (label === 'Fulfilment method') return String(value).replace(/^./, letter => letter.toUpperCase());
  return String(value);
};

export function quoteChangeLines(summary, money) {
  if (!summary || !Array.isArray(summary.changes)) return [];
  return summary.changes.flatMap(change => {
    const label = String(change.label || 'Offer detail');
    if (change.kind === 'item') {
      const format = item => `${Number(item.quantity) || 0} × ${money(item.unitPriceCents)}`;
      if (!change.previous && change.current) return [`Added ${label}: ${format(change.current)}.`];
      if (change.previous && !change.current) return [`Removed ${label}: ${format(change.previous)}.`];
      if (change.previous && change.current) return [`${label}: ${format(change.previous)} → ${format(change.current)}.`];
    }
    if (change.kind === 'money') return [`${label}: ${money(change.previousCents)} → ${money(change.currentCents)}.`];
    if (change.kind === 'text') return [`${label}: ${readableText(label, change.previous)} → ${readableText(label, change.current)}.`];
    return [];
  });
}
