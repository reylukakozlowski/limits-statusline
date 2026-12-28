# Limits Status Line

![Limits Status Line: a Claude Code status line for the 5-hour and weekly usage limits, with the context, 7-day and 5-hour lines of a sample session](assets/banner.png)

A Claude Code status line plugin for your claude.ai plan's **5-hour and weekly usage limits**. It
answers, at a glance, "how close am I to my limits, and will I hit them before they reset?": for
the 5-hour and the weekly (7-day) limit it shows the usage now and where your current pace takes
it by the reset, the time and clock time of the reset, and the pace itself. When that pace would
pass 100% before the window resets, the limit turns red and says when it runs out. Next to the
limits it shows the session's cost, model time, prompt-cache hit ratio and how long the cache stays
warm, effort and lines changed, the project, git branch and model, and how full the context
window is. The banner above shows the five lines of a sample session.

It works in both places Claude Code runs on your computer, on macOS, Linux and Windows alike:

- **Terminal** — the classic status line at the bottom of the screen; the context history is a
  braille line.
- **Claude desktop app (Code tab)** — a band above the prompt, drawn by the plugin's mod in the
  app's monospaced face, with the context history as a real vector line.

It is a Claude Code plugin only: claude.ai chat and Cowork have no status line, so it adds nothing
there.

## Requirements

