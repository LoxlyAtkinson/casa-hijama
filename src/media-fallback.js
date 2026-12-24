const probes = [];

// Shows a photo that is added to the page after it loads, once the visitor comes near it.
export function showWhenNear(element) {
  if (!('IntersectionObserver' in window)) { element.classList.add('media-approaching'); return; }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    element.classList.add('media-approaching');
    observer.disconnect();
  }, { rootMargin: '500px 0px' });
  observer.observe(element);
}

export function initHomeMediaFallback(base = '/') {
  const media = [
    ['.treatment-art.art-wet', null, null],
    ['.treatment-art.art-dry', 'treatment-dry', 'media-dry-webp-failed'],
    ['.treatment-art.art-massage', 'treatment-massage', 'media-massage-webp-failed'],
    ['.team-section', 'team-portraits-illustrative', 'media-team-webp-failed'],
  ];
  const start = (element, name, failureClass) => {
    const frames = element.matches('.team-section') ? element.querySelectorAll('.team-orbit-portrait') : [element];
    frames.forEach(frame => frame.classList.add('media-approaching'));
    if (!name) return;
    const probe = new Image();
    probe.onerror = () => document.documentElement.classList.add(failureClass);
    probe.src = `${base}assets/${name}.webp`;
    probes.push(probe);
  };
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const [name, failureClass] = entry.target._casaMedia;
      start(entry.target, name, failureClass);
      observer.unobserve(entry.target);
    }
  }, { rootMargin: '500px 0px' }) : null;
  for (const [selector, name, failureClass] of media) {
    const element = document.querySelector(selector);
    if (!element) continue;
    if (observer) { element._casaMedia = [name, failureClass]; observer.observe(element); }
    else start(element, name, failureClass);
  }
}
