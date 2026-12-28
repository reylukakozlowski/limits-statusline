// The Claude Code settings files that can set the auto-compact window, read for the status line,
// highest precedence first: managed, project local, project, user
// (https://code.claude.com/docs/en/settings#settings-precedence, read 2026-12-02). Only the keys
// core/compact-window.mjs looks at matter; a file that is missing, not JSON, too large or no
// regular file counts as empty. Managed settings that come from MDM, the Windows registry or the
// claude.ai console are not files, so the status line cannot see them.

import fs from 'node:fs';
import { join } from 'node:path';
import { recordOf, textOrNull } from '../core/values.mjs';
import { readSmallFile } from './small-file.mjs';

/** Far above any settings file; a larger one counts as empty. */
export const SETTINGS_MAX_BYTES = 1024 * 1024;

/**
 * The folder of `managed-settings.json` and `managed-settings.d/` on each system
 * (https://code.claude.com/docs/en/managed-settings, read 2026-12-02).
 * @param {NodeJS.Platform} platform
 */
export function managedSettingsDir(platform) {
  if (platform === 'win32') return 'C:\\Program Files\\ClaudeCode';
  if (platform === 'darwin') return '/Library/Application Support/ClaudeCode';
  return '/etc/claude-code';
}

/**
 * @param {{ configDir: string | null, projectDir: unknown, platform?: NodeJS.Platform,
 *           readFile?: (path: string) => string, listDir?: (path: string) => string[] }} where
 * @returns {Record<string, unknown>[]} highest precedence first
 */
export function readSettingsFiles({
  configDir, projectDir, platform = process.platform,
  readFile = (path) => readSmallFile(path, SETTINGS_MAX_BYTES), listDir = (path) => fs.readdirSync(path),
}) {
  const read = (path) => readJson(path, readFile);
  const project = textOrNull(projectDir);
  const managedDir = managedSettingsDir(platform);
  return [
    managedSettings(managedDir, read, listDir),
    project ? read(join(project, '.claude', 'settings.local.json')) : {},
    project ? read(join(project, '.claude', 'settings.json')) : {},
    configDir ? read(join(configDir, 'settings.json')) : {},
  ];
}

// `managed-settings.json` first, then every `*.json` of `managed-settings.d/` in alphabetical
// order, hidden files left out, each merged over the ones before.
function managedSettings(dir, read, listDir) {
  let dropIns = [];
  try {
    dropIns = listDir(join(dir, 'managed-settings.d'))
      .filter((name) => name.endsWith('.json') && !name.startsWith('.'))
      .sort();
  } catch {
    // No drop-in folder.
  }
  return [join(dir, 'managed-settings.json'), ...dropIns.map((name) => join(dir, 'managed-settings.d', name))]
    .map(read)
    .reduce(mergeSettings, {});
}

/** Objects merged key by key, anything else replaced by the later value. */
export function mergeSettings(base, over) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const isObject = value !== null && typeof value === 'object' && !Array.isArray(value);
    merged[key] = isObject && Object.hasOwn(base, key) ? mergeSettings(recordOf(base[key]), value) : value;
  }
  return merged;
}

function readJson(path, readFile) {
  try {
    return recordOf(JSON.parse(readFile(path).replace(/^\uFEFF/, '')));
  } catch {
    return {};
  }
}
