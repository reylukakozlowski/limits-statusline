// Runs under `claude plugin test` (Claude Code ≥ 2.1.299): the mod loaded by the engine itself,
// with the session's figures answered by the test's own hooks, which sit beneath the plugin.
import { expect, mock, test } from 'claude-code/testing'

const NOW = 1_800_000_000_000
const iso = (ms: number) => new Date(ms).toISOString()

const USAGE = {
  startedAt: NOW - 20_400_000,
  context: { tokens: 543_000, window: 1_000_000, percent: 54 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 12, resetsAt: iso(NOW + 15_000_000) },
    { kind: 'seven_day', percentUsed: 39, resetsAt: iso(NOW + 274_200_000) },
  ],
  cost: { usd: 20.33 },
}

const PROPS = { hasSurvey: false, isWorking: false, maxRows: 8, bodyColumns: 120 } as never

const HOME_DIR = '/home/dev'
const HISTORY_FILE = `${HOME_DIR}/.claude/limits-statusline/limit-history.json`

// The shared limit history lives in `files`, never in the real configuration folder. The engine
// hands hooks absolute paths by the rules of the platform it runs on, so the fixtures are POSIX
// paths, absolute on Linux and macOS ('C:/Users/dev' is not); Windows puts a rooted path on the
// current drive, with backslashes ('E:\home\dev'), so files are keyed with forward slashes and no drive.
const fileKey = (path: string) => path.replace(/\\/g, '/').replace(/^[A-Za-z]:(?=\/)/, '')
const failing = async () => { throw new Error('denied') }

type Answers = {
  processRun?: ($: any, e: any) => Promise<unknown>, files?: Record<string, string>, folders?: string[], cwd?: string,
  asked?: string[], refuse?: boolean, writeFails?: boolean, usage?: Record<string, unknown>, now?: () => number,
  breakdown?: Record<string, unknown>, settings?: Record<string, unknown>, clock?: 'own' | 'mock',
  onUsage?: (args: any) => void, versioned?: Versioned,
}

// A file system that answers versions, as Claude Code 2.1.333+ does: `fs.stat` gives each file's
// version, and a write on a version lands only while the file still stands at it.
type Versioned = { versions: Record<string, number>, beforeWrite?: (path: string) => void, writes: { ifVersion?: number }[] }

function answerVersions(on: any, files: Record<string, string>, { versions, beforeWrite = () => {}, writes }: Versioned) {
  on('fs.stat', async ($: any, e: any) => {
    const path = fileKey(e.path)
    // A stub that throws is skipped; `deny` makes the call reject, as the engine's ENOENT does.
    if (!Object.hasOwn(files, path)) return { deny: `fs.stat ${e.path} failed: ENOENT` }
    return { value: { size: (files[path] ?? '').length, version: versions[path] ?? 1 } }
  })
  on('fs.write', async ($: any, e: any) => {
    const path = fileKey(e.path)
    writes.push({ ifVersion: e.ifVersion })
    beforeWrite(path)
    const current = Object.hasOwn(files, path) ? versions[path] ?? 1 : 0
    if (e.ifVersion !== undefined && e.ifVersion !== current) return { value: { isSet: false, version: current } }
    files[path] = e.text
    versions[path] = current + 1
    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: current + 1 } }
  })
}

