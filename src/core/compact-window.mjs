// The auto-compact window: how full the context gets before Claude Code compacts it. Since
// Claude Code 2.1.334 a current model with a native 1M window compacts near 400K by default. The
// context line measures against the window the session works in, worked out the way Claude Code
// documents it:
// https://code.claude.com/docs/en/model-config#context-window-and-auto-compaction
// https://code.claude.com/docs/en/settings-reference#autocompactwindow (read 2026-12-02).
// The status line's stdin names no window. Before Claude Code 2.1.336 its `used_percentage` counts
// against the model's whole window; from 2.1.336 against the auto-compact window, as a whole
// percentage (https://code.claude.com/docs/en/statusline, context window fields, read 2026-12-11),
// which tells the terminal whether the window it worked out is the one Claude Code compacts at.
// The desktop band asks Claude Code for the window and works it out only when the engine does not
// answer.

import { numberOrNull, recordOf } from './values.mjs';

/** `auto` on a current native 1M model, from Claude Code 2.1.334. */
export const AUTO_WINDOW_TOKENS = 400_000;
/** The smallest window Claude Code takes; a smaller variable is raised to it. */
export const MIN_WINDOW_TOKENS = 100_000;
/** The largest window the variable sets; a larger one is lowered to it. */
const MAX_VARIABLE_TOKENS = 1_000_000;
const NATIVE_1M_TOKENS = 1_000_000;
const AUTO_400K_SINCE = Object.freeze([2, 1, 334]);
const SHARE_OF_COMPACT_SINCE = Object.freeze([2, 1, 336]);
const SUFFIXES_SINCE = Object.freeze([2, 1, 304]);
// Claude Code sends the percentage whole and does not say how it rounds it, so a window that gives
// a percentage less than one point from it gives the same whole percentage.
const WHOLE_PERCENT_SLACK = 1;
const SUFFIX_FACTOR = Object.freeze({ k: 1_000, m: 1_000_000 });
const FULL_PERCENT = 100;

/**
 * The variables Claude Code reads for the window, as the process sees them.
 * @typedef {{ CLAUDE_CODE_AUTO_COMPACT_WINDOW?: string, CLAUDE_AUTOCOMPACT_PCT_OVERRIDE?: string,
 *             DISABLE_AUTO_COMPACT?: string, DISABLE_COMPACT?: string }} CompactVariables
 * @typedef {{ usedTokens: number | null, windowTokens: number | null, percent: number | null }} ContextFill
 */

/**
 * The window the session compacts at, in tokens; the model's own window when auto-compaction is
 * off or nothing sets a smaller one.
 * @param {{
 *   modelId: string | null, modelWindowTokens: number | null, version: string | null,
 *   env?: CompactVariables, settings?: unknown[],
 * }} session `settings`: the settings files' contents, highest precedence first (managed, project
 *   local, project, user); `version`: Claude Code's, null when unknown
 * @returns {number | null} null when the model's window is unknown
 */
export function compactWindowTokens({ modelId, modelWindowTokens, version, env = {}, settings = [] }) {
  const modelWindow = numberOrNull(modelWindowTokens);
  if (modelWindow === null || modelWindow <= 0) return null;
  if (isAutoCompactOff(env, settings)) return modelWindow;
  const chosen = variableWindow(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, version) ?? settingsWindow(settings, modelId);
  const window = typeof chosen === 'number' ? chosen : autoWindow(modelId, modelWindow, version, env);
  return Math.min(window, modelWindow);
}

/**
 * The context's fill against the compaction window. Claude Code's own percentage counts against
 * the model's window, so it stands while the two are the same. A session already past the window
 * runs on a larger one (a conversation resumed past it, or one whose system prompt and tools
 * raised it), and is measured against the model's window, as Claude Code reports it.
 * @param {ContextFill} reported the status line's figures, against the model's window
 * @param {number | null} compactTokens
 * @returns {ContextFill}
 */
export function contextFill(reported, compactTokens) {
  const { usedTokens, windowTokens, percent } = reported;
  const compact = numberOrNull(compactTokens);
  if (compact === null || compact <= 0 || compact === windowTokens) return reported;
  const used = numberOrNull(usedTokens) ?? usedFromPercent(percent, windowTokens);
  if (used === null || used > compact) return reported;
  return { usedTokens: used, windowTokens: compact, percent: (used / compact) * FULL_PERCENT };
}

/**
 * The context's fill from the status line's figures. From Claude Code 2.1.336 their percentage
 * counts against the window Claude Code compacts at, so it settles that window: the worked-out one
 * while it gives the same whole percentage (measured to the token then), else the one the
 * percentage names, never larger than the model's. Before 2.1.336, with no version known, and
 * until a percentage comes, as `contextFill`; a 0% names no window.
 * @param {ContextFill} reported the status line's figures
 * @param {number | null} compactTokens the window worked out (`compactWindowTokens`)
 * @param {string | null} version Claude Code's
 * @returns {ContextFill}
 */
export function statusLineContextFill(reported, compactTokens, version) {
  if (!isAtLeast(version, SHARE_OF_COMPACT_SINCE)) return contextFill(reported, compactTokens);
  const compact = positiveOrNull(compactTokens);
  const percent = numberOrNull(reported.percent);
  const used = numberOrNull(reported.usedTokens) ?? usedFromPercent(percent, compact);
  if (used === null || percent === null) return contextFill(reported, compact);
  const compactPercent = compact === null ? null : (used / compact) * FULL_PERCENT;
  if (compactPercent !== null && Math.abs(compactPercent - percent) < WHOLE_PERCENT_SLACK) {
    return { usedTokens: used, windowTokens: compact, percent: compactPercent };
  }
  if (percent <= 0) return contextFill(reported, compact);
  const named = (used * FULL_PERCENT) / percent;
  const modelWindow = positiveOrNull(reported.windowTokens);
  return { usedTokens: used, windowTokens: modelWindow === null ? named : Math.min(named, modelWindow), percent };
}

