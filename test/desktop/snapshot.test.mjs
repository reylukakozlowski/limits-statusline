import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promptCacheFromEngine, snapshotFromSession } from '../../src/desktop/snapshot.mjs';
import { initialTracker } from '../../src/desktop/tracker.mjs';
import { MOCKUP, EMPTY, NOW } from '../fixtures/snapshots.mjs';

const iso = (ms) => new Date(ms).toISOString();

const USAGE = Object.freeze({
  startedAt: NOW - 20_400_000,
  context: { tokens: 543_000, window: 1_000_000, percent: 54 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 12, resetsAt: iso(NOW + 15_000_000) },
    { kind: 'seven_day', percentUsed: 39, resetsAt: iso(NOW + 274_200_000) },
    { kind: 'spend_limit', percentUsed: 80, resetsAt: iso(NOW + 1) },
  ],
  cost: { usd: 20.33 },
});

const ONE_HOUR = 3_600_000;

const TRACKER = Object.freeze({
  effort: 'xhigh',
  cache: { input: 10, creation: 0, read: 990 },
  lastTurn: { atMs: NOW - 480_000, isCached: true }, // 8 minutes ago: 52 minutes of a one-hour cache left
  history: [...MOCKUP.contextHistory],
  modelTimeMs: 20_400_000,
  git: MOCKUP.git,
});

const SOURCES = Object.freeze({
  usage: USAGE, modelRaw: 'claude-opus-5-5[1m]', cwd: 'C:\\Users\\dev\\daily-claude', tracker: TRACKER, nowMs: NOW,
  timeZone: 'UTC', cacheTtlMs: ONE_HOUR,
});

test('mods API figures map onto the mockup snapshot, without the changed lines the API does not have', () => {
  // The mods API reports neither changed lines nor fast mode.
  assert.deepEqual(snapshotFromSession(SOURCES), {
    ...MOCKUP,
    linesChanged: null,
    fastMode: null,
    // The gateway's window of USAGE: its share and reset; the mods API has no amounts.
    spendLimit: { percentUsed: 80, resetsAtMs: NOW + 1, usedUsd: null, limitUsd: null },
  });
});

test('the shared limit readings passed in reach the snapshot', () => {
  const limitHistory = {
    readings: { fiveHour: [[NOW, 12, NOW + 15_000_000]], sevenDay: [] }, sessions: {}, seenAtMs: { fiveHour: NOW, sevenDay: null },
    activity: [[NOW - 300_000, NOW]],
  };
  const snapshot = snapshotFromSession({ ...SOURCES, limitHistory });
  // The readings, the times and the work, without the sessions: the layout needs no session ids.
  assert.deepEqual(snapshot.limitHistory,
    { readings: limitHistory.readings, seenAtMs: limitHistory.seenAtMs, activity: [[NOW - 300_000, NOW]] });
});

test('the cache state is estimated from the last turn and the lifetime, and unknown without either', () => {
  assert.deepEqual(snapshotFromSession({ ...SOURCES, cacheTtlMs: 300_000 }).promptCache,
    { warm: true, expiresAtMs: NOW - 180_000 });
  const uncached = { ...TRACKER, lastTurn: { atMs: NOW, isCached: false } };
  assert.deepEqual(snapshotFromSession({ ...SOURCES, tracker: uncached }).promptCache, { warm: false, expiresAtMs: null });
  assert.equal(snapshotFromSession({ ...SOURCES, cacheTtlMs: null }).promptCache, null);
  assert.equal(snapshotFromSession({ ...SOURCES, tracker: { ...TRACKER, lastTurn: null } }).promptCache, null);
  // A tracker kept by an older version of the band has no lastTurn at all.
  const { lastTurn: _dropped, ...older } = TRACKER;
  assert.equal(snapshotFromSession({ ...SOURCES, tracker: older }).promptCache, null);
});

