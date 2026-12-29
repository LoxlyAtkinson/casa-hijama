import assert from 'node:assert/strict';
import { safePublicContent } from '../../server/content-cms.mjs';

function source(reviewed, title) {
  return { query: async () => [[{
    snapshot_json: JSON.stringify({
      home_hero_title: title,
      home_hero_body: 'A Staff-published introduction.',
    }),
    review_evidence_json: JSON.stringify(reviewed),
  }]] };
}

const fallback = await safePublicContent(source({}, 'Unreviewed title'));
assert.equal(fallback.home_hero_title, 'Feel at home.');
assert.equal(fallback.home_hero_body, 'Thoughtful cupping and massage therapy. A space to pause, reconnect, and begin again.');
const reviewed = await safePublicContent(source({ home_hero_title: true, home_hero_body: true }, 'Staff headline'));
assert.equal(reviewed.home_hero_title, 'Staff headline');
assert.equal(reviewed.home_hero_body, 'A Staff-published introduction.');
console.log('PASS: safe default and reviewed Staff content');