function positiveOrNull(value) {
  const number = numberOrNull(value);
  return number !== null && number > 0 ? number : null;
}

function usedFromPercent(percent, windowTokens) {
  const share = numberOrNull(percent);
  const window = numberOrNull(windowTokens);
  return share === null || window === null ? null : (share / FULL_PERCENT) * window;
}

// `DISABLE_AUTO_COMPACT` and `autoCompactEnabled: false` each turn it off, and the other cannot
// turn it back on; `DISABLE_COMPACT` turns every compaction off. The settings file of highest
// precedence that has the key decides it.
function isAutoCompactOff(env, settings) {
  if (env.DISABLE_AUTO_COMPACT === '1' || env.DISABLE_COMPACT === '1') return true;
  const deciding = settings.map(recordOf).find((file) => typeof file.autoCompactEnabled === 'boolean');
  return deciding?.autoCompactEnabled === false;
}

/**
 * `CLAUDE_CODE_AUTO_COMPACT_WINDOW`: a number of tokens, raised to 100K and lowered to 1M; with
 * `k` or `M` from 2.1.304; anything else is ignored.
 * @returns {number | null}
 */
export function variableWindow(value, version) {
  if (typeof value !== 'string') return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kKmM]?)\s*$/.exec(value);
  if (!match) return null;
  const [, digits, suffix] = match;
  if (suffix && !isAtLeast(version, SUFFIXES_SINCE)) return null;
  const tokens = Number(digits) * (suffix ? SUFFIX_FACTOR[suffix.toLowerCase()] : 1);
  if (!Number.isFinite(tokens) || (!suffix && !Number.isInteger(tokens))) return null;
  return Math.min(MAX_VARIABLE_TOKENS, Math.max(MIN_WINDOW_TOKENS, Math.round(tokens)));
}

/**
 * The first settings file, highest precedence first, that sets a window for this model or for
 * every model; in one file the model's own entry comes first.
 * @returns {number | 'auto' | null} null when no file sets one
 */
function settingsWindow(settings, modelId) {
  for (const file of settings.map(recordOf)) {
    const own = settingValue(modelEntry(file.modelSettings, modelId).autoCompactWindow);
    const value = own ?? settingValue(file.autoCompactWindow);
    if (value !== null) return value;
  }
  return null;
}

/** A token count of at least 100K, or `auto`; anything else counts as not set. */
function settingValue(value) {
  if (value === 'auto') return 'auto';
  const tokens = numberOrNull(value);
  return tokens !== null && tokens >= MIN_WINDOW_TOKENS ? tokens : null;
}

/**
 * The model's entry in `modelSettings`: under its own id, else under its canonical name, which
 * Claude Code writes and matches to the `[1m]`, dated and provider ids of the model.
 */
function modelEntry(modelSettings, modelId) {
  const entries = recordOf(modelSettings);
  if (typeof modelId !== 'string') return {};
  if (Object.hasOwn(entries, modelId)) return recordOf(entries[modelId]);
  const canonical = canonicalModelId(modelId);
  return canonical !== null && Object.hasOwn(entries, canonical) ? recordOf(entries[canonical]) : {};
}

/**
 * `claude-opus-5-5[1m]`, `claude-opus-5-5-20261101` and `us.anthropic.claude-opus-5-5-v1:0` read
 * as `claude-opus-5-5`.
 * @param {string} modelId @returns {string | null}
 */
export function canonicalModelId(modelId) {
  const match = /claude-[a-z]+(?:-\d+)+/.exec(modelId.toLowerCase().replace(/\[[^\]]*\]$/, ''));
  return match ? match[0].replace(/-\d{8}$/, '') : null;
}

// `auto`: 400K on a current native 1M model from Claude Code 2.1.334, unless the percentage
// variable keeps the default window at 1M; the model's window otherwise.
function autoWindow(modelId, modelWindow, version, env) {
  const keepsFull = typeof env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE === 'string' && env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE.trim() !== '';
  const isAuto400k = modelWindow >= NATIVE_1M_TOKENS && isNative1m(modelId) && isAtLeast(version, AUTO_400K_SINCE);
  return isAuto400k && !keepsFull ? AUTO_WINDOW_TOKENS : modelWindow;
}

/**
 * The models Claude Code names as current with a native 1M window: the Fable models, Sonnet 5 and
 * later, Haiku 5.5 and Opus 4.7 and later. A model id it does not know is not one.
 * @param {string | null} modelId
 */
export function isNative1m(modelId) {
  const canonical = typeof modelId === 'string' ? canonicalModelId(modelId) : null;
  const match = canonical === null ? null : /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(canonical);
  if (!match) return false;
  const [, family, major, minor = '0'] = match;
  const at = [Number(major), Number(minor)];
  if (family === 'fable') return true;
  if (family === 'sonnet') return at[0] >= 5;
  if (family === 'haiku') return isAtLeast(at, [5, 5]);
  if (family === 'opus') return isAtLeast(at, [4, 7]);
  return false;
}

/**
 * Whether a version, `2.1.334` or its parts, is at least `least`; an unknown version is not.
 * @param {string | number[] | null} version @param {readonly number[]} least
 */
export function isAtLeast(version, least) {
  const parts = typeof version === 'string' ? /^\s*(\d+)\.(\d+)\.(\d+)/.exec(version)?.slice(1).map(Number) : version;
  if (!Array.isArray(parts)) return false;
  for (let index = 0; index < least.length; index += 1) {
    const part = parts[index] ?? 0;
    if (part !== least[index]) return part > least[index];
  }
  return true;
}