function answerSession(on: any, {
  processRun, files = {}, folders = [], cwd = `${HOME_DIR}/daily-claude`, asked = [], refuse = false, writeFails = false,
  usage = USAGE, now = () => NOW, breakdown, settings = {}, clock = 'own', onUsage = () => {}, versioned,
}: Answers = {}) {
  if (versioned) answerVersions(on, files, versioned)
  // A breakdown only when one is asked for and the test gives one, as an older engine answers none.
  on('session.usage', async ($: any, e: any) => {
    onUsage(e)
    return { value: e?.breakdown && breakdown ? { ...usage, context: { ...(usage.context as object), breakdown } } : usage }
  })
  on('session.model', async () => ({ value: 'claude-opus-5-5' }))
  on('session.cwd', async () => ({ value: cwd }))
  on('session.id', async () => ({ value: 'session-under-test' }))
  // `mock`: the test answers $.clock with mock.clock, timers included.
  if (clock === 'own') on('clock.now', async () => ({ value: now() }))
  on('session.version', async () => ({ value: { version: '2.1.299' } }))
  on('env.get', refuse ? failing : async ($: any, e: any) => ({ value: e.name === 'USERPROFILE' ? HOME_DIR : undefined }))
  on('settings.read', refuse ? failing : async () => ({ value: settings }))
  on('fs.exists', refuse ? failing : async ($: any, e: any) => {
    const path = fileKey(e.path)
    asked.push(path)
    return { value: Object.hasOwn(files, path) || folders.includes(path) }
  })
  if (!versioned) on('fs.write', writeFails ? failing : async ($: any, e: any) => {
    files[fileKey(e.path)] = e.text
    return { value: undefined }
  })
  on('process.run', processRun ?? (async () => ({
    value: { exitCode: 128, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  })))
  on('session.measure', async ($: any, e: any) => ({ changed: e.changed }))
  on('turn.complete', async ($: any, e: any) => ({ text: e.answer, usage: e.usage }))
  // Stands in for the engine's own band, so a test can tell "passed to the engine" from "drew".
  on('ui.render', { component: 'AbovePrompt' }, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return h(Text, null, 'engine band')
  })
}

const mount = ($: any, surface: 'desktop' | 'terminal') =>
  $.ui.mount({ plugin: 'limits-statusline', surface, component: 'AbovePrompt', props: PROPS })

test('draws the five lines in the desktop band', async ($, on) => {
  answerSession(on)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /7d/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /\$20\.33/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Opus 5\.5/ })).toBeDefined()
  await ui.unmount()
})

test('leaves the terminal to the classic status line by default', async ($, on) => {
  answerSession(on)
  const ui = await mount($, 'terminal')
  expect(await ui.find({ type: 'Text', text: /7d/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /engine band/ })).toBeDefined()
  await ui.unmount()
})

test('band=all draws in the terminal too', { options: { band: 'all' } }, async ($, on) => {
  answerSession(on)
  const ui = await mount($, 'terminal')
  expect(await ui.find({ type: 'Text', text: /7d/ })).toBeDefined()
  await ui.unmount()
})

test('band=off draws nothing on desktop', { options: { band: 'off' } }, async ($, on) => {
  answerSession(on)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /7d/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /engine band/ })).toBeDefined()
  await ui.unmount()
})

test('yields to the engine while a survey is shown', async ($, on) => {
  answerSession(on)
  const ui = await $.ui.mount({
    plugin: 'limits-statusline', surface: 'desktop', component: 'AbovePrompt',
    props: { hasSurvey: true, isWorking: false, maxRows: 8, bodyColumns: 120 } as never,
  })
  expect(await ui.find({ type: 'Text', text: /engine band/ })).toBeDefined()
  await ui.unmount()
})

const measure = ($: any, percent: number) =>
  $.session.measure({ context: { tokens: percent * 10_000, window: 1_000_000, percent }, rateLimits: [], changed: ['context'] })

test('draws the context history as an SVG line in the monospaced face on desktop', async ($, on) => {
  answerSession(on)
  await measure($, 40)
  await measure($, 54)
  const ui = await mount($, 'desktop')
  const chart = await ui.find({ type: 'Svg' })
  expect(chart).toBeDefined()
  expect(String(chart?.props.source)).toContain('<polyline')
  expect((await ui.find({ type: 'Text', text: /543k/ }))).toBeDefined()
  const row = await ui.find({ type: 'Text', text: /\$20\.33/ })
  expect(row?.props.mono).toBe(true)
  await ui.unmount()
})

// Claude Code 2.1.334 compacts a current 1M model near 400K, and its breakdown names that window
// as `rawMaxTokens` (https://code.claude.com/docs/en/model-config and the mods API declarations).
const AT_300K = { ...USAGE, context: { tokens: 300_000, window: 1_000_000, percent: 30 } }

