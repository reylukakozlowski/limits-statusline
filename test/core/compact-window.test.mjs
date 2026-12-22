// Expected values come from Claude Code's documentation, read 2026-12-02:
// https://code.claude.com/docs/en/model-config#context-window-and-auto-compaction (auto is 400K on
// current native 1M models from 2.1.334; the variable is raised to 100K and lowered to 1M; a
// window is capped at the model's), https://code.claude.com/docs/en/settings-reference
// (`modelSettings.<model>.autoCompactWindow` over the top-level key in one file; the file of
// highest precedence decides; `autoCompactEnabled`), https://code.claude.com/docs/en/env-vars.
// From Claude Code 2.1.336 the status line's `used_percentage` is `total_input_tokens` as a
// percentage of the auto-compact window, of `context_window_size` when auto-compact is off, and
// before it a percentage of `context_window_size`: https://code.claude.com/docs/en/statusline
// (context window fields, read 2026-12-11), whose example sends 15,500 of 200,000 as a whole 8.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_WINDOW_TOKENS, canonicalModelId, compactWindowTokens, contextFill, isAtLeast, isNative1m,
  statusLineContextFill, variableWindow,
} from '../../src/core/compact-window.mjs';

const CURRENT = '2.1.334';
const FABLE = { modelId: 'claude-fable-5-2', modelWindowTokens: 1_000_000, version: CURRENT };
const window = (session) => compactWindowTokens({ ...FABLE, ...session });

test('auto is 400K on a current native 1M model from Claude Code 2.1.334', () => {
  assert.equal(AUTO_WINDOW_TOKENS, 400_000);
  assert.equal(window({}), 400_000);
});

// Claude Code 2.1.354 made Opus 5.6 and Sonnet 5.6 the defaults: native 1M models on `auto`, and a
// window saved for the 5.5 of the family does not carry over to them, while `autoCompactWindow`
// holds for every model (https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md, 2.1.354;
// https://code.claude.com/docs/en/model-config#default-auto-compact-thresholds, read 2026-12-22).
test('Opus 5.6 and Sonnet 5.6 compact at 400K by default', () => {
  assert.equal(window({ modelId: 'claude-opus-5-6', version: '2.1.354' }), 400_000);
  assert.equal(window({ modelId: 'claude-sonnet-5-6', version: '2.1.354' }), 400_000);
});

test('a window saved for Opus 5.5 is not the window of Opus 5.6, one set for every model is', () => {
  const opus56 = { modelId: 'claude-opus-5-6', version: '2.1.354' };
  assert.equal(window({ ...opus56, settings: [{ modelSettings: { 'claude-opus-5-5': { autoCompactWindow: 700_000 } } }] }), 400_000);
  assert.equal(window({ ...opus56, settings: [{ autoCompactWindow: 500_000 }] }), 500_000);
});

test('before 2.1.334, and with no version known, auto stays the model window', () => {
  assert.equal(window({ version: '2.1.333' }), 1_000_000);
  assert.equal(window({ version: null }), 1_000_000);
  assert.equal(window({ version: '2.2.0' }), 400_000);
});

test('a model without a native 1M window compacts at its own window', () => {
  assert.equal(window({ modelId: 'claude-opus-4-6[1m]' }), 1_000_000);
  assert.equal(window({ modelId: 'claude-sonnet-4-6', modelWindowTokens: 200_000 }), 200_000);
  assert.equal(window({ modelId: 'my-gateway-opus' }), 1_000_000);
});

test('a native 1M model held to 200K (CLAUDE_CODE_DISABLE_1M_CONTEXT) compacts at 200K', () => {
  assert.equal(window({ modelWindowTokens: 200_000 }), 200_000);
});

test('the model window unknown leaves the window unknown', () => {
  assert.equal(window({ modelWindowTokens: null }), null);
  assert.equal(window({ modelWindowTokens: 0 }), null);
});

