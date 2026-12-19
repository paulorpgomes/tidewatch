import { spawn, type IPty } from 'node-pty'
import { statSync } from 'fs'
import { homedir } from 'os'
import { randomUUID } from 'crypto'
import type { CreateSessionRequest, SessionInfo } from '../shared/types'
import { ActivityTracker, type Stopped } from './activity-tracker'
import { claudeModelFor, snapshot } from './session-monitor'

interface Callbacks {
  onData: (id: string, data: string) => void
  onExit: (id: string, exitCode: number) => void
  onInfo: (id: string, info: SessionInfo) => void
  /** An agent went quiet after a stretch of work: it finished or is waiting for the user. */
  onStopped: (session: Stopped & { id: string; cwd?: string; title?: string }) => void
}

interface Entry {
  pty: IPty
  lastDataAt: number
  lastInfo?: string
  title?: string
}

/** An agent counts as "working" if it printed something in the last few ms. */
const WORKING_WINDOW_MS = 1500
const POLL_MS = 800

function resolveCwd(cwd?: string): string {
  if (cwd) {
    try {
      if (statSync(cwd).isDirectory()) return cwd
    } catch {
      /* fall through to home */
    }
  }
  return homedir()
}

export class PtyManager {
  private ptys = new Map<string, Entry>()
  private activity = new ActivityTracker()
  private timer: NodeJS.Timeout

  constructor(private cb: Callbacks) {
    this.timer = setInterval(() => this.poll(), POLL_MS)
  }

  private poll(): void {
    const now = Date.now()
    for (const [id, entry] of this.ptys) {
      const snap = snapshot(entry.pty.pid)
      const busyCommand = snap.fgPid !== null && snap.fgPid !== entry.pty.pid
      const recentOutput = now - entry.lastDataAt < WORKING_WINDOW_MS
      const info: SessionInfo = {
        agent: snap.agent,
        cwd: snap.cwd,
        model: snap.agent === 'claude' && snap.cwd ? claudeModelFor(snap.cwd) : undefined,
        // A plain shell is "working" while a command runs; agents when they stream output.
        status: (snap.agent === 'shell' ? busyCommand : recentOutput) ? 'working' : 'idle'
      }
      const key = JSON.stringify(info)
      if (key !== entry.lastInfo) {
        entry.lastInfo = key
        this.cb.onInfo(id, info)
      }
      const stopped = this.activity.sample(id, info.agent, info.status === 'working', now)
      if (stopped) this.cb.onStopped({ ...stopped, id, cwd: info.cwd, title: entry.title })
    }
  }

  create(req: CreateSessionRequest): string {
    const id = randomUUID()
    const pty = spawn(process.env.SHELL || '/bin/bash', ['-l'], {
      name: 'xterm-256color',
      cols: Math.max(req.cols, 2),
      rows: Math.max(req.rows, 2),
      cwd: resolveCwd(req.cwd),
      env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' } as Record<
        string,
        string
      >
    })

    const entry: Entry = { pty, lastDataAt: Date.now() }
    pty.onData((d) => {
      entry.lastDataAt = Date.now()
      this.cb.onData(id, d)
    })
    pty.onExit(({ exitCode }) => {
      this.ptys.delete(id)
      this.activity.forget(id)
      this.cb.onExit(id, exitCode)
    })
    this.ptys.set(id, entry)
    return id
  }

  write(id: string, data: string): void {
    this.activity.input(id, data, Date.now())
    this.ptys.get(id)?.pty.write(data)
  }

  setTitle(id: string, title: string): void {
    const entry = this.ptys.get(id)
    if (entry) entry.title = title
  }

  resize(id: string, cols: number, rows: number): void {
    if (cols < 2 || rows < 2) return
    try {
      this.ptys.get(id)?.pty.resize(cols, rows)
    } catch {
      /* pty already closed */
    }
  }

  kill(id: string): void {
    this.ptys.get(id)?.pty.kill()
    this.ptys.delete(id)
    this.activity.forget(id)
  }

  killAll(): void {
    clearInterval(this.timer)
    for (const id of [...this.ptys.keys()]) this.kill(id)
  }
}
