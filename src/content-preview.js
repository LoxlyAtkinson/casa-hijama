import './content-preview.css';

async function readJson(path) {
  const response = await fetch(path, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Content request failed (${response.status})`);
  return (await response.json()).data;
}

export async function loadSiteContent() {
  let live;
  try { live = await readJson('/api/site-content'); }
  catch { return { _contentFallback: 'defaults' }; }
  if (new URLSearchParams(location.search).get('cms-preview') !== '1') return live;
  try {
    const status = await readJson('/api/admin/content');
    if (status.draft.baseVersionId !== status.published.versionId) {
      return { ...live, _contentPreview: 'stale' };
    }
    if (status.sources?.needsReview || !status.sources?.reviewed) {
      return { ...live, _contentPreview: 'linked-stale', _contentSourceChanges: status.sources?.changed || [] };
    }
    const observed = await readJson('/api/admin/content/preview');
    return { ...live, ...observed.content, _contentPreview: 'draft', _contentRevision: observed.revision,
      _contentVersion: observed.publishedVersionId, _contentSources: observed.sources, _contentEditorRoute: observed.editorRoute };
  } catch {
    return { ...live, _contentPreview: 'unavailable' };
  }
}

export function showContentPreviewStatus(content) {
  if (!content?._contentPreview && !content?._contentFallback) return;
  const banner = document.createElement('div');
  banner.className = `content-preview-banner ${content._contentPreview === 'draft' ? '' : 'content-preview-banner--error'}`;
  banner.setAttribute('role', 'status');
  const names = { businessProfile: 'business profile', serviceFacts: 'treatment facts', catalogue: 'product catalogue' };
  const short = version => String(version ?? 'unknown').slice(0, 12);
  const sources = content._contentSources;
  const message = content._contentPreview === 'draft'
    ? `PRIVATE DRAFT PREVIEW · Content revision ${content._contentRevision} over live version ${content._contentVersion}. Linked public information reviewed ${new Date(sources.reviewed.observedAt).toLocaleString('en-ZA')}; checked ${new Date(sources.current.observedAt).toLocaleString('en-ZA')}. Business profile ${short(sources.current.businessProfile.version)} · Treatment facts ${short(sources.current.serviceFacts.version)} · Product catalogue ${short(sources.current.catalogue.version)}. These linked sources are current, not frozen with the draft; inventory remains live. Visitors still see published copy.`
    : content._contentPreview === 'stale'
      ? 'This draft preview is stale because the published version changed. The live website is shown. Return to Website content and reload live words before previewing.'
      : content._contentPreview === 'linked-stale'
        ? `Linked public information changed${content._contentSourceChanges?.length ? ` (${content._contentSourceChanges.map(key => names[key] || key).join(', ')})` : ''}. The live website is shown. Return to Website content, review and refresh linked information, then reopen this private preview.`
      : content._contentFallback === 'cached'
        ? 'Showing the last published content loaded in this browser. Reload to retry the current website content.'
        : content._contentFallback === 'defaults'
          ? 'Current website content could not be loaded. Built-in page copy is shown; reload to try again.'
        : 'Draft preview is unavailable. This is the published website; sign in to the CMS to review your draft.';
  if (content._contentPreview === 'draft') {
    const details = document.createElement('details');
    details.className = 'content-preview-details';
    const summary = document.createElement('summary');
    summary.textContent = 'Linked source versions';
    const explanation = document.createElement('p');
    explanation.textContent = message;
    details.append(summary, explanation);
    const identity = document.createElement('strong');
    identity.className = 'content-preview-identity';
    identity.textContent = `PRIVATE DRAFT PREVIEW · r${content._contentRevision}`;
    const sourceState = document.createElement('span');
    sourceState.className = 'content-preview-source-state';
    sourceState.textContent = 'Linked facts current';
    const returnLink = document.createElement('a');
    returnLink.className = 'content-preview-return';
    returnLink.href = content._contentEditorRoute || '/admin?content=1';
    returnLink.textContent = 'Return to editor ↗';
    banner.dataset.previewState = 'current';
    banner.append(identity, sourceState, returnLink, details);
    const checkCurrent = async () => {
      try {
        const status = await readJson('/api/admin/content');
        const changed = status.draft.revision !== content._contentRevision
          || status.published.versionId !== content._contentVersion
          || status.sources?.needsReview
          || ['businessProfile', 'serviceFacts', 'catalogue'].some(key => status.sources?.current?.[key]?.version !== sources.current?.[key]?.version);
        banner.dataset.previewState = changed ? 'stale' : 'current';
        banner.classList.toggle('content-preview-banner--error', changed);
        identity.textContent = changed ? `PREVIEW STALE · was r${content._contentRevision}` : `PRIVATE DRAFT PREVIEW · r${content._contentRevision}`;
        sourceState.textContent = changed ? 'Draft or linked facts changed. Return to Website content, review latest linked facts, then reopen this private preview before publishing.' : 'Linked facts current';
        if (changed) explanation.textContent = 'This page shows an older private preview. Return to Website content, review the latest linked facts, then reopen this private preview before publishing.';
      } catch {
        banner.dataset.previewState = 'unavailable';
        banner.classList.add('content-preview-banner--error');
        sourceState.textContent = 'Preview status unavailable · return to editor';
      }
    };
    window.addEventListener('focus', checkCurrent);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkCurrent(); });
    window.setInterval(() => { if (!document.hidden) void checkCurrent(); }, 15000);
  } else {
    banner.textContent = message;
    if (content._contentPreview === 'stale' || content._contentPreview === 'linked-stale') {
      const returnLink = document.createElement('a');
      returnLink.className = 'content-preview-return';
      returnLink.href = '/admin?content=1';
      returnLink.textContent = 'Return to editor ↗';
      banner.append(document.createTextNode(' '), returnLink);
    }
  }
  document.querySelector('.site-header')?.insertAdjacentElement('afterend', banner);
}