test('the model entry in modelSettings sets the window, matched by the canonical name', () => {
  const settings = [{ modelSettings: { 'claude-opus-5-5': { autoCompactWindow: 500_000 } } }];
  assert.equal(window({ modelId: 'claude-opus-5-5[1m]', settings }), 500_000);
  assert.equal(window({ modelId: 'claude-opus-5-5-20261101', settings }), 500_000);
  assert.equal(window({ modelId: 'claude-fable-5-2', settings }), 400_000);
});

test('in one file the model entry wins over the top-level key, and "auto" means the tuned window', () => {
  const file = { autoCompactWindow: 200_000, modelSettings: { 'claude-fable-5-2': { autoCompactWindow: 'auto' } } };
  assert.equal(window({ settings: [file] }), 400_000);
  assert.equal(window({ modelId: 'claude-sonnet-5', settings: [file] }), 200_000);
});

test('the file of highest precedence that sets a window decides it', () => {
  const managed = {};
  const local = { autoCompactWindow: 300_000 };
  const user = { modelSettings: { 'claude-fable-5-2': { autoCompactWindow: 1_000_000 } } };
  assert.equal(window({ settings: [managed, local, {}, user] }), 300_000);
  assert.equal(window({ settings: [managed, {}, {}, user] }), 1_000_000);
});

test('a window set below 100K or not a number is not a setting', () => {
  assert.equal(window({ settings: [{ autoCompactWindow: 99_999 }] }), 400_000);
  assert.equal(window({ settings: [{ autoCompactWindow: 100_000 }] }), 100_000);
  assert.equal(window({ settings: [{ autoCompactWindow: '500k' }] }), 400_000);
});

test('a window above the model window is capped at it', () => {
  assert.equal(window({ modelWindowTokens: 200_000, settings: [{ autoCompactWindow: 500_000 }] }), 200_000);
});

test('the variable outranks every settings file', () => {
  const settings = [{ autoCompactWindow: 300_000 }];
  assert.equal(window({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }, settings }), 200_000);
});

test('the variable is raised to 100K, lowered to 1M, and ignored when it is no size', () => {
  assert.equal(variableWindow('200', CURRENT), 100_000);
  assert.equal(variableWindow('99999', CURRENT), 100_000);
  assert.equal(variableWindow('100001', CURRENT), 100_001);
  assert.equal(variableWindow('1000001', CURRENT), 1_000_000);
  assert.equal(variableWindow('lots', CURRENT), null);
  assert.equal(variableWindow('', CURRENT), null);
  assert.equal(variableWindow(undefined, CURRENT), null);
  assert.equal(window({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: 'lots' }, settings: [{ autoCompactWindow: 300_000 }] }), 300_000);
});

test('k and M suffixes count from 2.1.304 and are ignored before', () => {
  assert.equal(variableWindow('200k', '2.1.304'), 200_000);
  assert.equal(variableWindow('1M', '2.1.304'), 1_000_000);
  assert.equal(variableWindow('200k', '2.1.303'), null);
});