test('the spend limit is the spend_limit window: absent without one, and once its reset has passed', () => {
  const spendOf = (rateLimits) => snapshotFromSession({ ...SOURCES, usage: { ...USAGE, rateLimits } }).spendLimit;
  assert.equal(spendOf([{ kind: 'five_hour', percentUsed: 12, resetsAt: iso(NOW + 15_000_000) }]), null);
  assert.equal(spendOf([{ kind: 'spend_limit', percentUsed: 80, resetsAt: iso(NOW) }]), null);
  assert.deepEqual(spendOf([{ kind: 'spend_limit', percentUsed: 137 }]), { percentUsed: 137, resetsAtMs: null, usedUsd: null, limitUsd: null });
  assert.equal(spendOf(undefined), null);
});

test('nothing known yet gives the all-null snapshot', () => {
  const snapshot = snapshotFromSession({ usage: null, modelRaw: null, cwd: null, tracker: null, nowMs: NOW });
  assert.deepEqual(snapshot, EMPTY);
});

test('a window with an unreadable reset time keeps its usage without a countdown', () => {
  const usage = { ...USAGE, rateLimits: [{ kind: 'seven_day', percentUsed: 20, resetsAt: 'soon' }] };
  const snapshot = snapshotFromSession({ usage, modelRaw: null, cwd: null, tracker: null, nowMs: NOW });
  assert.deepEqual(snapshot.limits, { sevenDay: { percentUsed: 20, resetsAtMs: null }, fiveHour: null });
});

test('a window whose reset time has passed is dropped, as Claude Code drops it for the terminal', () => {
  const usage = { ...USAGE, rateLimits: [{ kind: 'five_hour', percentUsed: 97, resetsAt: iso(NOW - 1) }] };
  assert.equal(snapshotFromSession({ usage, modelRaw: null, cwd: null, tracker: null, nowMs: NOW }).limits.fiveHour, null);
});

// The band measures the model time itself; when the session started says nothing about it.
test('the model time is the tracker\'s, not the time since the session started', () => {
  const tracker = { ...TRACKER, modelTimeMs: 42_000 };
  assert.equal(snapshotFromSession({ ...SOURCES, tracker }).modelTimeMs, 42_000);
});

test('the model time is zero before any request, and unknown without a tracker or in one from before the band measured it', () => {
  assert.equal(snapshotFromSession({ ...SOURCES, tracker: initialTracker() }).modelTimeMs, 0);
  assert.equal(snapshotFromSession({ ...SOURCES, tracker: null }).modelTimeMs, null);
  const { modelTimeMs: _dropped, ...older } = TRACKER;
  assert.equal(snapshotFromSession({ ...SOURCES, tracker: older }).modelTimeMs, null);
});

test('the context is measured against the auto-compact window the band asked for', () => {
  const usage = { ...USAGE, context: { tokens: 300_000, window: 1_000_000, percent: 30 } };
  const tracker = { ...TRACKER, compact: { tokens: 400_000, modelWindow: 1_000_000, checkedAtMs: NOW } };
  assert.deepEqual(snapshotFromSession({ ...SOURCES, usage, tracker }).context, { usedTokens: 300_000, windowTokens: 400_000, percent: 75 });
  assert.deepEqual(snapshotFromSession({ ...SOURCES, usage }).context, { usedTokens: 300_000, windowTokens: 1_000_000, percent: 30 });
});

// The mods API declarations (SessionPromptCache, Claude Code 2.1.333+, read 2026-12-02): `isWarm`,
// and `expiresAt` in `$.clock.now()`'s milliseconds, absent when nothing is cached.
test('the prompt cache Claude Code reports outranks the countdown worked out from the last turn', () => {
  const usage = { ...USAGE, promptCache: { isWarm: true, expiresAt: NOW + 600_000, ttl: '1h' } };
  assert.deepEqual(snapshotFromSession({ ...SOURCES, usage }).promptCache, { warm: true, expiresAtMs: NOW + 600_000 });
});

test('a cold cache Claude Code reports reads as cold', () => {
  const usage = { ...USAGE, promptCache: { isWarm: false, ttl: '5m' } };
  assert.deepEqual(snapshotFromSession({ ...SOURCES, usage }).promptCache, { warm: false, expiresAtMs: null });
});

test('promptCacheFromEngine reads only a report with isWarm, and warm only with an expiry', () => {
  assert.equal(promptCacheFromEngine(undefined), null);
  assert.equal(promptCacheFromEngine({ warm: true, expiresAt: NOW }), null);
  assert.equal(promptCacheFromEngine({ isWarm: true }), null);
});
