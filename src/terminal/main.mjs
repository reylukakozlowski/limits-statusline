// Entry point for the `statusLine` command: node main.mjs [--data <dir>]
import { run } from './run.mjs';

process.exitCode = await run({
  stdin: process.stdin,
  stdout: process.stdout,
  // The variables the status line uses, by name; nothing else from the environment. The last four
  // set the auto-compact window (core/compact-window.mjs).
  env: {
    NO_COLOR: process.env.NO_COLOR,
    CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR,
    COLUMNS: process.env.COLUMNS,
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW,
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: process.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE,
    DISABLE_AUTO_COMPACT: process.env.DISABLE_AUTO_COMPACT,
    DISABLE_COMPACT: process.env.DISABLE_COMPACT,
  },
  argv: process.argv.slice(2),
  nowMs: Date.now(),
});