test('measures the context against the auto-compact window Claude Code names', async ($, on) => {
  answerSession(on, { usage: AT_300K, breakdown: { rawMaxTokens: 400_000, autocompactSource: 'model-default' } })
  await measure($, 30)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /75%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /300k\/400k/ })).toBeDefined()
  await ui.unmount()
})

test('without a breakdown measures the context against the window the settings set', async ($, on) => {
  answerSession(on, { usage: AT_300K, settings: { autoCompactWindow: 500_000 } })
  await measure($, 30)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /300k\/500k/ })).toBeDefined()
  await ui.unmount()
})

test('before any measurement the context is measured against the model window', async ($, on) => {
  answerSession(on, { usage: AT_300K, breakdown: { rawMaxTokens: 400_000 } })
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /300k\/1\.0M/ })).toBeDefined()
  await ui.unmount()
})

// Claude Code 2.1.334 can raise session.start twice for a mod whose plugin finished loading after
// the session started (its changelog); the band still redraws once a minute, not twice.
test('a session start heard twice keeps one redraw a minute', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  let draws = 0
  answerSession(on, { clock: 'mock', onUsage: (args) => { if (!args?.breakdown) draws += 1 } })
  on('session.start', () => ({ cwd: `${HOME_DIR}/daily-claude` }))
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: `${HOME_DIR}/daily-claude` } as never)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: `${HOME_DIR}/daily-claude` } as never)
  const ui = await mount($, 'desktop')
  const before = draws
  await clock.advance(60_000)
  expect(draws - before).toBe(1)
  await ui.unmount()
})

test('a session that ends stops its redraws, and /clear keeps them', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  let draws = 0
  answerSession(on, { clock: 'mock', onUsage: (args) => { if (!args?.breakdown) draws += 1 } })
  on('session.start', () => ({ cwd: `${HOME_DIR}/daily-claude` }))
  on('session.end', async ($: any, e: any) => ({ sessionId: e.sessionId }))
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: `${HOME_DIR}/daily-claude` } as never)
  const ui = await mount($, 'desktop')
  await $.session.end({ reason: 'clear', sessionId: 'session-under-test', resume: { id: 'session-under-test' } })
  // The first minute also redraws for the state /clear changed; the next one is the timer's alone.
  await clock.advance(60_000)
  const afterClear = draws
  await clock.advance(60_000)
  expect(draws - afterClear).toBe(1)
  await $.session.end({ reason: 'exit', sessionId: 'session-under-test' } as never)
  const afterEnd = draws
  await clock.advance(120_000)
  expect(draws - afterEnd).toBe(0)
  await ui.unmount()
})

test('/clear starts the line over, as a new terminal session would', async ($, on) => {
  answerSession(on)
  on('session.end', async ($: any, e: any) => ({ sessionId: e.sessionId }))
  await measure($, 40)
  await measure($, 54)
  await $.session.end({ reason: 'clear', sessionId: 'session-under-test', resume: { id: 'session-under-test' } })
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  await ui.unmount()
})

// Where `git` cannot run, the branch comes from `files` and `folders` alone: a missing file and a
// folder both refuse to be read, as they do on disk. The engine's repository root is the main
// working tree's, a worktree's too.
const MAIN_TREE = `${HOME_DIR}/daily-claude`
const WORKTREE = `${MAIN_TREE}/.claude/worktrees/feature`

type Disk = {
  files: Record<string, string>, folders?: string[], cwd: string, asked?: string[], repo?: boolean,
  processRun?: (...args: any[]) => Promise<unknown>,
}

