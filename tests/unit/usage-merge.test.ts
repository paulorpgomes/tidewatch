import { describe, expect, it } from 'vitest'
import { mergeWindow, parseWindow, type WindowMergeState } from '../../src/main/usage-merge'

const win = (
  usedPercentage: number,
  resetsAt = 1_000_000
): { usedPercentage: number; resetsAt: number } => ({ usedPercentage, resetsAt })

const run = (...reports: (ReturnType<typeof win> | undefined)[]): number | undefined =>
  reports.reduce<WindowMergeState>(mergeWindow, {}).current?.usedPercentage

describe('parseWindow', () => {
  it('reads what Claude Code sends, converting seconds to ms', () =>
    expect(parseWindow({ used_percentage: 10, resets_at: 1797659400 })).toEqual(
      win(10, 1797659400000)
    ))

  it('tolerates a renamed field and an ISO date', () =>
    expect(parseWindow({ utilization: 42, resets_at: '2026-12-19T05:50:00Z' })).toEqual(
      win(42, 1797659400000)
    ))

  it.each([
    undefined,
    null,
    'x',
    {},
    { used_percentage: 5 },
    { used_percentage: 5, resets_at: '?' }
  ])('rejects %j', (raw) => expect(parseWindow(raw)).toBeUndefined())
})

describe('mergeWindow', () => {
  it('follows growing usage', () => expect(run(win(10), win(12))).toBe(12))
  it('ignores a lower report from a stale session', () =>
    expect(run(win(12), win(8), win(12), win(8))).toBe(12))
  it('accepts a drop reported twice in a row', () => expect(run(win(12), win(0), win(0))).toBe(0))
  it('switches to a newer window', () => expect(run(win(90), win(1, 20_000_000))).toBe(1))
  it('ignores an older window', () => expect(run(win(5, 20_000_000), win(99))).toBe(5))
  it('keeps the last value when a report lacks the window', () =>
    expect(run(win(5), undefined)).toBe(5))
})
