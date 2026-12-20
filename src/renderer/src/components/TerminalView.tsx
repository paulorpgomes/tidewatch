import { useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

interface Props {
  ptyId: string
  active: boolean
  onTitle: (id: string, title: string) => void
}

export default function TerminalView({ ptyId, active, onTitle }: Props): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const onTitleRef = useRef(onTitle)

  useEffect(() => {
    onTitleRef.current = onTitle
  }, [onTitle])

  useEffect(() => {
    const term = new Terminal({
      fontFamily:
        '"JetBrains Mono", "Ubuntu Sans Mono", "Ubuntu Mono", "DejaVu Sans Mono", monospace',
      fontSize: 13,
      cursorBlink: true,
      scrollback: 10000,
      theme: { background: '#000000', foreground: '#f2f2f2' }
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(hostRef.current!)
    termRef.current = term
    fitRef.current = fit

    const offData = window.api.pty.onData((id, data) => {
      if (id === ptyId) term.write(data)
    })
    const offExit = window.api.pty.onExit((id, code) => {
      if (id === ptyId) term.write(`\r\n\x1b[90m[process exited with code ${code}]\x1b[0m\r\n`)
    })
    window.api.pty.attach(ptyId)
    term.attachCustomKeyEventHandler((e) => {
      const key = e.key.toLowerCase()
      if (!e.ctrlKey || !e.shiftKey || e.altKey || (key !== 'c' && key !== 'v')) return true
      e.preventDefault()
      if (e.type === 'keydown') {
        if (key === 'v') window.api.clipboard.read().then((text) => term.paste(text))
        else if (term.hasSelection()) window.api.clipboard.write(term.getSelection())
      }
      return false
    })
    // Agents like Claude Code set the terminal title to a short description of the current task.
    const title = term.onTitleChange((t) => onTitleRef.current(ptyId, t))
    const input = term.onData((d) => window.api.pty.write(ptyId, d))
    const resize = term.onResize(({ cols, rows }) => window.api.pty.resize(ptyId, cols, rows))

    const ro = new ResizeObserver(() => {
      // Hidden panes have zero size; fitting then would shrink the pty to nothing.
      if (hostRef.current && hostRef.current.offsetWidth > 0) fit.fit()
    })
    ro.observe(hostRef.current!)

    return () => {
      ro.disconnect()
      offData()
      offExit()
      title.dispose()
      input.dispose()
      resize.dispose()
      term.dispose()
    }
  }, [ptyId])

  useEffect(() => {
    if (active) {
      fitRef.current?.fit()
      termRef.current?.focus()
    }
  }, [active])

  return (
    <div className={`term-wrap${active ? '' : ' hidden'}`}>
      <div className="term" ref={hostRef} />
    </div>
  )
}