test('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE keeps the default window of a native 1M model at 1M', () => {
  assert.equal(window({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80' } }), 1_000_000);
  assert.equal(window({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80' }, settings: [{ autoCompactWindow: 300_000 }] }), 300_000);
});

test('auto-compaction turned off measures against the model window', () => {
  assert.equal(window({ env: { DISABLE_AUTO_COMPACT: '1' } }), 1_000_000);
  assert.equal(window({ env: { DISABLE_COMPACT: '1' } }), 1_000_000);
  assert.equal(window({ settings: [{ autoCompactEnabled: false }] }), 1_000_000);
  assert.equal(window({ settings: [{ autoCompactEnabled: true }, { autoCompactEnabled: false }] }), 400_000);
  assert.equal(window({ env: { DISABLE_AUTO_COMPACT: '0' } }), 400_000);
});

test('the native 1M models are the Fable models, Sonnet 5+, Haiku 5.5+ and Opus 4.7+', () => {
  assert.equal(isNative1m('claude-fable-5-2'), true);
  assert.equal(isNative1m('claude-sonnet-5'), true);
  assert.equal(isNative1m('claude-sonnet-4-6'), false);
  assert.equal(isNative1m('claude-haiku-5-5'), true);
  assert.equal(isNative1m('claude-haiku-4-5'), false);
  assert.equal(isNative1m('claude-opus-4-7'), true);
  assert.equal(isNative1m('claude-opus-4-6'), false);
  assert.equal(isNative1m('claude-opus-5-5[1m]'), true);
  assert.equal(isNative1m('us.anthropic.claude-opus-5-5-v1:0'), true);
  assert.equal(isNative1m(null), false);
});

test('a model id reads as its canonical name', () => {
  assert.equal(canonicalModelId('claude-opus-5-5[1m]'), 'claude-opus-5-5');
  assert.equal(canonicalModelId('claude-opus-5-5-20261101'), 'claude-opus-5-5');
  assert.equal(canonicalModelId('us.anthropic.claude-opus-5-5-v1:0'), 'claude-opus-5-5');
  assert.equal(canonicalModelId('my-gateway-opus'), null);
});

test('versions compare part by part', () => {
  assert.equal(isAtLeast('2.1.334', [2, 1, 334]), true);
  assert.equal(isAtLeast('2.1.333', [2, 1, 334]), false);
  assert.equal(isAtLeast('2.1.1000', [2, 1, 334]), true);
  assert.equal(isAtLeast('3.0.0', [2, 1, 334]), true);
  assert.equal(isAtLeast('next', [2, 1, 334]), false);
});

test('the fill is measured against the compaction window: 367k of 400k is 91.75%', () => {
  // model-config: on auto at 400K compaction runs at about 367K, which the status line reads as 37%.
  const reported = { usedTokens: 367_000, windowTokens: 1_000_000, percent: 37 };
  assert.deepEqual(contextFill(reported, 400_000), { usedTokens: 367_000, windowTokens: 400_000, percent: 91.75 });
});

test('the fill stays as reported when the window is the model window or unknown', () => {
  const reported = { usedTokens: 543_000, windowTokens: 1_000_000, percent: 54 };
  assert.equal(contextFill(reported, 1_000_000), reported);
  assert.equal(contextFill(reported, null), reported);
});

test('a session already past the compaction window is measured against the model window', () => {
  const reported = { usedTokens: 400_001, windowTokens: 1_000_000, percent: 40 };
  assert.equal(contextFill(reported, 400_000), reported);
  assert.deepEqual(contextFill({ ...reported, usedTokens: 400_000 }, 400_000), { usedTokens: 400_000, windowTokens: 400_000, percent: 100 });
});

test('without a token count the fill comes from the reported percentage', () => {
  const reported = { usedTokens: null, windowTokens: 1_000_000, percent: 20 };
  assert.deepEqual(contextFill(reported, 400_000), { usedTokens: 200_000, windowTokens: 400_000, percent: 50 });
  const empty = { usedTokens: null, windowTokens: 1_000_000, percent: null };
  assert.equal(contextFill(empty, 400_000), empty);
});

const SHARE_OF_COMPACT = '2.1.336';
const statusFill = (reported, compactTokens) => statusLineContextFill(reported, compactTokens, SHARE_OF_COMPACT);

test('before 2.1.336, and with no version known, the status line percentage counts against the model window', () => {
  const reported = { usedTokens: 300_000, windowTokens: 1_000_000, percent: 30 };
  assert.deepEqual(statusLineContextFill(reported, 400_000, '2.1.335'), { usedTokens: 300_000, windowTokens: 400_000, percent: 75 });
  assert.deepEqual(statusLineContextFill(reported, 400_000, null), { usedTokens: 300_000, windowTokens: 400_000, percent: 75 });
});

test('from 2.1.336 a reported percentage the worked-out window gives keeps that window, to the token', () => {
  // 367K of 400K is 91.75%, which Claude Code sends as a whole 92.
  assert.deepEqual(statusFill({ usedTokens: 367_000, windowTokens: 1_000_000, percent: 92 }, 400_000),
    { usedTokens: 367_000, windowTokens: 400_000, percent: 91.75 });
});

test('from 2.1.336 a reported percentage the worked-out window cannot give names the window Claude Code compacts at', () => {
  // 300K sent as 30% is a 1M window: an account the 400K default has not reached yet.
  assert.deepEqual(statusFill({ usedTokens: 300_000, windowTokens: 1_000_000, percent: 30 }, 400_000),
    { usedTokens: 300_000, windowTokens: 1_000_000, percent: 30 });
  // 150K sent as 50% is a 300K window, one that no file the plugin reads sets.
  assert.deepEqual(statusFill({ usedTokens: 150_000, windowTokens: 1_000_000, percent: 50 }, 400_000),
    { usedTokens: 150_000, windowTokens: 300_000, percent: 50 });
});

test('a worked-out window less than one point from the whole reported percentage is the same window', () => {
  // 203,960 of 400K is 50.99%, which Claude Code may send as 50 or 51.
  assert.deepEqual(statusFill({ usedTokens: 203_960, windowTokens: 1_000_000, percent: 50 }, 400_000),
    { usedTokens: 203_960, windowTokens: 400_000, percent: 50.99 });
});

test('a worked-out window a whole point from the reported percentage is another window', () => {
  // 204K of 400K is 51%; sent as 50 it is a window of 204K × 100 / 50 = 408K.
  assert.deepEqual(statusFill({ usedTokens: 204_000, windowTokens: 1_000_000, percent: 50 }, 400_000),
    { usedTokens: 204_000, windowTokens: 408_000, percent: 50 });
});

test('the window a reported percentage names is never larger than the model window', () => {
  // 25K of 1M is 2.5%; sent as 2 it would name 1.25M, more than the model has.
  assert.deepEqual(statusFill({ usedTokens: 25_000, windowTokens: 1_000_000, percent: 2 }, 400_000),
    { usedTokens: 25_000, windowTokens: 1_000_000, percent: 2 });
});

test('from 2.1.336 a session past the worked-out window is measured against the window Claude Code raised', () => {
  // 450K sent as 90% runs on a 500K window, not on the model's 1M.
  assert.deepEqual(statusFill({ usedTokens: 450_000, windowTokens: 1_000_000, percent: 90 }, 400_000),
    { usedTokens: 450_000, windowTokens: 500_000, percent: 90 });
});

test('from 2.1.336, before Claude Code sends a percentage, the fill is measured against the worked-out window', () => {
  assert.deepEqual(statusFill({ usedTokens: 100_000, windowTokens: 1_000_000, percent: null }, 400_000),
    { usedTokens: 100_000, windowTokens: 400_000, percent: 25 });
});

test('a reported 0% that the worked-out window cannot give names no window, and the worked-out one stays', () => {
  // 1,500 of a 100K window is 1.5%; a 0 would put the window at infinity.
  assert.deepEqual(statusFill({ usedTokens: 1_500, windowTokens: 1_000_000, percent: 0 }, 100_000),
    { usedTokens: 1_500, windowTokens: 100_000, percent: 1.5 });
});

test('from 2.1.336 with no window worked out, the reported percentage names the window', () => {
  assert.deepEqual(statusFill({ usedTokens: 150_000, windowTokens: null, percent: 50 }, null),
    { usedTokens: 150_000, windowTokens: 300_000, percent: 50 });
});

test('from 2.1.336 without a token count the reported percentage is taken against the worked-out window', () => {
  assert.deepEqual(statusFill({ usedTokens: null, windowTokens: 1_000_000, percent: 50 }, 400_000),
    { usedTokens: 200_000, windowTokens: 400_000, percent: 50 });
});
