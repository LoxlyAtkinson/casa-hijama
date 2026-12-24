// Every body area a visitor can choose. The server, the staff screen and the 3D figure all read this list.
// at: the points to light up, in metres on the figure (x to its left, y up, z to its front). r: how far the light reaches.
const both = (x, y, z, r) => [[x, y, z, r], [-x, y, z, r]];

export const bodyAreas = [
  { id: 'head', label: 'Head', side: 'front', at: [[0, 1.65, .04, .15]] },
  { id: 'neck', label: 'Neck & shoulders', side: 'front', at: [[0, 1.469, .015, .085], ...both(.17, 1.392, -.024, .115)] },
  { id: 'chest', label: 'Chest', side: 'front', at: both(.076, 1.289, .072, .118) },
  { id: 'stomach', label: 'Stomach', side: 'front', at: [[0, 1.09, .097, .115]] },
  { id: 'sides', label: 'Sides', side: 'front', turn: .75, at: both(.15, 1.11, -.03, .125) },
  { id: 'upper_back', label: 'Upper back', side: 'back', at: both(.074, 1.309, -.11, .115) },
  { id: 'lower_back', label: 'Lower back', side: 'back', at: [[0, 1.088, -.098, .14]] },
  { id: 'hips', label: 'Hips & buttocks', side: 'back', turn: .45, at: both(.115, .902, -.117, .13) },
  { id: 'upper_arms', label: 'Upper arms', side: 'front', at: both(.254, 1.245, -.026, .12) },
  { id: 'elbows', label: 'Elbows & forearms', side: 'front', at: [...both(.316, 1.135, -.036, .085), ...both(.384, 1.017, .004, .09)] },
  { id: 'hands', label: 'Hands & wrists', side: 'front', at: both(.412, .835, .09, .13) },
  { id: 'thighs', label: 'Thighs', side: 'front', at: both(.12, .66, 0, .15) },
  { id: 'knees', label: 'Knees', side: 'front', at: both(.126, .503, .01, .09) },
  { id: 'calves', label: 'Lower legs', side: 'front', turn: .5, at: both(.161, .307, -.059, .125) },
  { id: 'feet', label: 'Ankles & feet', side: 'front', at: both(.185, .05, -.034, .115) },
];

const byId = new Map(bodyAreas.map(area => [area.id, area]));
export const bodyAreaLabel = id => byId.get(id)?.label ?? id;
/** The known areas in this list's order without repeats, or null when anything in it is unknown. */
export function checkBodyAreas(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > bodyAreas.length || ids.some(id => !byId.has(id))) return null;
  return bodyAreas.filter(({ id }) => ids.includes(id)).map(({ id }) => id);
}
