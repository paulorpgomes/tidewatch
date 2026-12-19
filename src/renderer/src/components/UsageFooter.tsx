import { useEffect, useState } from 'react'
import type { StatusLineState, UsageSnapshot, UsageWindow } from '../../../shared/types'
import claudeLogo from '../assets/agents/claude-logo.svg'
import {
  FIVE_HOUR_MS,
  SEVEN_DAY_MS,
  computePace,
  formatAgo,
  formatRemaining,
  formatResetAt,
  usageHint,
  type Pace
} from '../../../shared/usage'

const COLLAPSED_KEY = 'tidewatch.usageCollapsed'
/** Data only moves while Claude Code is running; mention its age once it gets old. */
const STALE_MS = 10 * 60_000

const SETUP_TEXT: Record<Exclude<StatusLineState, 'active'>, string> = {
  foreign:
    'Outro app já usa a statusline do Claude Code. Dá para ler o uso e continuar repassando os dados para ele.',
  off: 'A leitura de uso está desativada.',
  unavailable: 'Não encontrei o Claude Code, ou o settings.json dele está inválido.'
}

function useUsage(): { usage: UsageSnapshot | null; now: number } {
  const [usage, setUsage] = useState<UsageSnapshot | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const update = (u: UsageSnapshot | null): void => {
      setUsage(u)
      setNow(Date.now())
    }
    window.api.usage.get().then(update)
    const off = window.api.usage.onUpdate(update)
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      off()
      clearInterval(t)
    }
  }, [])

  return { usage, now }
}

function useStatusLine(): { state: StatusLineState | null; failed: boolean; enable: () => void } {
  const [state, setState] = useState<StatusLineState | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const check = (): void => {
      window.api.statusLine.get().then(setState)
    }
    check()
    // settings.json may have been changed elsewhere while we were in the background.
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [])

  return {
    state,
    failed,
    enable: () => {
      window.api.statusLine.enable().then(
        (s) => {
          setState(s)
          setFailed(false)
        },
        () => setFailed(true)
      )
    }
  }
}

/** Claude Code drops a window once its reset time has passed; treat that as unknown. */
const live = (w: UsageWindow | undefined, now: number): UsageWindow | undefined =>
  w && w.resetsAt > now ? w : undefined

function Meter({
  label,
  win,
  pace,
  reset
}: {
  label: string
  win: UsageWindow | undefined
  pace: Pace | undefined
  reset: string
}): React.JSX.Element {
  const pct = win ? Math.round(win.usedPercentage) : 0
  return (
    <div className="meter">
      <div className="meter-head">
        <span>{label}</span>
        <span className="meter-reset">{win ? reset : 'sem dados'}</span>
        {win && <span className="meter-pct">{pct}%</span>}
      </div>
      <div className="bar">
        <div
          className={`fill${pace?.level === 'over' ? ' over' : ''}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
    </div>
  )
}

export default function UsageFooter(): React.JSX.Element {
  const { usage, now } = useUsage()
  const { state, failed, enable } = useStatusLine()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1')

  useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
  }, [collapsed])

  const needsSetup = state !== null && state !== 'active'
  const five = live(usage?.fiveHour, now)
  const seven = live(usage?.sevenDay, now)
  const fivePace = five && computePace(five, FIVE_HOUR_MS, now)
  const sevenPace = seven && computePace(seven, SEVEN_DAY_MS, now)
  const hint = usageHint(
    five && fivePace && { win: five, pace: fivePace },
    seven && sevenPace && { win: seven, pace: sevenPace }
  )
  // The window closest to its limit is the one that matters at a glance.
  const readings = [five, seven].flatMap((w) => (w ? [w.usedPercentage] : []))
  const headline = needsSetup || !readings.length ? undefined : Math.max(...readings)
  const age = usage ? now - usage.updatedAt : 0

  return (
    <section className="usage">
      <button
        className="usage-head"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((c) => !c)}
      >
        <span>Usado</span>
        <img src={claudeLogo} alt="Claude" draggable={false} />
        <span className="meter-pct">
          {headline === undefined ? '—' : `${Math.round(headline)}%`}
        </span>
        <svg className="chevron" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5 6 7.5 9 4.5" />
        </svg>
      </button>

      {!collapsed && needsSetup && (
        <div className="usage-note">
          {SETUP_TEXT[state]}
          {failed && (
            <div className="usage-error">Não consegui alterar o settings.json do Claude Code.</div>
          )}
          {state !== 'unavailable' && (
            <button className="setup-btn" onClick={enable}>
              Ativar
            </button>
          )}
        </div>
      )}

      {!collapsed && !needsSetup && headline === undefined && (
        <div className="usage-note">
          Sem dados recentes. Mande uma mensagem no Claude Code para atualizar.
        </div>
      )}

      {!collapsed && headline !== undefined && (
        <>
          <Meter
            label="5 horas"
            win={five}
            pace={fivePace}
            reset={five ? `reseta em ${formatRemaining(five.resetsAt - now)}` : ''}
          />
          <Meter
            label="Semana"
            win={seven}
            pace={sevenPace}
            reset={seven ? `reseta ${formatResetAt(seven.resetsAt)}` : ''}
          />
          {hint && <p className={`usage-hint${hint.over ? ' over' : ''}`}>{hint.text}</p>}
          {age > STALE_MS && <p className="usage-age">Atualizado {formatAgo(age)}</p>}
        </>
      )}
    </section>
  )
}
