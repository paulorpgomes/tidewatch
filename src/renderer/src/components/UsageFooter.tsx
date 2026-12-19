import { useEffect, useState } from 'react'
import type { UsageSnapshot, UsageWindow } from '../../../shared/types'
import claudeLogo from '../assets/agents/claude-logo.svg'
import {
  FIVE_HOUR_MS,
  SEVEN_DAY_MS,
  computePace,
  formatAgo,
  formatRemaining,
  type PaceLevel
} from '../lib/usage'

const COLLAPSED_KEY = 'tidewatch.usageCollapsed'

function useUsage(): { usage: UsageSnapshot | null; now: number; refresh: () => void } {
  const [usage, setUsage] = useState<UsageSnapshot | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    window.api.usage.get().then(setUsage)
    const off = window.api.usage.onUpdate(setUsage)
    // Keeps countdowns and "updated X ago" fresh between data updates.
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      off()
      clearInterval(t)
    }
  }, [])

  return {
    usage,
    now,
    refresh: () => {
      window.api.usage.refresh().then((u) => u && setUsage(u))
      setNow(Date.now())
    }
  }
}

/** Claude Code drops a window once its reset time has passed; treat that as unknown. */
const live = (w: UsageWindow | undefined, now: number): UsageWindow | undefined =>
  w && w.resetsAt > now ? w : undefined

function Bar({ pct, level }: { pct: number; level?: PaceLevel }): React.JSX.Element {
  return (
    <div className="bar">
      <div className={`fill ${level ?? ''}`} style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  )
}

function WindowRow({
  label,
  win,
  windowMs,
  now
}: {
  label: string
  win: UsageWindow | undefined
  windowMs: number
  now: number
}): React.JSX.Element {
  if (!win) {
    return (
      <div className="win">
        <div className="win-head">
          <span>{label}</span>
          <span className="muted">sem dados</span>
        </div>
        <Bar pct={0} />
      </div>
    )
  }
  const pace = computePace(win, windowMs, now)
  return (
    <div className="win">
      <div className="win-head">
        <span>{label}</span>
        <span>
          <span className="muted">reseta em {formatRemaining(win.resetsAt - now)}</span>{' '}
          <strong>{Math.round(win.usedPercentage)}%</strong>
        </span>
      </div>
      <Bar pct={win.usedPercentage} level={pace.level} />
      <div className={`pace ${pace.level}`}>{pace.message}</div>
    </div>
  )
}

export default function UsageFooter(): React.JSX.Element {
  const { usage, now, refresh } = useUsage()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1')

  useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
  }, [collapsed])

  const five = live(usage?.fiveHour, now)
  const seven = live(usage?.sevenDay, now)

  if (collapsed) {
    const headline = seven ?? five
    return (
      <button className="usage-chip" onClick={() => setCollapsed(false)} title="Mostrar uso">
        <img src={claudeLogo} alt="Claude" />
        <span className="muted">Uso</span>
        <strong>{headline ? `${Math.round(headline.usedPercentage)}%` : '—'}</strong>
        {headline && <span className="muted">· {formatRemaining(headline.resetsAt - now)}</span>}
        <span className="muted chev">▴</span>
      </button>
    )
  }

  return (
    <section className="usage-card">
      <header className="usage-head">
        <span className="usage-title">
          <img src={claudeLogo} alt="" /> Uso · Claude
        </span>
        <span className="usage-actions">
          <span className="muted" title="Última atualização dos dados">
            {usage ? formatAgo(now - usage.updatedAt) : ''}
          </span>
          <button className="icon-btn" title="Atualizar" onClick={refresh}>
            ⟳
          </button>
          <button className="icon-btn" title="Recolher" onClick={() => setCollapsed(true)}>
            ▾
          </button>
        </span>
      </header>
      {usage ? (
        <>
          <WindowRow label="5h" win={five} windowMs={FIVE_HOUR_MS} now={now} />
          <WindowRow label="Semanal" win={seven} windowMs={SEVEN_DAY_MS} now={now} />
        </>
      ) : (
        <div className="muted empty-usage">
          Sem dados ainda. Abra um Claude Code e mande uma mensagem.
        </div>
      )}
    </section>
  )
}