const CLI_ONLY = async () => { throw new Error('CLI only') }
// git's exit when it will not read a repository it does not trust; "not a git repository" is 128 too.
const GIT_REFUSES = async () => ({
  value: { exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership', isStdoutTruncated: false, isStderrTruncated: false },
})

function answerWithoutGit(on: any, { files, folders = [], cwd, asked = [], repo = true, processRun = CLI_ONLY }: Disk) {
  answerSession(on, { files, folders, cwd, asked, processRun })
  on('session.repo', async () => ({ value: repo ? { root: MAIN_TREE, remote: null, internal: false, name: null } : null }))
  on('fs.read', async ($: any, e: any) => {
    const text = files[fileKey(e.path)]
    if (text === undefined) throw new Error(`cannot read ${e.path}`)
    return { value: text }
  })
}

test('reads the branch from .git/HEAD above the session folder when $.process is not available', async ($, on) => {
  answerWithoutGit(on, {
    cwd: `${MAIN_TREE}/src`,
    folders: [`${MAIN_TREE}/.git`],
    files: { [`${MAIN_TREE}/.git/HEAD`]: 'ref: refs/heads/develop\n' },
  })
  await measure($, 40)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /git develop/ })).toBeDefined()
  await ui.unmount()
})

test('reads the branch from .git/HEAD when git status fails inside a repository', async ($, on) => {
  answerWithoutGit(on, {
    cwd: `${MAIN_TREE}/src`,
    folders: [`${MAIN_TREE}/.git`],
    files: { [`${MAIN_TREE}/.git/HEAD`]: 'ref: refs/heads/develop\n' },
    processRun: GIT_REFUSES,
  })
  await measure($, 40)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /git develop/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /no git/ })).toBeUndefined()
  await ui.unmount()
})

test("in a worktree, reads the worktree's own branch through its .git file, not the main tree's", async ($, on) => {
  answerWithoutGit(on, {
    cwd: WORKTREE,
    folders: [`${MAIN_TREE}/.git`, `${MAIN_TREE}/.git/worktrees/feature`],
    files: {
      [`${MAIN_TREE}/.git/HEAD`]: 'ref: refs/heads/develop\n',
      [`${WORKTREE}/.git`]: `gitdir: ${MAIN_TREE}/.git/worktrees/feature\r\n`,
      [`${MAIN_TREE}/.git/worktrees/feature/HEAD`]: 'ref: refs/heads/feature/LS-45_worktree-head\n',
    },
  })
  await measure($, 40)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /git feature\/LS-45_worktree-head/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /git develop/ })).toBeUndefined()
  await ui.unmount()
})

test('outside a repository shows no git and looks for no .git', async ($, on) => {
  const asked: string[] = []
  answerWithoutGit(on, { cwd: `${HOME_DIR}/notes`, files: {}, asked, repo: false })
  await measure($, 40)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /no git/ })).toBeDefined()
  expect(asked.filter((path) => path.endsWith('/.git'))).toEqual([])
  await ui.unmount()
})

test('runs git status in the session folder without the index lock, and shows the branch', async ($, on) => {
  const calls: any[] = []
  answerSession(on, {
    processRun: async ($: any, e: any) => {
      calls.push(e)
      const stdout = '# branch.oid abc\n# branch.head develop\n1 .M N... a b c d e f x.mjs\n'
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    },
  })
  await measure($, 40)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /git develop/ })).toBeDefined()
  expect(calls[0].argv).toEqual(['git', '--no-optional-locks', 'status', '--porcelain=v2', '--branch', '--untracked-files=no'])
  expect(calls[0].init?.env).toBeUndefined()
  expect(calls[0].init?.timeoutMs).toBe(1500)
  expect(calls[0].init?.cwd).toBeUndefined()
  await ui.unmount()
})

// A model request as the engine raises it, answered beneath the band by `answer`.
async function step($: any, input: Record<string, unknown>) {
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...input })
  const chunks: unknown[] = []
  for (let piece = await stream.next(); ; piece = await stream.next()) {
    if (piece.done) return { chunks, result: piece.value }
    chunks.push(piece.value)
  }
}

const answerSteps = (on: any) => on('turn.step', async function* ($: any, e: any) {
  yield { kind: 'text', index: 0, text: 'the answer' }
  return { turnId: e.turnId, index: e.index, answer: 'the answer', toolUses: [] }
})

