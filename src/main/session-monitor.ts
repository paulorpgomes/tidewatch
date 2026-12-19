import {
  readFileSync,
  readlinkSync,
  openSync,
  readSync,
  closeSync,
  statSync,
  readdirSync
} from 'fs'
import { homedir } from 'os'
import { join, basename } from 'path'
import type { AgentKind } from '../shared/types'

const AGENT_NAMES: AgentKind[] = ['claude', 'codex', 'opencode', 'gemini', 'grok']

export interface ProcSnapshot {
  fgPid: number | null
  agent: AgentKind
  cwd?: string
}

function safe<T>(fn: () => T): T | undefined {
  try {
    return fn()
  } catch {
    return undefined
  }
}

/** Foreground process group of the pty, read from /proc/<shellPid>/stat (field 8, tpgid). */
function foregroundPid(shellPid: number): number | null {
  const stat = safe(() => readFileSync(`/proc/${shellPid}/stat`, 'utf8'))
  if (!stat) return null
  // comm may contain spaces/parens; fields after the last ")" are well-formed.
  const rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  const tpgid = Number(rest[5])
  return Number.isFinite(tpgid) && tpgid > 0 ? tpgid : null
}

function detectAgent(pid: number): AgentKind {
  const candidates: string[] = []
  const comm = safe(() => readFileSync(`/proc/${pid}/comm`, 'utf8').trim())
  if (comm) candidates.push(comm)
  const exe = safe(() => readlinkSync(`/proc/${pid}/exe`))
  // Native Claude Code builds live under .../claude/versions/<ver>, so match path segments too.
  if (exe) candidates.push(...exe.split('/'))
  const cmdline = safe(() => readFileSync(`/proc/${pid}/cmdline`, 'utf8'))
  if (cmdline) {
    // Node-based CLIs run as `node /path/to/codex ...`: look at the first two args.
    for (const arg of cmdline.split('\0').slice(0, 2)) candidates.push(basename(arg))
  }
  for (const c of candidates) {
    const name = c.toLowerCase()
    const hit = AGENT_NAMES.find((a) => name === a || name === `${a}.js`)
    if (hit) return hit
  }
  return 'shell'
}

/** Short name of a running program, e.g. "vim". */
export const processName = (pid: number): string | undefined =>
  safe(() => readFileSync(`/proc/${pid}/comm`, 'utf8').trim())

export function snapshot(shellPid: number): ProcSnapshot {
  const fgPid = foregroundPid(shellPid)
  const agent = fgPid && fgPid !== shellPid ? detectAgent(fgPid) : 'shell'
  const cwd =
    safe(() => readlinkSync(`/proc/${fgPid ?? shellPid}/cwd`)) ??
    safe(() => readlinkSync(`/proc/${shellPid}/cwd`))
  return { fgPid, agent, cwd }
}

/** "claude-opus-5-5" -> "Opus 5.5"; "claude-sonnet-4-5-20250929" -> "Sonnet 4.5". */
export function prettyClaudeModel(id: string): string {
  const parts = id
    .replace(/^claude-/, '')
    .split('-')
    .filter((p) => !/^\d{8}$/.test(p))
  const name = parts.filter((p) => !/^\d+$/.test(p))
  const nums = parts.filter((p) => /^\d+$/.test(p))
  const label = name.map((n) => n[0].toUpperCase() + n.slice(1)).join(' ')
  return nums.length ? `${label} ${nums.join('.')}` : label
}

const modelCache = new Map<string, { mtime: number; model?: string }>()

/** Reads the most recent assistant model from Claude Code's local session logs for this cwd. */
export function claudeModelFor(cwd: string): string | undefined {
  const dir = join(homedir(), '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
  const files = safe(() => readdirSync(dir).filter((f) => f.endsWith('.jsonl')))
  if (!files?.length) return undefined

  let newest: { path: string; mtime: number } | undefined
  for (const f of files) {
    const path = join(dir, f)
    const mtime = safe(() => statSync(path).mtimeMs)
    if (mtime !== undefined && (!newest || mtime > newest.mtime)) newest = { path, mtime }
  }
  if (!newest) return undefined

  const cached = modelCache.get(newest.path)
  if (cached && cached.mtime === newest.mtime) return cached.model

  // Only read the tail: session logs can be huge.
  const TAIL = 256 * 1024
  const text = safe(() => {
    const fd = openSync(newest!.path, 'r')
    try {
      const size = statSync(newest!.path).size
      const len = Math.min(size, TAIL)
      const buf = Buffer.alloc(len)
      readSync(fd, buf, 0, len, size - len)
      return buf.toString('utf8')
    } finally {
      closeSync(fd)
    }
  })
  const matches = text ? [...text.matchAll(/"model":"([^"]+)"/g)].map((m) => m[1]) : []
  const id = matches.reverse().find((m) => m.startsWith('claude-'))
  const model = id ? prettyClaudeModel(id) : undefined
  modelCache.set(newest.path, { mtime: newest.mtime, model })
  return model
}
