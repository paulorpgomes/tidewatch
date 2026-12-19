import { describe, expect, it } from 'vitest'
import {
  FIVE_HOUR_MS,
  SEVEN_DAY_MS,
  computePace,
  formatAgo,
  formatRemaining,
  formatResetAt,
  usageHint
} from '../../src/renderer/src/lib/usage'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const SATURDAY_NOON = Date.parse('2026-12-19T12:00:00-03:00')

/** A window resetting at SATURDAY_NOON, read `remaining` ms before that. */
const reading = (
  used: number,
  remaining: number,
  length: number
): Parameters<typeof usageHint>[0] & object => {
  const win = { usedPercentage: used, resetsAt: SATURDAY_NOON }
  return { win, pace: computePace(win, length, SATURDAY_NOON - remaining) }
}

describe('formatting', () => {
  it.each([
    [0, 'agora'],
    [30_000, '1 min'],
    [45 * 60_000, '45 min'],
    [12.5 * HOUR, '12 h 30 min'],
    [DAY, '1 dia'],
    [12 * DAY + 21 * HOUR, '12 dias 21 h']
  ])('formats %i ms remaining as "%s"', (ms, text) => expect(formatRemaining(ms)).toBe(text))

  it.each([
    [10_000, 'agora'],
    [34 * 60_000, 'há 34 min'],
    [3 * HOUR, 'há 3 h'],
    [2 * DAY, 'há 2 d']
  ])('formats an age of %i ms as "%s"', (ms, text) => expect(formatAgo(ms)).toBe(text))

  it('formats the reset as weekday and time', () =>
    expect(formatResetAt(SATURDAY_NOON)).toBe('sáb 12:00'))
})

describe('computePace', () => {
  it.each([
    [10, 'under'],
    [50, 'ok'],
    [90, 'over']
  ])('rates %i%% used halfway through the week as %s', (used, level) =>
    expect(reading(used, 3.5 * DAY, SEVEN_DAY_MS).pace.level).toBe(level)
  )

  it('is over at the limit even when the window is nearly finished', () =>
    expect(reading(100, 1000, SEVEN_DAY_MS).pace.level).toBe('over'))

  it('projects usage at reset, but not at the very start of a window', () => {
    expect(reading(30, 3.5 * DAY, SEVEN_DAY_MS).pace.projectedPct).toBeCloseTo(60)
    expect(reading(2, 6.99 * DAY, SEVEN_DAY_MS).pace.projectedPct).toBeNull()
  })
})

describe('usageHint', () => {
  const calmFive = reading(50, 2.5 * HOUR, FIVE_HOUR_MS)
  const hotFive = reading(92, 2.5 * HOUR, FIVE_HOUR_MS)
  const week = (used: number): typeof calmFive => reading(used, 3.5 * DAY, SEVEN_DAY_MS)

  it('says how much of the week is left', () =>
    expect(usageHint(calmFive, week(16))).toEqual({
      over: false,
      text: 'Ainda dá para usar 84% até sáb 12:00.'
    }))

  it('puts a limit problem ahead of leftover credits', () =>
    expect(usageHint(hotFive, week(16))).toEqual({
      over: true,
      text: 'Nesse ritmo, as 5 horas acabam antes das 12:00.'
    }))

  it('puts the weekly limit ahead of the 5-hour one', () =>
    expect(usageHint(reading(100, HOUR, FIVE_HOUR_MS), week(100))?.text).toBe(
      'Limite da semana atingido. Volta sáb 12:00.'
    ))

  it('stays quiet when on pace or without data', () => {
    expect(usageHint(calmFive, week(50))).toBeNull()
    expect(usageHint(undefined, undefined)).toBeNull()
  })
})
