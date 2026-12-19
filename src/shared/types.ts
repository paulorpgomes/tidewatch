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
