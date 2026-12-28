// The header line: project | git branch | model. The model comes last, and a surface cuts a line
// at its end, so a header too wide for the surface gives up the start of the branch first (its
// end tells the branches of one project apart), then the end of the project.

import { DASH } from './format.mjs';
import { lineText, segment, separator } from './layout-segments.mjs';
import { TONE } from './thresholds.mjs';

const ELLIPSIS = '…';
const SHORTEST_NAME = 8; // a branch or project is cut no shorter than this, the ellipsis included
// Unicode's Bidi_Control characters (https://www.unicode.org/reports/tr9/#Directional_Formatting_Characters).
// They draw nothing themselves and reorder what follows, so a branch could read as another one.
const DIRECTION_CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// Half of a character that takes two UTF-16 units (an emoji), left where a name was cut.
const HALF_CHARACTER = /^[\udc00-\udfff]|[\ud800-\udbff]$/g;

/**
 * @param {{ project: string | null, git: import('./git-status.mjs').GitState | null, modelName: string | null }} snapshot
 * @param {number | null} width the surface's width in cells, null when unknown: nothing is cut
 * @returns {import('./layout-segments.mjs').Line}
 */
export function headerLine({ project, git, modelName }, width) {
  const draw = (projectName, branch) => [
    segment(projectName, TONE.accent),
    separator(' | '),
    gitSegment(git, branch),
    separator(' | '),
    segment(`✦ ${shownName(modelName)}`, TONE.model),
  ];
  const names = { project: shownName(project), branch: shownName(git?.branch) };
  const excess = () => (width === null ? 0 : lineText(draw(names.project, names.branch)).length - width);
  if (git?.isRepo) names.branch = shortened(names.branch, excess(), (text, length) => `${ELLIPSIS}${whole(text.slice(-length))}`);
  names.project = shortened(names.project, excess(), (text, length) => `${whole(text.slice(0, length))}${ELLIPSIS}`);
  return draw(names.project, names.branch);
}

/** A name from outside as the header draws it, a dash when it has nothing to draw. */
const shownName = (name) => (name ?? '').replace(DIRECTION_CONTROLS, '') || DASH;

/** A cut name without the half of a character at the cut. */
const whole = (cutName) => cutName.replace(HALF_CHARACTER, '');

/** `text` shorter by `excess` characters, as far as SHORTEST_NAME allows; `cut` keeps `length` of it. */
function shortened(text, excess, cut) {
  if (excess <= 0 || text.length <= SHORTEST_NAME) return text;
  return cut(text, Math.max(SHORTEST_NAME, text.length - excess) - ELLIPSIS.length);
}

function gitSegment(git, branch) {
  if (!git?.isRepo) return segment('no git', TONE.muted);
  return segment(`git ${branch}${git.isDirty ? '*' : ''}`);
}
