import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compactSession, limitsFromStatusInput, snapshotFromStatusInput } from '../../src/terminal/snapshot.mjs';
import { MOCKUP, EMPTY, NOW } from '../fixtures/snapshots.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/status-input.${name}.json`, import.meta.url), 'utf8'));
const options = { nowMs: NOW, git: null, contextHistory: [] };

test('the full stdin fixture maps onto the mockup snapshot', () => {
  const snapshot = snapshotFromStatusInput(fixture('full'), {
    nowMs: NOW, git: MOCKUP.git, contextHistory: MOCKUP.contextHistory, timeZone: 'UTC',
  });
  assert.deepEqual(snapshot, MOCKUP);
});

// The status line page: `total_api_duration_ms` is the time spent waiting for API responses,
// `total_duration_ms` the session's wall-clock time, which the status line no longer shows.
test('the model time is the time spent waiting for API responses, not how long the session has run', () => {
  const modelTimeOf = (cost) => snapshotFromStatusInput({ cost }, options).modelTimeMs;
  assert.equal(modelTimeOf({ total_duration_ms: 30_600_000, total_api_duration_ms: 4_100_000 }), 4_100_000);
  assert.equal(modelTimeOf({ total_duration_ms: 30_600_000, total_api_duration_ms: 0 }), 0);
});

test('without the API time the model time is unknown, even when the session duration is there', () => {
  const modelTimeOf = (cost) => snapshotFromStatusInput({ cost }, options).modelTimeMs;
  assert.equal(modelTimeOf({ total_duration_ms: 30_600_000 }), null);
  assert.equal(modelTimeOf({ total_api_duration_ms: '4100000' }), null);
});

test('fast_mode is read as sent, and unknown when it is absent or no boolean', () => {
  const fastOf = (input) => snapshotFromStatusInput(input, options).fastMode;
  assert.equal(fastOf({ fast_mode: true }), true);
  assert.equal(fastOf({ fast_mode: false }), false);
  for (const input of [{}, { fast_mode: 'true' }, { fast_mode: 1 }, { fast_mode: null }]) assert.equal(fastOf(input), null, JSON.stringify(input));
});

// rate_limits.spend_limit: used_percentage and resets_at (Unix epoch seconds) come with every
// response, used_usd and limit_usd only when the gateway has them (the status line page).
test('the gateway spend limit is read with its amounts, and is absent without a share', () => {
  const spendOf = (spend_limit) => snapshotFromStatusInput({ rate_limits: { spend_limit } }, options).spendLimit;
  assert.deepEqual(spendOf({ used_percentage: 63, resets_at: 1_801_000_000, used_usd: 314.12, limit_usd: 500, period: 'monthly' }),
    { percentUsed: 63, resetsAtMs: 1_801_000_000_000, usedUsd: 314.12, limitUsd: 500 });
  assert.deepEqual(spendOf({ used_percentage: 137, resets_at: 1_801_000_000 }),
    { percentUsed: 137, resetsAtMs: 1_801_000_000_000, usedUsd: null, limitUsd: null });
  assert.deepEqual(spendOf({ used_percentage: 5, resets_at: '2027-02-01', used_usd: '3', limit_usd: null }),
    { percentUsed: 5, resetsAtMs: null, usedUsd: null, limitUsd: null });
  for (const none of [undefined, null, {}, { used_usd: 3, limit_usd: 5 }, { used_percentage: '63' }]) {
    assert.equal(spendOf(none), null, JSON.stringify(none));
  }
});

test('the shared limit readings passed in reach the snapshot', () => {
  const limitHistory = {
    readings: { fiveHour: [[NOW, 12, NOW + 15_000_000]], sevenDay: [] }, sessions: {}, seenAtMs: { fiveHour: NOW, sevenDay: null },
    activity: [[NOW - 300_000, NOW]],
  };
  const snapshot = snapshotFromStatusInput({}, { ...options, limitHistory });
  // The readings, the times and the work, without the sessions: the layout needs no session ids.
  assert.deepEqual(snapshot.limitHistory,
    { readings: limitHistory.readings, seenAtMs: limitHistory.seenAtMs, activity: [[NOW - 300_000, NOW]] });
});

test('limitsFromStatusInput reads the two plan windows on their own, before a snapshot is built', () => {
  assert.deepEqual(limitsFromStatusInput(fixture('full')), MOCKUP.limits);
  assert.deepEqual(limitsFromStatusInput(null), { sevenDay: null, fiveHour: null });
});

