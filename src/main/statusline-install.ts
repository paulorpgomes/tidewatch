import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'fs'
import { join } from 'path'
import type { StatusLineState } from '../shared/types'
import wrapperScript from '../../scripts/tidewatch-statusline.sh?raw'
import { CLAUDE_DIR, TIDEWATCH_DIR } from './paths'

const SETTINGS = join(CLAUDE_DIR, 'settings.json')
const SCRIPT = join(TIDEWATCH_DIR, 'statusline.sh')
const ORIGINAL_JSON = join(TIDEWATCH_DIR, 'original-statusline.json')
const ORIGINAL_CMD = join(TIDEWATCH_DIR, 'original-statusline.cmd')
/** Set on first install, so a statusLine the user later removes is not put back. */
const MARKER = join(TIDEWATCH_DIR, 'statusline.installed')

type Json = Record<string, unknown>

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)

/** Throws when the file exists but is not a JSON object: we must never overwrite it then. */
function readSettings(): Json {
  if (!existsSync(SETTINGS)) return {}
  const json: unknown = JSON.parse(readFileSync(SETTINGS, 'utf8'))
  if (!isObject(json)) throw new Error('settings.json is not a JSON object')
  return json
}

function writeSettings(settings: Json): void {
  const exists = existsSync(SETTINGS)
  // Follow symlinks so dotfile setups keep their link.
  const target = exists ? realpathSync(SETTINGS) : SETTINGS
  const mode = exists ? statSync(target).mode & 0o777 : 0o600
  if (exists) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    copyFileSync(target, `${SETTINGS}.tidewatch-backup-${stamp}`)
  }
  const tmp = `${target}.tidewatch-tmp`
  writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n', { mode })
  chmodSync(tmp, mode)
  renameSync(tmp, target)
}

function writeScript(): void {
  mkdirSync(TIDEWATCH_DIR, { recursive: true, mode: 0o700 })
  if (!existsSync(SCRIPT) || readFileSync(SCRIPT, 'utf8') !== wrapperScript) {
    // Replace atomically: a running Claude Code may be executing the old copy.
    const tmp = `${SCRIPT}.tmp`
    writeFileSync(tmp, wrapperScript)
    chmodSync(tmp, 0o700)
    renameSync(tmp, SCRIPT)
  }
}

const shellQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`

function stateOf(settings: Json): StatusLineState {
  const line = settings.statusLine
  const command = isObject(line) && typeof line.command === 'string' ? line.command : ''
  if (command.includes(SCRIPT)) return 'active'
  return line ? 'foreign' : 'off'
}

export function getStatusLineState(): StatusLineState {
  if (!existsSync(CLAUDE_DIR)) return 'unavailable'
  try {
    return stateOf(readSettings())
  } catch {
    return 'unavailable'
  }
}

export function enableStatusLine(): StatusLineState {
  const settings = readSettings()
  writeScript()
  if (stateOf(settings) !== 'active') {
    const original = settings.statusLine
    if (isObject(original) && typeof original.command === 'string') {
      writeFileSync(ORIGINAL_JSON, JSON.stringify(original, null, 2), { mode: 0o600 })
      writeFileSync(ORIGINAL_CMD, original.command, { mode: 0o600 })
    } else {
      rmSync(ORIGINAL_JSON, { force: true })
      rmSync(ORIGINAL_CMD, { force: true })
    }
    // Keep extra fields of the previous entry (e.g. padding).
    const base = isObject(original) ? original : {}
    writeSettings({
      ...settings,
      statusLine: { ...base, type: 'command', command: shellQuote(SCRIPT) }
    })
  }
  writeFileSync(MARKER, '')
  return getStatusLineState()
}

/** Puts back whatever was configured before. Leaves the file alone if it is no longer ours. */
export function disableStatusLine(): StatusLineState {
  const settings = readSettings()
  if (stateOf(settings) === 'active') {
    const next = { ...settings }
    if (existsSync(ORIGINAL_JSON)) next.statusLine = JSON.parse(readFileSync(ORIGINAL_JSON, 'utf8'))
    else delete next.statusLine
    writeFileSync(MARKER, '')
    writeSettings(next)
  }
  return getStatusLineState()
}

/**
 * Startup: set up usage tracking when the slot is free. Another app's statusLine is only
 * wrapped when the user asks for it, and one the user removed stays removed.
 */
export function autoSetupStatusLine(): void {
  try {
    const state = getStatusLineState()
    if (state === 'active') writeScript()
    else if (state === 'off' && !existsSync(MARKER)) enableStatusLine()
  } catch (err) {
    console.error('statusLine setup failed:', err)
  }
}