| Feature | Needs |
|---|---|
| Operating system | One that [Claude Code supports](https://code.claude.com/docs/en/setup#system-requirements): macOS 13+, Windows 10 1809+ or Linux. The automated tests run on macOS, Linux (Ubuntu) and Windows ([Tests workflow](.github/workflows/tests.yml)) |
| Terminal status line | Claude Code with status line support and **Node.js 20+** on `PATH` (on macOS, for example, from [nodejs.org](https://nodejs.org/en/download), Homebrew or nvm) |
| Branch in the header | `git` 2.15 or later on `PATH`; on macOS it comes with the Xcode Command Line Tools (`xcode-select --install`). Where git is missing, too slow or refuses the folder, the branch is read from the repository's `.git/HEAD`, without the `*` for uncommitted changes; `no git` means the folder is in no repository |
| Desktop band | Claude Code 2.1.290 or later (the desktop app updates its own copy); the monospaced face from 2.1.299. No Node.js needed |
| Weekly (7-day) and 5-hour limits | A claude.ai Pro, Max or Ultra subscription; the limits appear after the session's first response. Verified Ultra accounts have no 5-hour limit ([Ultra plan](https://support.claude.com/en/articles/17728952)), so they get no `5h` line |
| Spend limit (`usd`) | A [Claude apps gateway with a spend limit](https://code.claude.com/docs/en/claude-apps-gateway-spend-limits); the line needs Claude Code 2.1.251+, and the amounts in dollars need 2.1.284+ on both Claude Code and the gateway and are shown in the terminal only |
| Prompt-cache ratio in the terminal | Exact with Claude Code 2.1.251+, estimated from the last request on older versions |

## Install

Install it from one source only, Anthropic's directory or GitHub, so that one copy draws the line.

### From Anthropic's directory

Once the plugin is listed in [Anthropic's directory](https://claude.ai/directory), add **Limits
Status Line** in claude.ai under **Customize → Plugins**, or browse the directory with
`/plugin directory` in Claude Code 2.1.287 or later. Claude Code loads it at the next session start
as `limits-statusline@synced`.

### From GitHub

From a shell, on any Claude Code version with plugins:

```bash
claude plugin marketplace add reylukakozlowski/limits-statusline
claude plugin install limits-statusline@sealoop
```

Newer versions can do both steps in one line: `/plugin install limits-statusline --marketplace
reylukakozlowski/limits-statusline` inside a session (Claude Code 2.1.275+), or
`claude plugin install limits-statusline --marketplace reylukakozlowski/limits-statusline` from a
shell (2.1.292+). In the desktop app: click **+** next to the prompt box, then **Plugins**,
**Add marketplace** with `reylukakozlowski/limits-statusline`, then add **limits-statusline**.

### Turn on the terminal status line

A plugin cannot switch the status line on by itself, so run this once in Claude Code:

```text
/limits-statusline:setup
```

It writes `statusLine` into your `settings.json` (in `CLAUDE_CONFIG_DIR` when you set one, else
`~/.claude`). Your previous status line, if you had one, is saved and comes back with
`/limits-statusline:setup --uninstall`. Add `--dry-run` to see what would change without writing
anything. The command runs only when you type it, and Claude Code pre-approves only the plugin's
own setup script for it. The desktop band needs no setup.

### Uninstall

Run `/limits-statusline:setup --uninstall` **before** removing the plugin: it puts your previous
status line back (or removes the entry). Then remove the plugin where you added it: in claude.ai
under **Customize → Plugins** for the directory, or with
`claude plugin uninstall limits-statusline@sealoop` for GitHub. Removing or disabling the plugin
first leaves `settings.json` pointing at a runtime that no longer exists, so the bottom line goes
blank; your saved status line is still in `~/.claude/limits-statusline/previous-statusline.json`
and the command above restores it as long as the plugin is installed.

## Use cases

1. **Turn the status line on, after a look at what changes.** Type
   `/limits-statusline:setup --dry-run`: it prints the `statusLine` command it would write and
   writes nothing. Then type `/limits-statusline:setup`: it writes the entry, saves the status line
   you had, and the status lines appear at the bottom of the terminal after your next message.
2. **See whether the 5-hour limit runs out before it resets.** Work as usual and read the `5h`
   line:

   ```
   5h  ■■■■■■■■■■■□□□□□ 70% → 117%  ↻ 2h00m 16:20      ↗ 23.3%/h  ⚠ 100% in 1h17m
   ```

   Over the last half hour you used 23.3% an hour. At that pace the two hours left until the
   reset at 16:20 add about 47%, so the window would end near 117%: the line is red, and the
   limit runs out in 1h17m, well before the reset. That is the moment to switch to a smaller
   model or a lower effort, or to plan the rest of the work around the reset. Slow down and the
   pace, the projection and the colour follow within half an hour. Below 80% projected the line
   is green, from 80% to 100% yellow.
3. **Keep the context window in view during a long session.** The `ctx` bar shows how full the
   context is against the auto-compact window, the size at which Claude Code compacts the
   conversation, with the tokens used and that window (`300k/400k`), and the line next to it shows
   how it moved. Since Claude Code 2.1.334 a current model with a 1M window compacts near 400K by
   default ([model configuration](https://code.claude.com/docs/en/model-config#compaction-near-400k-on-a-1m-model)),
   so a bar against the full 1M would read about 37% when the conversation compacts; this one
   reads about 92%. When the bar turns red (above 80%), `/compact` or `/clear` before Claude Code
   compacts on its own.
4. **Put your old status line back.** Type `/limits-statusline:setup --uninstall`: it restores the
   status line you had before setup, or removes the entry if you had none.
5. **Choose where the band appears.** Open `/config` (or the plugin's settings in the desktop app)
   and set `band` to `all` to draw the band in the terminal too, or to `off` to keep only the status
   line at the bottom.

## What the numbers mean

| Item | Source | Meaning |
|---|---|---|
| cost | `cost.total_cost_usd` | Session cost in US dollars with two decimals, estimated by Claude Code at list price; resets on `/clear` |
| `5h40m` | `cost.total_api_duration_ms` | Model time: how long the session waited for the model's responses, not how long it has been open. A subagent's requests count, a background subagent's too; commands, tests and background shells do not. `/clear` starts it over. The desktop band times each model request it is shown the same way |
| `cache 99%` | `prompt_cache.hit_ratio` | Share of input tokens served from the prompt cache |
| `52m` / `cold` | `prompt_cache.expires_at` | How long the prompt cache stays warm without a new prompt (yellow in its last 5 minutes), or that it went cold and the next prompt rebuilds it |
| `xhigh` | `effort.level` | Reasoning effort of the session (desktop: shown after the first request) |
| `fast` | `fast_mode` | Shown in yellow while [fast mode](https://code.claude.com/docs/en/fast-mode) is on, which costs more than standard speed (terminal only) |
| `+156 -23` | `cost.total_lines_added`, `total_lines_removed` | Lines of code added and removed in the session (terminal only) |
| `ctx 75% 300k/400k` | `context_window` | Context fill against the auto-compact window (see below); the line shows how it moved during the session |
| `7d` / `5h` | `rate_limits` | The weekly (7-day) and 5-hour plan limits: usage now `→` projected at the reset, `↻` time and clock time of the reset, `↗` pace, `⚠` when the limit runs out before the reset (for the week, after how much work). A window the account has not been sent for a week has no line |
| `usd` | `rate_limits.spend_limit` | Behind a Claude apps gateway: the share of your spend limit used (past 100% once exceeded), your spend and the limit in dollars when the gateway sends them (terminal only), and `↻` the reset of its period. No pace or projection |

**Pace** is how fast the usage grew recently, shown per hour: over the last **30 minutes** for the
5-hour limit and over the last **24 hours** for the 7-day limit, so the 7-day pace includes your
nights and days off. The **projection** (`→`) extends that pace to the reset:
it answers "where do I end up if I keep going like this?". The plan's limits are shared by every
session and by claude.ai, so the pace counts all of them: each session adds the figures it
receives to a small shared history, and the line always shows the newest figure any session saw.
A pace needs readings over at least half of that look-back, because the projection multiplies it
by all the time left: without readings from before it, a new 5-hour window has no pace in its
first 15 minutes and a new week none in its first 12 hours (`→ —`, `↗ —`). When you work on
across a reset, the pace carries on from the previous window. Without any history yet the pace
is the average since the window opened. A large drop within a window is
taken as a limit reset given on claude.ai, and usage counts again from there.

For the 7-day limit the projection leaves out the last night before the reset, **02:00–07:00** on
your computer's clock, as hours in which the usage does not grow: a week that resets at 07:00 is,
in practice, over at 02:00. At 66% and 1%/h, 36 hours before a reset at 07:00, the projection is
97% (31 hours of work), not 102%. Once that night has begun, the projection runs to the reset
again, for whoever works on through it. The `↻` countdown always shows the reset itself, and
without a known time zone nothing is left out.

Colours: green below 80% projected, yellow from 80% to 100%, **red above 100%** or when the limit
is used up; then `⚠ 100% in 1h17m` says when it runs out at the current pace. For the 7-day limit
that time is counted in **work**: `⚠ 100% in ~26m of work`. A week is used up in the hours you
work, a few a day, and the pace of the last 24 hours counts the nights and breaks too: with 1%
left it can say "in 3h26m" of a limit that half an hour of work uses up. So the plugin keeps
when your sessions worked (five-minute marks, taken from the time of each response) and divides
the usage of the last 24 hours by that time. The figure is an estimate, hence the `~`: Claude
Code reports the usage in whole percents, so near the end of the limit the real time can be
shorter, and usage on claude.ai or on another computer is counted while its time is not, which
also makes the figure err on the early side. Until an hour of work is on record the line shows
the time on the clock instead, with the night before the reset skipped. The reset's clock time is in your computer's time zone, with the weekday
when it is more than a day away. On a narrow screen the clock time goes first, then the `⚠` part.
The context bar is green below 50%, orange to 80% and red above. The context line is scaled from
its lowest to its highest point, so it shows the shape of the trend; the percentage next to the
bar is the absolute figure.

**The auto-compact window.** Claude Code does not tell status lines the window the session
compacts at, so the plugin works it out the way the
[model configuration page](https://code.claude.com/docs/en/model-config#set-the-auto-compact-window)
describes it: the variable `CLAUDE_CODE_AUTO_COMPACT_WINDOW` first, then the first settings file
(managed, the project's `.claude/settings.local.json`, its `.claude/settings.json`, your
`settings.json`) that sets `autoCompactWindow` for the model under `modelSettings` (which
`/autocompact` saves) or for every model, and otherwise `auto`: 400K on a current model with a
native 1M window (the Fable models, Sonnet 5 and later, Haiku 5.5, Opus 4.7 and later) from Claude
Code 2.1.334, the model's whole window before that, for other models and when
`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` is set. With auto-compaction off (`autoCompactEnabled: false`,
`DISABLE_AUTO_COMPACT=1` or `DISABLE_COMPACT=1`) the bar measures against the model's window.
From Claude Code 2.1.336 the percentage it sends status lines counts against the window it
compacts at, as a whole number ([context window fields](https://code.claude.com/docs/en/statusline#context-window-fields);
before 2.1.336 it counted against the model's window), so in the terminal that percentage has the
last word: the window worked out stays while it gives the same whole percentage, and otherwise the
bar shows Claude Code's percentage with the window it points to. In the desktop app the band asks
Claude Code for the window itself, the one `/context` measures against, and works it out as above
only on a Claude Code that does not answer.

In the desktop app Claude Code 2.1.333 and later tell the band when the prompt cache expires, and
the countdown runs to that time, as in the terminal. On older versions the countdown is worked
out from the last response: its cache writes say
whether they were made for five minutes or for an hour, and the countdown runs that long. Until a
response has said so, and on Claude Code versions that do not report it, the band assumes what
Claude Code documents: an hour on a plan within its limits and five minutes otherwise, unless
`promptCacheTtl` or a prompt-cache variable says else. Lines changed and fast mode are shown in
the terminal only, because the desktop app does not give plugins either.

## Settings

| Option | Values | Default |
|---|---|---|
| `band` | `desktop` (band only in the desktop app), `all` (also in the terminal), `off` | `desktop` |

Change it in `/config` or in the plugin's settings in the desktop app. Set `NO_COLOR=1` to print
the terminal status line without colours.

## Privacy: what the plugin runs, reads and writes

Everything stays on your computer. The plugin makes no network requests, sends no telemetry, uses
no credentials, and stores no prompts or responses. The only file contents it keeps are the
backup copy of your `settings.json` that setup makes. Folder paths and branch names, which it
reads and shows, can contain your name; [PRIVACY.md](PRIVACY.md) has the full statement.

Its data folder is `~/.claude/plugins/data/limits-statusline-<source>/`: `-synced` when you added
it from the directory, `-sealoop` when you added it from GitHub.

- **Status line** (terminal): reads the JSON Claude Code passes on stdin, runs
  `git -c core.fsmonitor=false --no-optional-locks status --porcelain=v2 --branch --untracked-files=no`
  in the working folder (`core.fsmonitor=false`, so git starts no file monitor that a repository's
  own configuration names; `--no-optional-locks`, so it never takes git's index lock) with a
  1-second time limit,
  and keeps a small context history per session, the fill percentages only, in the data folder's
  `history/` (pruned after 7 days). Where git gives no answer, it reads the branch from the
  repository's `.git/HEAD`, as the band does. To know the auto-compact window, it reads the
  variables `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`,
  `DISABLE_AUTO_COMPACT` and `DISABLE_COMPACT`, and the settings files that can set the window
  (the managed `managed-settings.json` and `managed-settings.d/`, the project's
  `.claude/settings.local.json` and `.claude/settings.json`, and your `settings.json`), of which it
  uses only `autoCompactWindow`, `modelSettings.<model>.autoCompactWindow` and
  `autoCompactEnabled`.
- **Plan limit history** (status line and desktop band alike): the 5-hour and 7-day percentages
  with their time and reset time, each session's last figures, when each of the two windows
  was last reported, and when your sessions worked (the start and end of each stretch, to five
  minutes), in `~/.claude/limits-statusline/limit-history.json`. The readings are kept
  for 1 hour (5-hour) and 48 hours (7-day), the times of work for 48 hours. A figure a session reports for the first time may be an old one, so the status line
  stamps it with the time the session's transcript was last written (the file's time only, never
  its contents).
- **Setup** (`/limits-statusline:setup`): copies the status line runtime (the plugin's own
  `src/core` and `src/terminal`) into the data folder, because the plugin's install folder changes
  with every update and the command in `settings.json` must not. It writes `statusLine` to
  `settings.json` (atomically, through a symlink if it is one) as `node` running that copy, and
  keeps your previous status line and a copy of the previous `settings.json` in
  `~/.claude/limits-statusline/`. It refuses to touch a settings file that is not valid JSON.
- **SessionStart hook**: after setup has run, refreshes the runtime copy after a plugin update and
  rebuilds it if it went missing; before setup it does nothing. On a computer without Node.js it
  cannot run and ends without an error, so sessions start as usual.
- **Desktop band** (mod): draws the same lines above the prompt and redraws once a minute so the
  reset countdowns stay current. Every call it makes to Claude Code is in `src/desktop/band.mjs`.
  - **The one program it runs, and why:**
    `git --no-optional-locks status --porcelain=v2 --branch --untracked-files=no`, in the session's
    folder (`--no-optional-locks`, so it never takes git's index lock) with a 1.5-second time
    limit, written out whole in the code, options included. It runs when the
    session starts and each time Claude Code reports new session figures, to show the branch and,
    with `*`, whether tracked files have uncommitted changes. `git status` only reads the
    repository on your computer and contacts no remote. Nothing the band reads is passed to it:
    the command and its options are fixed. Where the command gives no answer (no `git`, a git that
    fails or takes too long, or Claude Code runs no commands there), the band reads the branch
    from the session's own `.git/HEAD` file instead, looking for `.git` from the session's folder
    upward, as git does. In a git worktree `.git` is a file that names the worktree's git folder,
    and the band reads `HEAD` there, unless the file names a folder on another computer.
  - **What it reads:** the session's figures from Claude Code (context fill, plan limits, cost,
    model, working folder, session id and version); from each model request (a `turn.step` hook)
    only the effort level and, from the clock, how long the request took until its response came
    back, handing the request and the response on unchanged without looking at their text; from each finished turn only its token counts, for the cache
    ratio and the cache's lifetime; at most once a minute, the auto-compact window from Claude
    Code's count of the context (`$.session.usage({ breakdown: 'summary' })`, counted on your
    computer, of which it uses only the window), and on a Claude Code that does not give it the
    settings, of which it uses only `autoCompactWindow`, `modelSettings.<model>.autoCompactWindow`
    and `autoCompactEnabled`, the model, Claude Code's version and the variables
    `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, `DISABLE_AUTO_COMPACT` and
    `DISABLE_COMPACT`; the plan limit history file, and before it the file's version
    (`$.fs.stat`, from its size and times); where `git` gives no answer, whether Claude Code has the session
    in a git repository and the session's `.git/HEAD` (in a worktree, its `.git` file and the
    `HEAD` file in the folder it names); on a Claude Code older than 2.1.333, which does not tell
    the cache's expiry, until a turn has reported the cache's lifetime, the
    settings, of which it uses only `promptCacheTtl`, and the variables
    `FORCE_PROMPT_CACHING_5M`, `CLAUDE_CODE_PROMPT_CACHE_TTL` and `ENABLE_PROMPT_CACHING_1H`, to
    know how long the prompt cache stays warm; and `CLAUDE_CONFIG_DIR`, `USERPROFILE` and `HOME`,
    only to find the configuration folder.
  - **What it sends, and where:** nothing, and nowhere. It makes no network requests, and the
    `git status` above is the only program it starts. What it reads is drawn in the band and kept
    as described here.
  - **The one file it writes** is the plan limit history above,
    `~/.claude/limits-statusline/limit-history.json` (in `CLAUDE_CONFIG_DIR` when set): JSON with
    the plugin's own figures, which the status line and the band read as data. It is not a build,
    start-up, settings or instructions file, and no tool runs it or takes it as settings or
    instructions. The code names the file in the write itself; only its folder comes from
    `CLAUDE_CONFIG_DIR` or your home folder, as Claude Code's own configuration folder does. On
    Claude Code 2.1.333 and later the band writes the file only while it stands at the version the
    band read: when another session wrote it in between, the band reads it again and adds its
    figures to what is there now (up to three tries), so two desktop sessions measuring at once
    keep each other's readings. A status line in a terminal writes the file without that check;
    what it writes before the band's write is kept, what lands at the same instant may not be.
    Older Claude Code versions write the file plainly, as before.
  - **What it keeps:** the effort, cache counts and lifetime, time of the last response, context
    history, the auto-compact window and git state, in the state Claude Code holds for the mod during the session.

With `CLAUDE_CONFIG_DIR` set, these folders live there instead of `~/.claude`.

## Troubleshooting

- **Nothing shows in a new session** — the plugin is not installed: `claude --plugin-dir` and a
  session's hot-reloaded mods folder load it for that session only. `claude plugin list` should
  show `limits-statusline@synced` or `limits-statusline@sealoop`; if it does not, follow
  [Install](#install).
- **The terminal shows nothing** — run `/limits-statusline:setup` and check that `node --version`
  prints 20 or higher. Claude Code runs the command through `sh` on macOS and Linux, and through
  Git Bash or PowerShell on Windows; its paths use forward slashes, which all of them read.
- **The desktop band is gone after you stopped a message right after sending it** — a fault of the
  desktop app, present in Claude Desktop 20.3155.1 and reported as
  [claude-code#119828](https://github.com/anthropics/claude-code/issues/119828): its window takes
  the session for ended although it runs on, and hides what plugins draw above the prompt in it.
  The plugin still sends the band, so it cannot bring it back. Reload the window (**View → Reload**
  in the app's menu) or restart the app.
- **macOS asks to install the command line developer tools** — until they are installed,
  macOS's own `git` is only a stand-in that asks for them each time it runs, and the plugin runs
  `git status` to show the branch. Install them from that dialog or with `xcode-select --install`;
  the desktop app's isolated sessions need git as well.
- **The bottom line went blank after the plugin was removed or moved to another source** — run
  `/limits-statusline:setup` again with the plugin installed: it rebuilds the runtime copy and
  points `settings.json` at it, or use `--uninstall` to put your previous status line back.
- **`7d —`, `5h —`, or no limit line at all** — the limits arrive with the first response of a
  session and only for Pro, Max and Ultra subscribers. A limit's line is drawn only for a window
  the account has: one that Claude Code has not sent for a week (a verified Ultra account has no
  5-hour window, an API key has neither) has no line, and a window that only reset keeps its line
  as a dash until the next response. Right after installing there is no history yet, so the limit
  lines appear with the session's first response. Behind a Claude apps gateway with a spend limit,
  a `usd` line shows its share, the amounts when the gateway sends them, and the reset.
- **Before Claude Code 2.1.336 the `ctx` window may not be the one the session compacts at** — in
  the terminal it is worked out from the variables and the settings files (see
  [the auto-compact window](#what-the-numbers-mean)), so the plugin cannot see a window set for one
  launch with `claude --autocompact`, one set by managed settings that come from MDM, the Windows
  registry or the claude.ai console, or one Claude Code raised for a conversation (a resumed one
  already past it, or one whose system prompt and tools take more than about 180K). A session
  already past the window it worked out is measured against the model's whole window. Run
  `/autocompact` to see the session's window; saving it with `/autocompact <size>` lets the status
  line read it. From 2.1.336 the bar follows the percentage Claude Code sends, but when the window
  differs from the one worked out, the window shown comes from that whole percentage: at a low fill
  it is approximate (21K sent as 4% reads as `525k` of a 500K window) and it sharpens as the context
  fills.
- **`ctx` counts to `400k` again after the move to Opus 5.6 or Sonnet 5.6** — `/autocompact` saves
  the window for one model version, and Claude Code does not carry the one saved for Opus 5.5 or
  Sonnet 5.5 over to 5.6 (its [changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md),
  2.1.354), so the session compacts near 400K and the bar says so. Run `/autocompact <size>` again
  on the new model, or set `autoCompactWindow` in your `settings.json` for every model.
- **No line for the weekly Fable limit** — Claude Code has a separate weekly limit for Fable
  models (its [changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md), 2.1.323),
  but as of 2.1.354 it sends status lines and mods only the 5-hour and 7-day windows and a
  gateway's spend limit (the [status line page](https://code.claude.com/docs/en/statusline) lists
  no other), so the plugin cannot show it.
- **`7d` shows `→ —` and `↗ —` after installing** — the 7-day pace needs 12 hours of readings.
  With no history from before the weekly reset, the projection appears once the week is 12 hours
  old. Until the shared history covers a day, the pace is the average since the weekly reset,
  which early in the week counts mostly working hours, so the projection runs high at first.
- **`⚠ 100% in 3h25m` on the `7d` line, without `of work`** — the time of work needs an hour of
  work on record within the last 24 hours, so it appears after the first hour of work with this
  version. Until then the line shows the time on the clock.
- **Odd pace after switching accounts** — the shared history does not tell accounts apart; two
  accounts used in turn within a week mix their figures until the readings age out (48 hours).
- **No effort or cache shown** — older Claude Code versions do not send them; update Claude Code.

## Support

- Questions, bugs and ideas: [GitHub issues](https://github.com/reylukakozlowski/limits-statusline/issues).
- Security problems: report them privately as [SECURITY.md](SECURITY.md) describes, not in a
  public issue.
- Contact: Luka Kozlowski (SeaLoop), lukakozlowski@sealoop.com.

## Development

Tests, running a working copy in every session, and releases are described in
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT © 2026 Luka Kozlowski (SeaLoop) · lukakozlowski@sealoop.com
