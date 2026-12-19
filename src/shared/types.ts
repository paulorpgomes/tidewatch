export interface CreateSessionRequest {
  cwd?: string
  cols: number
  rows: number
}

export type AgentKind = 'shell' | 'claude' | 'codex' | 'opencode' | 'gemini' | 'grok'

export const AGENT_LABELS: Record<AgentKind, string> = {
  shell: 'Terminal',
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  gemini: 'Gemini',
  grok: 'Grok'
}

export interface SessionInfo {
  agent: AgentKind
  /** Absolute cwd of the foreground process (falls back to the shell's cwd). */
  cwd?: string
  /** Pretty model name, e.g. "Opus 5.5". Only known for some agents. */
  model?: string
  /** "working": a command/agent is producing output. "idle": waiting for you. */
  status: 'idle' | 'working'
}

export interface UsageWindow {
  /** 0-100, as reported by Claude Code. */
  usedPercentage: number
  /** Epoch milliseconds when the window resets. */
  resetsAt: number
}

export interface UsageSnapshot {
  fiveHour?: UsageWindow
  sevenDay?: UsageWindow
  /** When Claude Code last wrote the data (epoch ms). */
  updatedAt: number
}

/**
 * Who owns Claude Code's statusLine, our source of usage data.
 * active: Tidewatch. foreign: another app or the user. off: nobody.
 * unavailable: Claude Code not found, or its settings.json is unreadable.
 */
export type StatusLineState = 'active' | 'foreign' | 'off' | 'unavailable'
