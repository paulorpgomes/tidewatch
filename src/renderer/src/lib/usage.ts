import type { UsageWindow } from '../../../shared/types'

export const FIVE_HOUR_MS = 5 * 60 * 60 * 1000
export const SEVEN_DAY_MS = 7 * 24 * 60 * 60 * 1000

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/** "12 dias 21 h", "12 h 28 min", "45 min". */
export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'agora'
  if (ms >= DAY) {
    const d = Math.floor(ms / DAY)
    const h = Math.floor((ms % DAY) / HOUR)
    return `${d} ${d === 1 ? 'dia' : 'dias'}${h ? ` ${h} h` : ''}`
  }
  const h = Math.floor(ms / HOUR)
  const m = Math.floor((ms % HOUR) / MIN)
  if (h) return `${h} h ${m} min`
  return `${Math.max(m, 1)} min`
}

/** "há 2 min", "agora". */
export function formatAgo(ms: number): string {
  if (ms < MIN) return 'agora'
  if (ms < HOUR) return `há ${Math.floor(ms / MIN)} min`
  if (ms < DAY) return `há ${Math.floor(ms / HOUR)} h`
  return `há ${Math.floor(ms / DAY)} d`
}

/** "sáb., 12:00" */
export function formatResetAt(epochMs: number): string {
  return new Date(epochMs).toLocaleString('pt-BR', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export type PaceLevel = 'ok' | 'under' | 'over'

export interface Pace {
  level: PaceLevel
  /** Where usage "should" be if spread evenly across the window (0-100). */
  expectedPct: number
  /** Linear projection of usage at reset, capped at 999. null when too early to tell. */
  projectedPct: number | null
  message: string
}

/** How far off the even pace (in percentage points) before we call it under/over. */
const TOLERANCE = 8
/** Don't project in the first slice of a window: the ratio is too noisy. */
const MIN_ELAPSED = 0.05

/**
 * Compares actual usage against an even burn across the window.
 * `now` and the window length are parameters so this is easy to test.
 */
export function computePace(win: UsageWindow, windowMs: number, now: number): Pace {
  const remaining = Math.max(0, win.resetsAt - now)
  const elapsed = Math.min(1, Math.max(0, 1 - remaining / windowMs))
  const expectedPct = elapsed * 100
  const used = win.usedPercentage
  const projectedPct = elapsed >= MIN_ELAPSED ? Math.min(999, used / elapsed) : null

  const when = formatResetAt(win.resetsAt)
  if (used >= 100) {
    return {
      level: 'over',
      expectedPct,
      projectedPct,
      message: `Limite atingido. Libera em ${formatRemaining(remaining)} (${when}).`
    }
  }
  if (used < expectedPct - TOLERANCE) {
    const left = Math.max(0, 100 - used)
    return {
      level: 'under',
      expectedPct,
      projectedPct,
      message: `Abaixo do ritmo: sobram ${Math.round(left)}% e reseta em ${formatRemaining(remaining)} (${when}). Dá para usar mais!`
    }
  }
  if (used > expectedPct + TOLERANCE) {
    return {
      level: 'over',
      expectedPct,
      projectedPct,
      message: `Acima do ritmo: pode acabar antes do reset (${when}). Vá com calma.`
    }
  }
  return {
    level: 'ok',
    expectedPct,
    projectedPct,
    message: `No ritmo. Reseta em ${formatRemaining(remaining)} (${when}).`
  }
}
