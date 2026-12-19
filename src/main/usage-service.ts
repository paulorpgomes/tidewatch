import { existsSync, readFileSync, statSync, watch, type FSWatcher } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import type { UsageSnapshot } from '../shared/types'
import { mergeWindow, parseWindow, type WindowMergeState } from './usage-merge'

// Written by scripts/tidewatch-statusline.sh every time Claude Code refreshes its statusLine.
const DIR = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'tidewatch')
const FILE_NAME = 'statusline-input.json'
const FILE = join(DIR, FILE_NAME)

export function readUsage(): UsageSnapshot | null {
  try {
    if (!existsSync(FILE)) return null
    const json = JSON.parse(readFileSync(FILE, 'utf8'))
    const limits = json?.rate_limits
    return {
      fiveHour: parseWindow(limits?.five_hour),
      sevenDay: parseWindow(limits?.seven_day),
      updatedAt: statSync(FILE).mtimeMs
    }
  } catch {
    // Half-written or malformed file: keep showing the last good value.
    return null
  }
}

export class UsageService {
  private watcher?: FSWatcher
  private debounce?: NodeJS.Timeout
  private last: UsageSnapshot | null = null
  private five: WindowMergeState = {}
  private seven: WindowMergeState = {}

  constructor(private onChange: (u: UsageSnapshot) => void) {
    this.ingest(readUsage())
    try {
      // Watch the directory: the wrapper replaces the file atomically (mv), which breaks file watches.
      this.watcher = watch(DIR, (_evt, name) => {
        if (name !== FILE_NAME) return
        clearTimeout(this.debounce)
        this.debounce = setTimeout(() => this.refresh(), 150)
      })
    } catch {
      /* directory doesn't exist yet; manual refresh still works */
    }
  }

  get(): UsageSnapshot | null {
    return this.last
  }

  /** Merges a fresh reading with what we know, so a stale session can't roll usage back. */
  private ingest(next: UsageSnapshot | null): boolean {
    if (!next) return false
    this.five = mergeWindow(this.five, next.fiveHour)
    this.seven = mergeWindow(this.seven, next.sevenDay)
    this.last = {
      fiveHour: this.five.current,
      sevenDay: this.seven.current,
      updatedAt: next.updatedAt
    }
    return true
  }

  refresh(): UsageSnapshot | null {
    if (this.ingest(readUsage()) && this.last) this.onChange(this.last)
    return this.last
  }

  close(): void {
    clearTimeout(this.debounce)
    this.watcher?.close()
  }
}
