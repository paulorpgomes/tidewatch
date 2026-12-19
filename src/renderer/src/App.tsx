import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionInfo } from '../../shared/types'
import { loadTabs, saveTabs } from './lib/saved-tabs'
import { matchShortcut } from './lib/shortcuts'
import Sidebar from './components/Sidebar'
import Resizer from './components/Resizer'
import TerminalView from './components/TerminalView'

export interface Session {
  id: string
  exited: boolean
  /** Folder it was opened in, until the first report of the current one arrives. */
  startFolder?: string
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

  const [restored, setRestored] = useState(false)
  const restoring = useRef(false)
  useEffect(() => {
    if (restoring.current) return
    restoring.current = true
    const { folders, active } = loadTabs()
    Promise.all(
      folders.map(async (cwd) => ({
        id: await window.api.pty.create({ cwd, cols: 100, rows: 30 }),
        exited: false,
        startFolder: cwd
      }))
    )
      .then((tabs) => {
        setSessions((list) => [...tabs, ...list])
        setActiveId((cur) => cur ?? tabs[active]?.id ?? null)
      })
      .catch((err) => console.error('could not reopen tabs:', err))
      .finally(() => setRestored(true))
  }, [])

  useEffect(() => {
    if (!restored) return
    const open = sessions.filter((s) => !s.exited)
    saveTabs({
      folders: open.map((s) => s.info?.cwd ?? s.startFolder ?? ''),
      active: Math.max(
        0,
        open.findIndex((s) => s.id === activeId)
      )
    })
  }, [restored, sessions, activeId])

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

  // Ctrl+W deletes a word in most shells, so a slip must not kill a running agent.
  const asking = useRef(false)
  const closeFromKeyboard = useCallback(
    async (id: string) => {
      if (asking.current) return
      asking.current = true
      const ok = await window.api.pty.confirmClose(id).finally(() => (asking.current = false))
      if (ok) close(id)
    },
    [close]
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const shortcut = matchShortcut(e)
      if (!shortcut) return
      // Capture phase: keep the key from also reaching the terminal.
      e.preventDefault()
      e.stopPropagation()
      if (shortcut.type === 'new') {
        if (!e.repeat) create()
      } else if (shortcut.type === 'close') {
        if (activeId && !e.repeat) closeFromKeyboard(activeId)
      } else if (sessions.length) {
        const current = sessions.findIndex((s) => s.id === activeId)
        const index =
          shortcut.type === 'go'
            ? shortcut.index
            : (current + shortcut.step + sessions.length) % sessions.length
        if (sessions[index]) select(sessions[index].id)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [sessions, activeId, create, closeFromKeyboard, select])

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
