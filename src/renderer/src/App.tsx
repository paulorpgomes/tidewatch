import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionInfo } from '../../shared/types'
import Sidebar from './components/Sidebar'
import Resizer from './components/Resizer'
import TerminalView from './components/TerminalView'

export interface Session {
  id: string
  exited: boolean
  info?: SessionInfo
  /** Raw terminal title (OSC 0/2) last set by the program running in the pty. */
  title?: string
  /** Its agent stopped while another tab was open. */
  attention?: boolean
}

const SIDEBAR_KEY = 'tidewatch.sidebarWidth'
const SIDEBAR_DEFAULT = 260
const SIDEBAR_MIN = 180
const SIDEBAR_MAX = 520

function loadSidebarWidth(): number {
  const n = Number(localStorage.getItem(SIDEBAR_KEY))
  return Number.isFinite(n) && n >= SIDEBAR_MIN && n <= SIDEBAR_MAX ? n : SIDEBAR_DEFAULT
}

function App(): React.JSX.Element {
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth)

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, String(sidebarWidth))
  }, [sidebarWidth])

  const [sessions, setSessions] = useState<Session[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)

  useEffect(
    () =>
      window.api.pty.onInfo((id, info) =>
        setSessions((list) => list.map((s) => (s.id === id ? { ...s, info } : s)))
      ),
    []
  )

  useEffect(
    () =>
      window.api.pty.onExit((id) =>
        setSessions((list) => list.map((s) => (s.id === id ? { ...s, exited: true } : s)))
      ),
    []
  )

  const activeRef = useRef(activeId)
  useEffect(() => {
    activeRef.current = activeId
  }, [activeId])

  const select = useCallback((id: string) => {
    setActiveId(id)
    setSessions((list) => list.map((s) => (s.id === id ? { ...s, attention: false } : s)))
  }, [])

  useEffect(() => {
    const offStopped = window.api.pty.onStopped((id) => {
      if (id === activeRef.current) return
      setSessions((list) => list.map((s) => (s.id === id ? { ...s, attention: true } : s)))
    })
    const offActivate = window.api.pty.onActivate(select)
    return () => {
      offStopped()
      offActivate()
    }
  }, [select])

  const setTitle = useCallback((id: string, title: string) => {
    window.api.pty.setTitle(id, title)
    setSessions((list) => list.map((s) => (s.id === id ? { ...s, title } : s)))
  }, [])

  const create = useCallback(async () => {
    // Initial size is a guess; the terminal view fits and resizes the pty right after mount.
    const id = await window.api.pty.create({ cols: 100, rows: 30 })
    setSessions((list) => [...list, { id, exited: false }])
    setActiveId(id)
  }, [])

  const close = useCallback((id: string) => {
    window.api.pty.kill(id)
    setSessions((list) => {
      const idx = list.findIndex((s) => s.id === id)
      const next = list.filter((s) => s.id !== id)
      setActiveId((cur) => (cur === id ? (next[Math.max(0, idx - 1)]?.id ?? null) : cur))
      return next
    })
  }, [])

  return (
    <div className="app">
      <Sidebar
        width={sidebarWidth}
        sessions={sessions}
        activeId={activeId}
        onSelect={select}
        onClose={close}
        onNew={create}
      />
      <Resizer
        width={sidebarWidth}
        min={SIDEBAR_MIN}
        max={SIDEBAR_MAX}
        defaultWidth={SIDEBAR_DEFAULT}
        onChange={setSidebarWidth}
      />
      <main className="main">
        {sessions.length === 0 && (
          <div className="empty">Clique em “+ Novo terminal” para começar</div>
        )}
        {sessions.map((s) => (
          <TerminalView key={s.id} ptyId={s.id} active={s.id === activeId} onTitle={setTitle} />
        ))}
      </main>
    </div>
  )
}

export default App
