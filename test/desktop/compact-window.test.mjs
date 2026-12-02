// The breakdown's `rawMaxTokens` is the window /context measures against, the model's limit or a
// smaller compaction window (the mods API declarations, SessionContextBreakdown, read 2026-12-02:
// https://raw.githubusercontent.com/anthropics/claude-code/main/mods/types/claude-code.d.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPACT_CHECK_EVERY_MS, compactFromAnswers, compactFromBreakdown, needsCompactCheck,
} from '../../src/desktop/compact-window.mjs';

test('the breakdown names the window as rawMaxTokens', () => {
  assert.equal(compactFromBreakdown({ rawMaxTokens: 400_000, maxTokens: 400_000, autocompactSource: 'model-default' }), 400_000);
});

test('no breakdown, or one without a usable window, names none', () => {
  assert.equal(compactFromBreakdown(undefined), null);
  assert.equal(compactFromBreakdown({}), null);
  assert.equal(compactFromBreakdown({ rawMaxTokens: 0 }), null);
  assert.equal(compactFromBreakdown({ rawMaxTokens: '400000' }), null);
});

test('without a breakdown the window comes from the merged settings, the version and the variables', () => {
  const answers = {
    settings: { modelSettings: { 'claude-opus-5-5': { autoCompactWindow: 'auto' } } },
    version: { version: '2.1.334', base: '2.1.334' },
    modelId: 'claude-opus-5-5[1m]',
    modelWindowTokens: 1_000_000,
    env: {},
  };
  assert.equal(compactFromAnswers(answers), 400_000);
  assert.equal(compactFromAnswers({ ...answers, env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '250000' } }), 250_000);
  assert.equal(compactFromAnswers({ ...answers, version: { version: '2.1.320' } }), 1_000_000);
});

test('answers of the wrong shape leave the window to what is known', () => {
  assert.equal(compactFromAnswers({ settings: null, version: null, modelId: 7, modelWindowTokens: 1_000_000, env: {} }), 1_000_000);
  assert.equal(compactFromAnswers({ settings: null, version: null, modelId: null, modelWindowTokens: null, env: {} }), null);
});

test('the window is asked for first, then when the model window changes or a minute has passed', () => {
  const last = { tokens: 400_000, modelWindow: 1_000_000, checkedAtMs: 1_000 };
  assert.equal(COMPACT_CHECK_EVERY_MS, 60_000);
  assert.equal(needsCompactCheck(null, 1_000_000, 1_000), true);
  assert.equal(needsCompactCheck(last, 1_000_000, 1_000 + 59_999), false);
  assert.equal(needsCompactCheck(last, 1_000_000, 1_000 + 60_000), true);
  assert.equal(needsCompactCheck(last, 200_000, 1_001), true);
  assert.equal(needsCompactCheck({ ...last, checkedAtMs: Number.NaN }, 1_000_000, 1_001), true);
});
