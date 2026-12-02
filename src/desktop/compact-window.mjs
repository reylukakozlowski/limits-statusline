// The auto-compact window as the band learns it. Claude Code says it when asked for the context's
// breakdown (`$.session.usage({ breakdown: 'summary' })`, counted locally, no request sent): the
// window /context measures against, the model's or a smaller compaction window. An engine that
// does not answer leaves the band to work it out as the terminal does (core/compact-window.mjs),
// from the merged settings and the variables. It is asked again at most once a minute, or at once
// when the model's window changed, so a long conversation is not counted over at every response.

import { compactWindowTokens } from '../core/compact-window.mjs';
import { MS_PER_MINUTE } from '../core/time.mjs';
import { numberOrNull, recordOf, textOrNull } from '../core/values.mjs';

export const COMPACT_CHECK_EVERY_MS = MS_PER_MINUTE;

/**
 * @typedef {{ tokens: number | null, modelWindow: number | null, checkedAtMs: number }} CompactCheck
 */

/**
 * The window of a breakdown (`rawMaxTokens`), null when there is none.
 * @param {unknown} breakdown `context.breakdown` of `$.session.usage({ breakdown })`
 */
export function compactFromBreakdown(breakdown) {
  const tokens = numberOrNull(recordOf(breakdown).rawMaxTokens);
  return tokens !== null && tokens > 0 ? tokens : null;
}

/**
 * The window worked out from what the engine answered without a breakdown.
 * @param {{ settings: unknown, version: unknown, modelId: unknown, modelWindowTokens: unknown,
 *           env: import('../core/compact-window.mjs').CompactVariables }} answers
 *   `settings`: `$.settings.read()`, the merge of every source; `version`: `$.session.version()`
 */
export function compactFromAnswers({ settings, version, modelId, modelWindowTokens, env }) {
  return compactWindowTokens({
    modelId: textOrNull(modelId),
    modelWindowTokens: numberOrNull(modelWindowTokens),
    version: textOrNull(recordOf(version).version),
    env,
    settings: [recordOf(settings)],
  });
}

/**
 * Whether to ask for the window: never asked, the model's window changed, or a minute has passed.
 * @param {CompactCheck | null | undefined} last @param {number | null} modelWindow @param {number} nowMs
 */
export function needsCompactCheck(last, modelWindow, nowMs) {
  if (!last || !Number.isFinite(last.checkedAtMs)) return true;
  if (last.modelWindow !== modelWindow) return true;
  return !(nowMs - last.checkedAtMs < COMPACT_CHECK_EVERY_MS);
}
