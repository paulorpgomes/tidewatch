import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { claudeModelFor, prettyClaudeModel } from '../../src/main/session-monitor'

it.each([
  ['claude-opus-5-5', 'Opus 5.5'],
  ['claude-sonnet-4-5-20250929', 'Sonnet 4.5']
])('shortens %s to %s', (id, name) => expect(prettyClaudeModel(id)).toBe(name))

describe('claudeModelFor', () => {
  let home: string
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'tidewatch-'))
    vi.stubEnv('HOME', home)
  })
  afterEach(() => rmSync(home, { recursive: true, force: true }))

  const log = (dir: string, file: string, models: string[], mtime: number): void => {
    const path = join(home, '.claude/projects', dir)
    mkdirSync(path, { recursive: true })
    writeFileSync(
      join(path, file),
      models.map((model) => JSON.stringify({ message: { model } })).join('\n')
    )
    utimesSync(join(path, file), mtime, mtime)
  }

  it('uses the last real model of the newest session', () => {
    log('-work-app', 'old.jsonl', ['claude-haiku-5-5'], 100)
    log('-work-app', 'new.jsonl', ['claude-sonnet-5-5', 'claude-opus-5-5', '<synthetic>'], 200)
    expect(claudeModelFor('/work/app')).toBe('Opus 5.5')
  })

  it('finds folders whose name has special characters', () => {
    log('-work-my-app-v1-0', 's.jsonl', ['claude-opus-5-5'], 100)
    expect(claudeModelFor('/work/my_app v1.0')).toBe('Opus 5.5')
  })

  it('returns nothing for a folder Claude never ran in', () =>
    expect(claudeModelFor('/nope')).toBeUndefined())
})
