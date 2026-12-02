// Expected values come from Claude Code's documentation, read 2026-12-02:
// https://code.claude.com/docs/en/model-config#context-window-and-auto-compaction (auto is 400K on
// current native 1M models from 2.1.334; the variable is raised to 100K and lowered to 1M; a
// window is capped at the model's), https://code.claude.com/docs/en/settings-reference
// (`modelSettings.<model>.autoCompactWindow` over the top-level key in one file; the file of
// highest precedence decides; `autoCompactEnabled`), https://code.claude.com/docs/en/env-vars.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_WINDOW_TOKENS, canonicalModelId, compactWindowTokens, contextFill, isAtLeast, isNative1m, variableWindow,
} from '../../src/core/compact-window.mjs';

const CURRENT = '2.1.334';
const FABLE = { modelId: 'claude-fable-5-2', modelWindowTokens: 1_000_000, version: CURRENT };
const window = (session) => compactWindowTokens({ ...FABLE, ...session });

test('auto is 400K on a current native 1M model from Claude Code 2.1.334', () => {
  assert.equal(AUTO_WINDOW_TOKENS, 400_000);
  assert.equal(window({}), 400_000);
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
