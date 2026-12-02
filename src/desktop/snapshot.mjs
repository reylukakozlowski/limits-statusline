// Mods API answers ($.session.usage(), model(), cwd()) plus the tracker → core Snapshot.

import { contextFill } from '../core/compact-window.mjs';
import { EMPTY_LIMIT_HISTORY } from '../core/limit-history.mjs';
import { cacheHitRatio } from '../core/metrics.mjs';
import { prettyModelName } from '../core/model-name.mjs';
import { folderName } from '../core/paths.mjs';
import { promptCacheAfter } from '../core/prompt-cache.mjs';
import { numberOrNull, recordOf } from '../core/values.mjs';
import { initialTracker } from './tracker.mjs';

/**
 * @param {{
 *   usage: Record<string, unknown> | null, modelRaw: unknown, cwd: unknown,
 *   tracker: import('./tracker.mjs').Tracker | null, nowMs: number, timeZone?: string | null,
 *   limitHistory?: import('../core/limit-history.mjs').LimitHistory, cacheTtlMs?: number | null,
 * }} sources `limitHistory`: the shared history, for the pace and for which windows the account has;
 *   `cacheTtlMs`: the main conversation's cache lifetime, null when unknown, for an engine whose
 *   usage has no `promptCache`
 * @returns {import('../core/layout.mjs').Snapshot}
 */
export function snapshotFromSession({
  usage, modelRaw, cwd, tracker, nowMs, timeZone = null, limitHistory = EMPTY_LIMIT_HISTORY, cacheTtlMs = null,
}) {
  const figures = recordOf(usage);
  const state = tracker ?? initialTracker();
  const context = recordOf(figures.context);
  return {
    nowMs,
    timeZone,
    project: folderName(cwd),
    git: state.git ?? null,
    modelName: prettyModelName(modelRaw),
    costUsd: numberOrNull(recordOf(figures.cost).usd),
    // The band times each model request itself (tracker.mjs withModelTime).
    modelTimeMs: numberOrNull(tracker?.modelTimeMs),
    cacheHitRatio: cacheHitRatio({
      inputTokens: state.cache.input,
      cacheCreationTokens: state.cache.creation,
      cacheReadTokens: state.cache.read,
    }),
    promptCache: promptCacheFromEngine(figures.promptCache)
      ?? (Number.isFinite(cacheTtlMs) ? promptCacheAfter(state.lastTurn ?? null, cacheTtlMs) : null),
    effort: state.effort ?? null,
    // The mods API reports neither fast mode nor a count of changed lines; the terminal gets
    // Claude Code's own.
    fastMode: null,
    linesChanged: null,
    // Against the auto-compact window the band asked for (band.mjs), the model's until then.
    context: contextFill({
      usedTokens: numberOrNull(context.tokens),
      windowTokens: numberOrNull(context.window),
      percent: numberOrNull(context.percent),
    }, numberOrNull(state.compact?.tokens)),
    contextHistory: [...state.history],
    limits: limitsFromRateLimits(figures.rateLimits, nowMs),
    limitHistory: { readings: limitHistory.readings, seenAtMs: limitHistory.seenAtMs, activity: limitHistory.activity ?? [] },
    spendLimit: spendLimitFromRateLimits(figures.rateLimits, nowMs),
  };
}

/**
 * The main conversation's prompt cache as Claude Code 2.1.333+ reports it (`isWarm`, and
 * `expiresAt` in `$.clock.now()`'s milliseconds while something is cached), the same figures the
 * terminal's `prompt_cache` has. Null from an engine that does not report it, which leaves the band
 * to work the countdown out from the last turn.
 * @param {unknown} promptCache `promptCache` of `$.session.usage()`
 * @returns {import('../core/prompt-cache.mjs').PromptCache | null}
 */
export function promptCacheFromEngine(promptCache) {
  const { isWarm, expiresAt } = recordOf(promptCache);
  if (typeof isWarm !== 'boolean') return null;
  if (!isWarm) return { warm: false, expiresAtMs: null };
  const expiresAtMs = numberOrNull(expiresAt);
  // Warm says the expiry is ahead; a report without it says nothing usable.
  return expiresAtMs === null ? null : { warm: true, expiresAtMs };
}

/**
 * A Claude apps gateway's spend limit among the windows. The mods API gives its share and its
 * reset; the amounts in US dollars reach only the terminal status line.
 * @param {unknown} windows `rateLimits` of `$.session.usage()`
 * @param {number} nowMs
 * @returns {import('../core/metrics.mjs').SpendLimit | null}
 */
export function spendLimitFromRateLimits(windows, nowMs) {
  const reading = limitReading(Array.isArray(windows) ? windows : [], 'spend_limit', nowMs);
  return reading === null ? null : { ...reading, usedUsd: null, limitUsd: null };
}

/**
 * The 7-day and 5-hour readings among the windows the last response reported.
 * @param {unknown} windows `rateLimits` of `$.session.usage()` or of `session.measure`
 * @param {number} nowMs
 * @returns {import('../core/limit-history.mjs').Limits}
 */
export function limitsFromRateLimits(windows, nowMs) {
  const list = Array.isArray(windows) ? windows : [];
  return {
    sevenDay: limitReading(list, 'seven_day', nowMs),
    fiveHour: limitReading(list, 'five_hour', nowMs),
  };
}

// A window whose reset time has passed is stale; the terminal's stdin drops it the same way.
function limitReading(windows, kind, nowMs) {
  const window = recordOf(windows.find((candidate) => candidate?.kind === kind));
  const percentUsed = numberOrNull(window.percentUsed);
  if (percentUsed === null) return null;
  const parsed = typeof window.resetsAt === 'string' ? Date.parse(window.resetsAt) : NaN;
  const resetsAtMs = Number.isFinite(parsed) ? parsed : null;
  if (resetsAtMs !== null && resetsAtMs <= nowMs) return null;
  return { percentUsed, resetsAtMs };
}
