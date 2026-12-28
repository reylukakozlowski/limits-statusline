// The files and their order come from https://code.claude.com/docs/en/settings#settings-precedence
// and https://code.claude.com/docs/en/managed-settings (read 2026-12-02): managed, project local,
// project, user; `managed-settings.json` then `managed-settings.d/*.json` alphabetically.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SETTINGS_MAX_BYTES, managedSettingsDir, mergeSettings, readSettingsFiles } from '../../src/terminal/settings-files.mjs';

const MANAGED = '/etc/claude-code';

/** A file system of the given files; a folder lists the files directly in it. */
function fakeFiles(files) {
  const normalized = new Map(Object.entries(files).map(([path, text]) => [join(path), text]));
  return {
    readFile: (path) => {
      if (!normalized.has(join(path))) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
      return normalized.get(join(path));
    },
    listDir: (dir) => {
      const names = [...normalized.keys()].filter((path) => join(path, '..') === join(dir)).map((path) => path.slice(join(dir).length + 1));
      if (names.length === 0) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
      return names;
    },
  };
}

const read = (files, where = {}) => readSettingsFiles({
  configDir: '/home/dev/.claude', projectDir: '/work/app', platform: 'linux', ...fakeFiles(files), ...where,
});

test('the managed settings folder is the one each system documents', () => {
  assert.equal(managedSettingsDir('win32'), 'C:\\Program Files\\ClaudeCode');
  assert.equal(managedSettingsDir('darwin'), '/Library/Application Support/ClaudeCode');
  assert.equal(managedSettingsDir('linux'), '/etc/claude-code');
});

test('the files come highest precedence first: managed, project local, project, user', () => {
  const files = read({
    [`${MANAGED}/managed-settings.json`]: '{"autoCompactWindow": 1}',
    '/work/app/.claude/settings.local.json': '{"autoCompactWindow": 2}',
    '/work/app/.claude/settings.json': '{"autoCompactWindow": 3}',
    '/home/dev/.claude/settings.json': '{"autoCompactWindow": 4}',
  });
  assert.deepEqual(files.map((file) => file.autoCompactWindow), [1, 2, 3, 4]);
});

test('a missing, broken or non-object file counts as empty, and a BOM is no error', () => {
  const files = read({
    '/work/app/.claude/settings.local.json': '{ not json',
    '/work/app/.claude/settings.json': '[1, 2]',
    '/home/dev/.claude/settings.json': '\uFEFF{"autoCompactWindow": 4}',
  });
  assert.deepEqual(files, [{}, {}, {}, { autoCompactWindow: 4 }]);
});

test('no project folder and no configuration folder read nothing there', () => {
  const files = read({ '/home/dev/.claude/settings.json': '{"autoCompactWindow": 4}' }, { configDir: null, projectDir: null });
  assert.deepEqual(files, [{}, {}, {}, {}]);
});

test('managed drop-ins merge over managed-settings.json in alphabetical order, hidden and non-JSON files left out', () => {
  const [managed] = read({
    [`${MANAGED}/managed-settings.json`]: '{"autoCompactWindow": 100000, "modelSettings": {"a": {"effortLevel": "low"}}}',
    [`${MANAGED}/managed-settings.d/20-b.json`]: '{"autoCompactWindow": 300000}',
    [`${MANAGED}/managed-settings.d/10-a.json`]: '{"autoCompactWindow": 200000, "modelSettings": {"a": {"autoCompactWindow": 500000}}}',
    [`${MANAGED}/managed-settings.d/.hidden.json`]: '{"autoCompactWindow": 900000}',
    [`${MANAGED}/managed-settings.d/notes.txt`]: '{"autoCompactWindow": 800000}',
  });
  assert.deepEqual(managed, { autoCompactWindow: 300000, modelSettings: { a: { effortLevel: 'low', autoCompactWindow: 500000 } } });
});

test('merging replaces scalars and lists and merges objects', () => {
  assert.deepEqual(mergeSettings({ a: 1, list: [1], obj: { x: 1, y: 1 } }, { a: 2, list: [2], obj: { y: 2 }, more: { z: 1 } }),
    { a: 2, list: [2], obj: { x: 1, y: 2 }, more: { z: 1 } });
});

/** The project's shared settings as read from a real folder that `prepare` fills. */
function projectSettings(t, prepare) {
  const projectDir = mkdtempSync(join(tmpdir(), 'ls-settings-'));
  t.after(() => rmSync(projectDir, { recursive: true, force: true }));
  mkdirSync(join(projectDir, '.claude'));
  prepare(join(projectDir, '.claude', 'settings.json'));
  return readSettingsFiles({ configDir: null, projectDir })[2];
}

// The project's files may be anyone's, and the status line reads them at every drawing.
test('a settings file larger than any real one counts as empty', (t) => {
  const settings = { autoCompactWindow: 200_000 };
  const padded = (bytes) => JSON.stringify(settings).padEnd(bytes);
  assert.deepEqual(projectSettings(t, (file) => writeFileSync(file, padded(SETTINGS_MAX_BYTES))), settings);
  assert.deepEqual(projectSettings(t, (file) => writeFileSync(file, padded(SETTINGS_MAX_BYTES + 1))), {});
});

test('a settings file that is a link to a device is not read: it would never end', { skip: process.platform === 'win32' }, (t) => {
  assert.deepEqual(projectSettings(t, (file) => symlinkSync('/dev/zero', file)), {});
});
