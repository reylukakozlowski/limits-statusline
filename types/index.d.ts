// The $.state contract of the limits-statusline mod (checked by `claude plugin validate`).

export type LimitsTracker = {
  effort: string | null
  cache: { input: number; creation: number; read: number }
  lastTurn: { atMs: number; isCached: boolean } | null
  cacheTtl: '5m' | '1h' | null
  history: number[]
  modelTimeMs: number
  git: { isRepo: boolean; branch: string | null; isDirty: boolean } | null
  compact: { tokens: number | null; modelWindow: number | null; checkedAtMs: number } | null
}

declare module 'claude-code' {
  interface PluginState {
    'limits-statusline': { tracker: LimitsTracker }
  }
}
