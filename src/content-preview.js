import './content-preview.css';

async function readJson(path) {
  const response = await fetch(path, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Content request failed (${response.status})`);
  return (await response.json()).data;
}

export async function loadSiteContent() {
  const live = await readJson('/api/site-content');
  if (new URLSearchParams(location.search).get('cms-preview') !== '1') return live;
  try {
    const draft = await readJson('/api/admin/content/preview');
    return { ...live, ...draft.content, _contentPreview: 'draft', _contentRevision: draft.revision };
  } catch {
    return { ...live, _contentPreview: 'unavailable' };
  }
}

export function showContentPreviewStatus(content) {
  if (!content?._contentPreview) return;
  const banner = document.createElement('div');
  banner.className = `content-preview-banner ${content._contentPreview === 'draft' ? '' : 'content-preview-banner--error'}`;
  banner.setAttribute('role', 'status');
  banner.textContent = content._contentPreview === 'draft'
    ? `PRIVATE DRAFT PREVIEW · Revision ${content._contentRevision}. Visitors still see the published version.`
    : 'Draft preview is unavailable. This is the published website; sign in to the CMS to review your draft.';
  document.querySelector('.site-header')?.insertAdjacentElement('afterend', banner);
}
