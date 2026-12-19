import type { UsageWindow } from '../shared/types'

/** resets_at can jitter by a few seconds between reports of the same window. */
const SAME_WINDOW_TOLERANCE_MS = 60_000

/** Number (epoch seconds, as Claude Code sends) or ISO string (schema-drift tolerance). */
export function parseResetsAt(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw * 1000
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw)
    return Number.isFinite(ms) ? ms : undefined
  }
  return undefined
}

/**
 * Accepts `used_percentage` and, if Claude Code ever renames it, the OAuth-shaped
 * `utilization` (also 0-100). Without a usable reset time we can't show a countdown, so skip.
 */
export function parseWindow(raw: unknown): UsageWindow | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const used = [r.used_percentage, r.utilization].find(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  )
  const resetsAt = parseResetsAt(r.resets_at)
  if (used === undefined || resetsAt === undefined) return undefined
  return { usedPercentage: used, resetsAt }
}

export interface WindowMergeState {
  current?: UsageWindow
  /** A lower reading in the same window, waiting for a second matching report. */
  pendingDrop?: number
}

/**
 * Several Claude sessions can write the same file, and an idle one may still report an older
 * snapshot. Within one window usage only grows, so we ignore older windows and downward blips.
 * A genuine drop (e.g. a manual reset) persists, so it is accepted when reported twice in a row.
 */
export function mergeWindow(
  state: WindowMergeState,
  next: UsageWindow | undefined
): WindowMergeState {
  const prev = state.current
  if (!next) return state
  if (!prev) return { current: next }

  const resetDelta = next.resetsAt - prev.resetsAt
  if (resetDelta > SAME_WINDOW_TOLERANCE_MS) return { current: next } // a newer window began
  if (resetDelta < -SAME_WINDOW_TOLERANCE_MS) return state // stale report from an older window

  if (next.usedPercentage >= prev.usedPercentage) return { current: next }
  if (state.pendingDrop !== undefined && Math.abs(state.pendingDrop - next.usedPercentage) < 0.5) {
    return { current: next }
  }
  return { current: prev, pendingDrop: next.usedPercentage }
}
