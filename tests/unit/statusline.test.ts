import { execFileSync } from 'child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let home: string
let claude: string
let settings: string
let data: string

beforeEach(() => {
  // The space checks that the installed command is quoted properly.
  home = mkdtempSync(join(tmpdir(), 'tidewatch test-'))
  claude = join(home, '.claude')
  settings = join(claude, 'settings.json')
  data = join(home, '.config/tidewatch/statusline-input.json')
  mkdirSync(claude)
  vi.stubEnv('HOME', home)
  vi.stubEnv('XDG_CONFIG_HOME', join(home, '.config'))
  vi.stubEnv('CLAUDE_CONFIG_DIR', claude)
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

/** Paths are resolved on import, so load a fresh copy for each fake home. */
const load = (): Promise<typeof import('../../src/main/statusline-install')> => {
  vi.resetModules()
  return import('../../src/main/statusline-install')
}
const read = (): { statusLine?: { command: string; padding?: number }; model?: string } =>
  JSON.parse(readFileSync(settings, 'utf8'))
const tick = (input: string): string =>
  execFileSync('sh', ['-c', read().statusLine!.command], { input, encoding: 'utf8' })
const payload = (used: number): string =>
  JSON.stringify({ rate_limits: { five_hour: { used_percentage: used, resets_at: 1 } } })

describe('setup', () => {
  it('installs itself when no statusLine exists, keeping other settings and a backup', async () => {
    writeFileSync(settings, '{"model":"opus"}')
    const m = await load()
    m.autoSetupStatusLine()
    expect(m.getStatusLineState()).toBe('active')
    expect(read().model).toBe('opus')
    const backup = readdirSync(claude).find((f) => f.includes('tidewatch-backup'))
    expect(readFileSync(join(claude, backup!), 'utf8')).toBe('{"model":"opus"}')
  })

  it('does not come back after the user removes it', async () => {
    const m = await load()
    m.autoSetupStatusLine()
    writeFileSync(settings, '{}')
    m.autoSetupStatusLine()
    expect(m.getStatusLineState()).toBe('off')
  })

  it("leaves another app's statusLine alone until asked, then forwards to it", async () => {
    const other = { type: 'command', padding: 2, command: 'cat; echo " <- other"' }
    const source = JSON.stringify({ statusLine: other })
    writeFileSync(settings, source)
    const m = await load()
    m.autoSetupStatusLine()
    expect(readFileSync(settings, 'utf8')).toBe(source)
    expect(m.getStatusLineState()).toBe('foreign')

    expect(m.enableStatusLine()).toBe('active')
    expect(read().statusLine?.padding).toBe(2)
    expect(tick(payload(7))).toBe(`${payload(7)} <- other\n`)
    expect(readFileSync(data, 'utf8')).toBe(payload(7))
  })

  it('never overwrites an invalid settings.json', async () => {
    writeFileSync(settings, '{ broken')
    const m = await load()
    m.autoSetupStatusLine()
    expect(m.getStatusLineState()).toBe('unavailable')
    expect(() => m.enableStatusLine()).toThrow()
    expect(readFileSync(settings, 'utf8')).toBe('{ broken')
  })

  it('does nothing without Claude Code', async () => {
    rmSync(claude, { recursive: true })
    const m = await load()
    m.autoSetupStatusLine()
    expect(m.getStatusLineState()).toBe('unavailable')
    expect(existsSync(claude)).toBe(false)
  })

  it('keeps a symlinked settings.json as a symlink', async () => {
    const target = join(home, 'dotfile.json')
    writeFileSync(settings, '{}')
    renameSync(settings, target)
    symlinkSync(target, settings)
    const m = await load()
    m.autoSetupStatusLine()
    expect(lstatSync(settings).isSymbolicLink()).toBe(true)
    expect(readFileSync(target, 'utf8')).toContain('statusline.sh')
  })
})

describe('wrapper script', () => {
  const age = (seconds: number): void => {
    const t = Date.now() / 1000 - seconds
    utimesSync(data, t, t)
  }

  it('writes at most once per interval', async () => {
    ;(await load()).autoSetupStatusLine()
    tick(payload(1))
    tick(payload(2))
    expect(readFileSync(data, 'utf8')).toBe(payload(1))
    age(60)
    tick(payload(3))
    expect(readFileSync(data, 'utf8')).toBe(payload(3))
  })

  it('keeps the last reading when a payload has no rate_limits', async () => {
    ;(await load()).autoSetupStatusLine()
    tick(payload(1))
    age(60)
    tick('{"cost":{}}')
    expect(readFileSync(data, 'utf8')).toBe(payload(1))
  })
})
