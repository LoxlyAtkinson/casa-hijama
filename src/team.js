import './team.css';

const moments = [
  'First question',
  'Find your fit',
  'Private welcome',
  'Your treatment',
  'Follow-up',
];

const positions = [
  ['0deg', '0deg', '0%'],
  ['72deg', '-72deg', '25%'],
  ['144deg', '-144deg', '50%'],
  ['216deg', '-216deg', '75%'],
  ['288deg', '-288deg', '100%'],
];

export function teamSection() {
  const cards = moments.map((moment, index) => {
    const [angle, counter, position] = positions[index];
    return `<div class="team-orbit-slot" style="--angle:${angle};--counter:${counter}"><figure class="team-orbit-card" tabindex="0" aria-label="${moment}. Illustrative portrait, not a Casa Hijama staff photograph."><span class="team-orbit-portrait" style="--portrait-position:${position}" aria-hidden="true"></span><figcaption><small>0${index + 1}</small><span data-site-content="team_caption_${index + 1}">${moment}</span></figcaption></figure></div>`;
  }).join('');
  const legend = moments.map((moment, index) => `<li><small>0${index + 1}</small><span data-team-legend="${index + 1}">${moment}</span></li>`).join('');
  return `<section class="team-section section-pad" id="people" aria-labelledby="team-heading"><div class="wrap team-layout"><div class="team-copy"><span class="eyebrow">PERSONAL FROM THE FIRST HELLO</span><h2 id="team-heading" data-site-content="team_title">The people<br><em>you talk to.</em></h2><p data-site-content="team_body">From your first question to the time you visit, a real conversation helps you feel at ease. Casa Hijama will help you choose a treatment and confirm the details with you.</p><a class="underline-link" href="#book">Start a conversation <span aria-hidden="true">↗</span></a><p class="team-portrait-note">Portraits are illustrative. Ask us about the therapists available for your visit.</p></div><div class="team-orbit" aria-label="Five moments in your Casa Hijama care journey"><div class="team-orbit-path" aria-hidden="true"></div><div class="team-orbit-ring">${cards}</div><div class="team-orbit-center" aria-hidden="true"><span>CASA HIJAMA</span><strong>Care begins<br>with a conversation.</strong><i>✳</i></div></div><ol class="team-moment-list" aria-label="Five moments in your care journey">${legend}</ol></div></section>`;
}

export function initTeamSection() {
  const section = document.querySelector('.team-section');
  if (!section) return;
  const syncLegend = () => {
    section.querySelectorAll('[data-team-legend]').forEach((item, index) => {
      const caption = section.querySelector(`[data-site-content="team_caption_${index + 1}"]`);
      if (caption) item.textContent = caption.textContent;
    });
  };
  syncLegend();
  const captions = section.querySelectorAll('[data-site-content^="team_caption_"]');
  const legendObserver = new MutationObserver(syncLegend);
  captions.forEach(caption => legendObserver.observe(caption, { childList: true, characterData: true, subtree: true }));
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  if (media.matches || !('IntersectionObserver' in window)) {
    section.classList.add('team-visible');
    return;
  }
  const observer = new IntersectionObserver(entries => {
    section.classList.toggle('team-visible', entries[0].isIntersecting);
  }, { threshold: 0.08 });
  observer.observe(section);
}