test('prompt_cache: warm with its expiry in ms, cold without one, nothing when neither is sent', () => {
  const cacheOf = (promptCache) => snapshotFromStatusInput({ prompt_cache: promptCache }, options).promptCache;
  assert.deepEqual(cacheOf({ warm: true, expires_at: 1_800_000_060 }), { warm: true, expiresAtMs: 1_800_000_060_000 });
  assert.deepEqual(cacheOf({ warm: false, expires_at: null }), { warm: false, expiresAtMs: null });
  assert.equal(cacheOf({ hit_ratio: 0.5 }), null);
  assert.equal(cacheOf({ warm: 'yes', expires_at: 'soon' }), null);
  assert.equal(cacheOf(null), null);
});

test('changed lines come from cost, a missing count is 0 and a negative or wrongly typed one is ignored', () => {
  const linesOf = (cost) => snapshotFromStatusInput({ cost }, options).linesChanged;
  assert.deepEqual(linesOf({ total_lines_added: 156, total_lines_removed: 23 }), { added: 156, removed: 23 });
  assert.deepEqual(linesOf({ total_lines_added: 4 }), { added: 4, removed: 0 });
  assert.equal(linesOf({ total_lines_added: -1, total_lines_removed: '2' }), null);
  assert.equal(linesOf({}), null);
});

test('older Claude Code input: cache from current_usage, repo name from workspace.repo, no effort or limits', () => {
  const snapshot = snapshotFromStatusInput(fixture('legacy'), options);
  assert.equal(snapshot.cacheHitRatio, 0.99);
  assert.equal(snapshot.project, 'api-server');
  assert.equal(snapshot.modelName, 'Sonnet 4.5');
  assert.equal(snapshot.effort, null);
  assert.deepEqual(snapshot.limits, { sevenDay: null, fiveHour: null });
});

test('an empty object, null or wrongly typed fields give the all-null snapshot', () => {
  assert.deepEqual(snapshotFromStatusInput({}, options), EMPTY);
  assert.deepEqual(snapshotFromStatusInput(null, options), EMPTY);
  const wrong = {
    cost: { total_cost_usd: '20' },
    effort: { level: 7 },
    rate_limits: { five_hour: { used_percentage: 'x' } },
    workspace: { current_dir: 42 },
  };
  assert.deepEqual(snapshotFromStatusInput(wrong, options), EMPTY);
});

test('a window without resets_at keeps its usage and drops the countdown', () => {
  const input = { rate_limits: { seven_day: { used_percentage: 20 } } };
  assert.deepEqual(snapshotFromStatusInput(input, options).limits.sevenDay, { percentUsed: 20, resetsAtMs: null });
});

test('project falls back to the folder name for Windows and POSIX paths', () => {
  const at = (dir) => snapshotFromStatusInput({ workspace: { current_dir: dir } }, options).project;
  assert.equal(at('C:\\Users\\dev\\daily-claude'), 'daily-claude');
  assert.equal(at('/home/dev/api/'), 'api');
});

test('the session the auto-compact window depends on: model id, model window, version and project', () => {
  assert.deepEqual(compactSession(fixture('full')), {
    modelId: 'claude-opus-5-5', modelWindowTokens: 1_000_000, version: '2.1.299', projectDir: 'C:/Users/dev/daily-claude',
  });
  assert.deepEqual(compactSession({}), { modelId: null, modelWindowTokens: null, version: null, projectDir: null });
});

test('the context is measured against the auto-compact window it is given', () => {
  const input = { context_window: { total_input_tokens: 200_000, context_window_size: 1_000_000, used_percentage: 20 } };
  assert.deepEqual(snapshotFromStatusInput(input, { ...options, compactTokens: 400_000 }).context,
    { usedTokens: 200_000, windowTokens: 400_000, percent: 50 });
  assert.deepEqual(snapshotFromStatusInput(input, options).context,
    { usedTokens: 200_000, windowTokens: 1_000_000, percent: 20 });
});

// From 2.1.336 `used_percentage` counts against the auto-compact window
// (https://code.claude.com/docs/en/statusline, context window fields, read 2026-12-11).
test('from Claude Code 2.1.336 the context follows the window its reported percentage counts against', () => {
  const input = { version: '2.1.336', context_window: { total_input_tokens: 200_000, context_window_size: 1_000_000, used_percentage: 20 } };
  assert.deepEqual(snapshotFromStatusInput(input, { ...options, compactTokens: 400_000 }).context,
    { usedTokens: 200_000, windowTokens: 1_000_000, percent: 20 });
});