test('takes only the effort from a model request and hands its response on unchanged', async ($, on) => {
  answerSession(on)
  answerSteps(on)
  const { chunks, result } = await step($, { effort: 'xhigh' })
  expect(chunks).toEqual([{ kind: 'text', index: 0, text: 'the answer' }])
  expect(result.answer).toBe('the answer')
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /xhigh/ })).toBeDefined()
  await ui.unmount()
})

test("a subagent's request leaves the session's effort as it was", async ($, on) => {
  answerSession(on)
  answerSteps(on)
  await step($, { effort: 'xhigh' })
  await step($, { effort: 'low', agentId: 'agent-1' })
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /xhigh/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /\blow\b/ })).toBeUndefined()
  await ui.unmount()
})

// The session started 5h40m ago (USAGE.startedAt). The band times each model request itself, from
// handing it on to its response having come back: here 24 s for the main loop's, 18 s for a subagent's.
const answerStepsTaking = (on: any, clock: { time: number }) => on('turn.step', async function* ($: any, e: any) {
  clock.time += e.agentId ? 18_000 : 24_000
  yield { kind: 'text', index: 0, text: 'the answer' }
  return { turnId: e.turnId, index: e.index, answer: 'the answer', toolUses: [] }
})

test('shows the time the model requests took, a subagent\'s included, not how long the session has run', async ($, on) => {
  const clock = { time: NOW }
  answerSession(on, { now: () => clock.time })
  answerStepsTaking(on, clock)
  await step($, { effort: 'xhigh' })
  await step($, { effort: 'low', agentId: 'agent-1' })
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /42s/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /5h40m/ })).toBeUndefined()
  await ui.unmount()
})

test('a model request that fails still counts the time it took', async ($, on) => {
  const clock = { time: NOW }
  answerSession(on, { now: () => clock.time })
  on('turn.step', async function* () {
    clock.time += 9_000
    throw new Error('overloaded')
  })
  let failed = false
  try {
    await step($, { effort: 'xhigh' })
  } catch {
    failed = true
  }
  expect(failed).toBe(true)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /\$20\.33 · 9s/ })).toBeDefined()
  await ui.unmount()
})

test('/clear starts the model time over', async ($, on) => {
  const clock = { time: NOW }
  answerSession(on, { now: () => clock.time })
  answerStepsTaking(on, clock)
  on('session.end', async ($: any, e: any) => ({ sessionId: e.sessionId }))
  await step($, { effort: 'xhigh' })
  await $.session.end({ reason: 'clear', sessionId: 'session-under-test', resume: { id: 'session-under-test' } })
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /24s/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /\$20\.33 · 0s/ })).toBeDefined()
  await ui.unmount()
})

test('a history file that cannot be written leaves the band drawn', async ($, on) => {
  answerSession(on, { writeFails: true })
  await $.session.measure({ context: { tokens: 0, window: 1_000_000, percent: 54 }, rateLimits: USAGE.rateLimits, changed: ['rateLimits'] } as never)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /7d/ })).toBeDefined()
  await ui.unmount()
})

test('records the plan figures a measurement reports in the shared history', async ($, on) => {
  const files: Record<string, string> = {}
  answerSession(on, { files })
  await $.session.measure({ context: { tokens: 0, window: 1_000_000, percent: 54 }, rateLimits: USAGE.rateLimits, changed: ['rateLimits'] } as never)
  const history = JSON.parse(files[HISTORY_FILE] ?? 'null')
  expect(history.readings.fiveHour).toEqual([[NOW, 12, NOW + 15_000_000]])
  expect(history.readings.sevenDay).toEqual([[NOW, 39, NOW + 274_200_000]])
  expect(Object.keys(history.sessions)).toEqual(['session-under-test'])
})

