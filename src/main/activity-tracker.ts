import type { AgentKind } from '../shared/types'

/** Agents pause between steps: only a silence this long counts as having stopped. */
export const SETTLE_MS = 5_000
/** Shorter bursts are usually redraws or the echo of typing. */
export const MIN_RUN_MS = 5_000

export interface Stopped {
  agent: AgentKind
  workedMs: number
}

interface Run {
  agent: AgentKind
  startedAt: number
  lastActiveAt: number
}

/** Turns "is it printing?" samples into one event when an agent stops after a stretch of work. */
export class ActivityTracker {
  private runs = new Map<string, Run>()

  sample(id: string, agent: AgentKind, working: boolean, now: number): Stopped | null {
    const run = this.runs.get(id)
    if (agent !== 'shell' && working) {
      if (run) run.lastActiveAt = now
      else this.runs.set(id, { agent, startedAt: now, lastActiveAt: now })
      return null
    }
    if (!run || now - run.lastActiveAt < SETTLE_MS) return null
    this.runs.delete(id)
    const workedMs = run.lastActiveAt - run.startedAt
    return workedMs >= MIN_RUN_MS ? { agent: run.agent, workedMs } : null
  }

  /** Typing echoes back as output, so work is counted from the last key press. */
  input(id: string, data: string, now: number): void {
    // Escape sequences are mostly automatic: focus changes, mouse moves, terminal replies.
    if (data.startsWith('\x1b')) return
    const run = this.runs.get(id)
    if (run) {
      run.startedAt = now
      run.lastActiveAt = now
    }
  }

  forget(id: string): void {
    this.runs.delete(id)
  }
}
