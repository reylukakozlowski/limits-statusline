// One `git status` call answers both "is this a repo / which branch" and "is it dirty". Where
// git gives no answer the folder itself does: its repository's HEAD names the branch.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { dirname } from 'node:path';
import { dotGitPaths, gitDirFromFile, gitFromHead } from '../core/git-head.mjs';
import { GIT_STATUS_ARGS, NOT_A_REPO, parseGitStatus } from '../core/git-status.mjs';

export const GIT_TIMEOUT_MS = 1000;
// `core.fsmonitor` names a program that `git status` starts, and a repository's own configuration
// can set it: an unpacked archive would run its program at every drawing. Off, git looks at the
// files itself (https://git-scm.com/docs/git-config#Documentation/git-config.txt-corefsmonitor).
const NO_FILE_MONITOR = Object.freeze(['-c', 'core.fsmonitor=false']);
// Windows looks for `git` in the folder a program is started in before PATH, and the status line
// runs in the project's folder, where a git.exe may be anyone's. So git is started in Node's own
// folder and is told the project's with `-C`.
const START_FOLDER = dirname(process.execPath);
// A HEAD or a worktree's `.git` file is one short line. Anything else under that name (a pipe or
// a device, which would never finish reading, or a large file) is not read.
export const HEAD_MAX_BYTES = 4096;

/**
 * @param {string | null} cwd an absolute folder
 * @param {{ spawn?: typeof spawnSync, timeoutMs?: number,
 *           files?: Pick<typeof fs, 'existsSync' | 'statSync' | 'readFileSync'> }} [options]
 * @returns {import('../core/git-status.mjs').GitState | null} null without a folder to ask about
 */
export function probeGit(cwd, { spawn = spawnSync, timeoutMs = GIT_TIMEOUT_MS, files = fs } = {}) {
  if (typeof cwd !== 'string' || cwd === '') return null;
  const result = spawn('git', ['-C', cwd, ...NO_FILE_MONITOR, ...GIT_STATUS_ARGS], {
    cwd: START_FOLDER,
    encoding: 'utf8',
    timeout: timeoutMs,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const answer = result.error ? null : parseGitStatus({ exitCode: result.status, stdout: result.stdout });
  return answer ?? gitFromFolder(cwd, files);
}

// git is missing, took too long or refused: the nearest `.git` from the folder up says whether
// this is a repository, and its HEAD which branch; whether it is dirty stays unknown.
function gitFromFolder(cwd, files) {
  try {
    const dotGit = dotGitPaths(cwd).find((path) => files.existsSync(path));
    return dotGit === undefined ? { ...NOT_A_REPO } : gitFromHead(readHead(dotGit, files));
  } catch {
    return null;
  }
}

/** A `.git` folder holds HEAD; a `.git` file, a worktree's, names the folder that does. */
function readHead(dotGit, files) {
  const read = (path) => {
    try {
      const stat = files.statSync(path);
      return stat.isFile() && stat.size <= HEAD_MAX_BYTES ? files.readFileSync(path, 'utf8') : null;
    } catch {
      return null;
    }
  };
  const head = read(`${dotGit}/HEAD`);
  if (head !== null) return head;
  const gitDir = gitDirFromFile(read(dotGit), dotGit);
  return gitDir === null ? null : read(`${gitDir}/HEAD`);
}
