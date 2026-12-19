import { folderName, taskSummary } from '../shared/session-label'
import { AGENT_LABELS, type UsageSnapshot } from '../shared/types'
import { formatResetAt } from '../shared/usage'
import type { Stopped } from './activity-tracker'

/** Only work long enough for the user to have moved on is worth a notification. */
export const MIN_NOTIFY_MS = 60_000
/** Agents stopping this close together share one notification. */
export const GROUP_MS = 10_000
const WEEK_NOTICE_MS = 24 * 60 * 60 * 1000
const MIN_LEFT_PCT = 20
/** resets_at can jitter between reports of the same week. */
const SAME_WEEK_MS = 60 * 60 * 1000

export interface NotifierDeps {
  /** True while the user is looking at Tidewatch; nothing is shown then. */
  isFocused: () => boolean
  /** Shows a silent notification and returns a function that dismisses it. */
  show: (title: string, body: string, onClick: () => void) => () => void
  /** Brings the window up, on the given session if any. */
  open: (sessionId?: string) => void
  /** Reset time of the last week we notified about, kept across restarts. */
  loadNotifiedWeek: () => number | undefined
  saveNotifiedWeek: (resetsAt: number) => void
  home: string
}

export interface StoppedSession extends Stopped {
  id: string
  cwd?: string
  title?: string
}

export class Notifier {
  private group: { sessions: StoppedSession[]; at: number; dismiss: () => void } | null = null

  constructor(private deps: NotifierDeps) {}

  agentStopped(session: StoppedSession, now: number): void {
    if (session.workedMs < MIN_NOTIFY_MS || this.deps.isFocused()) return

    const recent = this.group && now - this.group.at < GROUP_MS ? this.group.sessions : []
    const sessions = [...recent.filter((s) => s.id !== session.id), session]
    if (recent.length) this.group?.dismiss()

    const folder = (s: StoppedSession): string => folderName(s.cwd, this.deps.home)
    const [title, body] =
      sessions.length === 1
        ? [
            `${AGENT_LABELS[session.agent]} parou em ${folder(session)}`,
            taskSummary(session.agent, session.title) ?? ''
          ]
        : [`${sessions.length} agentes pararam`, sessions.map(folder).join(', ')]
    const dismiss = this.deps.show(title, body, () => this.deps.open(session.id))
    this.group = { sessions, at: now, dismiss }
  }

  /** Once a week, in its last day, when a good part of the credits is still unused. */
  checkWeek(usage: UsageSnapshot | null, now: number): void {
    const week = usage?.sevenDay
    if (!week || this.deps.isFocused()) return
    const remaining = week.resetsAt - now
    const left = 100 - Math.round(week.usedPercentage)
    if (remaining <= 0 || remaining > WEEK_NOTICE_MS || left <= MIN_LEFT_PCT) return

    const notified = this.deps.loadNotifiedWeek()
    if (notified !== undefined && Math.abs(notified - week.resetsAt) < SAME_WEEK_MS) return
    this.deps.saveNotifiedWeek(week.resetsAt)
    this.deps.show(
      `Ainda dá para usar ${left}% da semana`,
      `Reseta ${formatResetAt(week.resetsAt)}.`,
      () => this.deps.open()
    )
  }

  /** The user is back: pending agent notifications are no longer news. */
  windowFocused(): void {
    this.group?.dismiss()
    this.group = null
  }
}
