import assert from 'node:assert/strict';
import { safePublicContent } from '../../server/content-cms.mjs';
import { extendedContentFields, normalizeExtendedContent } from '../../shared/content-fields.mjs';

function source(reviewed, title, image) {
  return { query: async () => [[{
    snapshot_json: JSON.stringify({
      home_hero_title: title,
      home_hero_body: 'A Staff-published introduction.',
      home_intro_image: image,
    }),
    review_evidence_json: JSON.stringify(reviewed),
  }]] };
}

const fallback = await safePublicContent(source({}, 'Unreviewed title'));
assert.equal(fallback.home_hero_title, 'Feel at home.');
assert.equal(fallback.home_hero_body, 'Thoughtful cupping and massage therapy. A space to pause, reconnect, and begin again.');
assert.equal(fallback.home_intro_image, '/assets/treatment-wet.webp');
const reviewed = await safePublicContent(source({ home_hero_title: true, home_hero_body: true }, 'Staff headline'));
assert.equal(reviewed.home_hero_title, 'Staff headline');
assert.equal(reviewed.home_hero_body, 'A Staff-published introduction.');
const legacy = await safePublicContent(source({ home_intro_image: true }, 'Older headline', '/assets/treatment-wet.png'));
assert.equal(legacy.home_intro_image, '/assets/treatment-wet.webp');
assert.equal(normalizeExtendedContent({ home_intro_image: '/assets/private-room.png' }).home_intro_image, '/assets/private-room.webp');
const introChoices = extendedContentFields.find(field => field.key === 'home_intro_image').options.map(([image]) => image);
assert(!introChoices.includes('/assets/treatment-wet.png') && introChoices.includes('/assets/treatment-wet.webp'));
console.log('PASS: safe default, reviewed Staff content, and legacy image optimization');
