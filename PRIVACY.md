# Privacy

Effective 20 October 2026. This statement covers the Limits Status Line plugin for Claude Code
(`limits-statusline`), wherever you install it from: Anthropic's directory or GitHub.

Changed 24 November 2026: the plan limit history also keeps when your sessions worked.

Changed 2 December 2026: to measure the context against the auto-compact window, the status line
reads the settings files that can set it and four more variables, and the desktop band asks
Claude Code for the window.

Limits Status Line runs entirely on your computer.

## What it collects and sends

Nothing. It makes no network requests, sends no telemetry or analytics, and shares nothing with
the author or anyone else. It uses no credentials, tokens or API keys. Your settings files can
hold some (in `env`, for example), and the plugin reads them whole in the places listed below,
uses only the fields named there, and sends none of it anywhere.

## Personal data

The plugin is not built to collect personal data, but some of what it reads and keeps can contain
it:

- Folder paths (the working folder, the configuration folder and the transcript's path) usually
  contain your user folder's name, such as `/Users/<name>`, `C:\Users\<name>` or `/home/<name>`,
  and a repository or branch name can contain a name too. The plugin shows the folder and branch
  names on your screen.
- The setup marker stores the path of the `settings.json` it changed, and setup keeps an exact
  copy of your previous `settings.json`, with whatever you put in it.
- Claude Code also passes the session's name to every status line; the plugin ignores it.

All of it stays on your computer, as the next two sections describe.

## What it reads

- What Claude Code gives every status line and mod: session cost, the time spent waiting for the
  model's responses, lines changed,
  context window fill and size, prompt-cache counts and expiry, effort, whether fast mode is on,
  model, plan limit usage and reset times, a gateway's spend limit (its share, its reset and the
  amounts in dollars), and the working folder. It does not read prompts, responses, the conversation
  history or Claude's memory. In the desktop app the band takes the effort from each model request
  (a `turn.step` hook), times the request from the clock, and hands the request and the response on
  without looking at their text.
- The time the session's transcript file was last written (its modification time only, never
  its contents), to stamp a plan limit reading with when it arrived and to mark that time as
  one in which you worked.
- From local `git`, the current branch and whether tracked files changed. Where `git` gives no
  answer (it is missing, takes too long or refuses the folder), the branch is read from the
  repository's own `.git/HEAD` instead; in a git worktree, from its `.git` file and the `HEAD`
  file in the folder that file names, never one on another computer. In the desktop app the band
  first asks Claude Code whether the session is in a repository (only the answer yes or no is
  used).
- Your `settings.json` file itself, whole, only when you run `/limits-statusline:setup` (only
  `statusLine` is changed).
- For the auto-compact window, in the terminal each time the status line is drawn: the settings
  files that can set it, whole (the managed `managed-settings.json` and `managed-settings.d/`, the
  project's `.claude/settings.local.json` and `.claude/settings.json`, and your `settings.json`;
  only `autoCompactWindow`, `modelSettings.<model>.autoCompactWindow` and `autoCompactEnabled` are
  used) and the variables `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`,
  `DISABLE_AUTO_COMPACT` and `DISABLE_COMPACT`. In the desktop app the band asks Claude Code, at
  most once a minute, for its count of the context, made on your computer, and uses only the
  window from it; on a Claude Code that does not give it, the band reads the settings as Claude
  Code has them, whole (only the same three keys are used), the model, Claude Code's version and
  the same four variables.
- In the desktop app, on a Claude Code older than 2.1.333, which does not tell the cache's expiry,
  on each redraw until a response has reported how long its cache writes last, the settings as Claude Code has them, whole (only `promptCacheTtl` is used) and the
  variables `FORCE_PROMPT_CACHING_5M`, `CLAUDE_CODE_PROMPT_CACHE_TTL` and
  `ENABLE_PROMPT_CACHING_1H`, to know how long the prompt cache stays warm; and on every redraw
  `CLAUDE_CONFIG_DIR`, `USERPROFILE` and `HOME`, to find the limit history file.

## What it writes, and for how long

Everything stays on your computer, under `~/.claude` (or `CLAUDE_CONFIG_DIR` when you set one):

| What | Where | Kept |
|---|---|---|
| Context fill history: one list of percentages per session | `plugins/data/limits-statusline-<source>/history/` | Pruned after 7 days |
| Plan limit history: the 5-hour and 7-day usage percentages with their time and reset time, each session's id with the last figures it reported, when each of the two windows was last reported, and when your sessions worked (the start and end of each stretch of work, to five minutes; not what was worked on), shared by the status line and the desktop band | `limits-statusline/limit-history.json` | Whenever a reading is added, readings older than 1 hour (5-hour) or 48 hours (7-day) are pruned except the newest of them, and sessions not seen for 48 hours or beyond the 64 most recent; whenever work is marked, stretches that ended more than 48 hours ago are pruned; the file stays until you delete it |
| A copy of the plugin's status line code with a fingerprint of that code, and a setup marker with the path of the `settings.json` setup changed | `plugins/data/limits-statusline-<source>/` | Until you uninstall the plugin |
| The desktop band's figures (effort, cache counts and lifetime, context history, the auto-compact window, git state with the branch name) | The session state Claude Code holds for the plugin's mod | For the session; the plugin keeps none of it beyond the session |
| The `statusLine` entry | `settings.json` | Until `/limits-statusline:setup --uninstall` |
| Your previous status line and an exact copy of the previous `settings.json` | `limits-statusline/` | Until you delete them; `--uninstall` uses the previous status line and removes it |

`<source>` is `synced` when you added the plugin from Anthropic's directory and `sealoop` when you
added it from GitHub. Uninstalling the plugin deletes its data folder; the `limits-statusline/`
folder stays until you delete it.

## Children

The plugin is a developer tool for Claude Code and is not directed at children.

## Contact

Questions about this statement: Luka Kozlowski (SeaLoop), lukakozlowski@sealoop.com, or a
[GitHub issue](https://github.com/reylukakozlowski/limits-statusline/issues).