test('writes the shared history on the version it read, and creates it only while it is absent', async ($, on) => {
  const files: Record<string, string> = {}
  const versioned: Versioned = { versions: {}, writes: [] }
  answerSession(on, { files, versioned })
  on('fs.read', async ($: any, e: any) => ({ value: files[fileKey(e.path)] ?? '' }))
  await $.session.measure({ context: { tokens: 0, window: 1_000_000, percent: 54 }, rateLimits: USAGE.rateLimits, changed: ['rateLimits'] } as never)
  expect(versioned.writes).toEqual([{ ifVersion: 0 }])
  expect(Object.keys(JSON.parse(files[HISTORY_FILE] ?? 'null').sessions)).toEqual(['session-under-test'])
})

// Another session writes the file between this one's read and its write: the write misses, and
// the band reads the file again, so the other session's figures stay.
test('a write another session got in before reads the file again and keeps both sessions', async ($, on) => {
  // The file as another session's band writes it after its measurement a minute ago.
  const otherAt = NOW - 60_000
  const other = JSON.stringify({
    version: 1,
    readings: { fiveHour: [[otherAt, 12, NOW + 15_000_000]], sevenDay: [[otherAt, 39, NOW + 274_200_000]] },
    sessions: { 'other-session': { atMs: otherAt, fiveHour: [12, NOW + 15_000_000], sevenDay: [39, NOW + 274_200_000] } },
    seenAtMs: { fiveHour: otherAt, sevenDay: otherAt },
  })
  const files: Record<string, string> = {}
  let interfered = false
  const versioned: Versioned = {
    versions: {},
    writes: [],
    beforeWrite: (path) => {
      if (interfered) return
      interfered = true
      files[path] = other
      versioned.versions[path] = 7
    },
  }
  answerSession(on, { files, versioned })
  on('fs.read', async ($: any, e: any) => ({ value: files[fileKey(e.path)] ?? '' }))
  await $.session.measure({ context: { tokens: 0, window: 1_000_000, percent: 54 }, rateLimits: USAGE.rateLimits, changed: ['rateLimits'] } as never)
  expect(versioned.writes).toEqual([{ ifVersion: 0 }, { ifVersion: 7 }])
  expect(Object.keys(JSON.parse(files[HISTORY_FILE] ?? 'null').sessions).sort()).toEqual(['other-session', 'session-under-test'])
})

// A file read while another session writes it is half a file: replacing it would lose the others' readings.
test('a shared history that cannot be read is left as it is, and the band is still drawn', async ($, on) => {
  const files: Record<string, string> = { [HISTORY_FILE]: '{ half a fi' }
  answerSession(on, { files })
  on('fs.read', async ($: any, e: any) => ({ value: files[fileKey(e.path)] ?? '' }))
  await $.session.measure({ context: { tokens: 0, window: 1_000_000, percent: 54 }, rateLimits: USAGE.rateLimits, changed: ['rateLimits'] } as never)
  expect(files[HISTORY_FILE]).toBe('{ half a fi')
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /7d/ })).toBeDefined()
  await ui.unmount()
})

test('a measurement of the context alone writes no history', async ($, on) => {
  const files: Record<string, string> = {}
  answerSession(on, { files })
  await measure($, 54)
  expect(files[HISTORY_FILE]).toBeUndefined()
})

// NOW opens a five-minute bucket: the work is marked as that bucket.
test('a measurement of the context alone marks the work once the history has plan figures', async ($, on) => {
  const stored = {
    version: 1, readings: { fiveHour: [], sevenDay: [[NOW - 600_000, 39, NOW + 274_200_000]] }, sessions: {},
    seenAtMs: { fiveHour: null, sevenDay: NOW - 600_000 },
  }
  const files: Record<string, string> = { [HISTORY_FILE]: JSON.stringify(stored) }
  answerSession(on, { files })
  on('fs.read', async ($: any, e: any) => ({ value: files[fileKey(e.path)] ?? '' }))
  await measure($, 54)
  const history = JSON.parse(files[HISTORY_FILE] ?? 'null')
  expect(history.activity).toEqual([[NOW, NOW + 300_000]])
  expect(history.readings).toEqual(stored.readings)
})

test('draws the newest shared figure and the pace of the last half hour', async ($, on) => {
  const reset = NOW + 15_000_000
  const readings = { fiveHour: [[NOW - 3_600_000, 20, reset], [NOW - 1_800_000, 30, reset], [NOW - 60_000, 45, reset]], sevenDay: [] }
  const files: Record<string, string> = { [HISTORY_FILE]: JSON.stringify({ version: 1, readings, sessions: {} }) }
  answerSession(on, { files })
  on('fs.read', async ($: any, e: any) => ({ value: files[fileKey(e.path)] ?? '' }))
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /45% → 170%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /30\.0%\/h/ })).toBeDefined()
  await ui.unmount()
})

test('shows how long the cache stays warm after a cached turn, and nothing of it after /clear', async ($, on) => {
  answerSession(on)
  on('session.end', async ($: any, e: any) => ({ sessionId: e.sessionId }))
  const usage = { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 990, model: 'm' }
  await $.turn.complete({ turnId: 't1', answer: 'done', durationMs: 1000, isAborted: false, reason: 'answer', usage } as never)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /cache 99% 1h00m/ })).toBeDefined()
  await ui.unmount()
  await $.session.end({ reason: 'clear', sessionId: 'session-under-test', resume: { id: 'session-under-test' } })
  const cleared = await mount($, 'desktop')
  expect(await cleared.find({ type: 'Text', text: /1h00m/ })).toBeUndefined()
  await cleared.unmount()
})

// Claude Code 2.1.333+ reports the cache's expiry itself (SessionPromptCache): it outranks the hour
// a cached turn would give.
test('counts the cache down to the expiry Claude Code reports', async ($, on) => {
  answerSession(on, { usage: { ...USAGE, promptCache: { isWarm: true, expiresAt: NOW + 25 * 60_000, ttl: '1h' } } })
  const usage = { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 990, model: 'm' }
  await $.turn.complete({ turnId: 't1', answer: 'done', durationMs: 1000, isAborted: false, reason: 'answer', usage } as never)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /cache 99% 25m/ })).toBeDefined()
  await ui.unmount()
})

// The session is on a plan within its limits and no variable or setting says otherwise, which
// would mean an hour: the turn's own cache write, made for five minutes, decides.
test('the cache countdown runs for the lifetime the turn\'s cache write was made for', async ($, on) => {
  answerSession(on)
  const usage = {
    input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 400, cache_read_input_tokens: 990,
    ephemeral_5m_input_tokens: 400, ephemeral_1h_input_tokens: 0, model: 'm',
  }
  await $.turn.complete({ turnId: 't1', answer: 'done', durationMs: 1000, isAborted: false, reason: 'answer', usage } as never)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /cache 71% 5m/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1h00m/ })).toBeUndefined()
  await ui.unmount()
})

// Behind a Claude apps gateway the session has a spend limit and no plan windows, and the shared
// history has never seen one: the band draws the usd line and no 7d or 5h line.
test('behind a gateway draws the spend limit and no line for the plan windows it never saw', async ($, on) => {
  const gateway = { ...USAGE, rateLimits: [{ kind: 'spend_limit', percentUsed: 63, resetsAt: iso(NOW + 15_000_000) }] }
  answerSession(on, { usage: gateway })
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /^usd/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /63%/ })).toBeDefined()
  // The labels are padded to four cells, so `5h` here is a line's label, not a time.
  expect(await ui.find({ type: 'Text', text: /^7d {2}/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^5h {2}/ })).toBeUndefined()
  await ui.unmount()
})

test('still draws the band when the environment, files and settings refuse', async ($, on) => {
  answerSession(on, { refuse: true })
  await $.session.measure({ context: { tokens: 0, window: 1_000_000, percent: 54 }, rateLimits: USAGE.rateLimits, changed: ['rateLimits'] } as never)
  const ui = await mount($, 'desktop')
  expect(await ui.find({ type: 'Text', text: /7d/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /cache 99%/ })).toBeUndefined()
  await ui.unmount()
})
