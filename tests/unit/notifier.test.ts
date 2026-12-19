import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Notifier, type StoppedSession } from '../../src/main/notifier'
import type { UsageSnapshot } from '../../src/shared/types'

const HOUR = 3_600_000
const RESET = Date.parse('2026-12-19T12:00:00-03:00')

let focused: boolean
let savedWeek: number | undefined
let visible: { title: string; body: string; click: () => void }[]
const open = vi.fn()

const create = (): Notifier =>
  new Notifier({
    home: '/home/ana',
    isFocused: () => focused,
    show: (title, body, click) => {
      const n = { title, body, click }
      visible.push(n)
      return () => {
        visible = visible.filter((v) => v !== n)
      }
    },
    open,
    loadNotifiedWeek: () => savedWeek,
    saveNotifiedWeek: (w) => {
      savedWeek = w
    }
  })
const texts = (): string[] => visible.map((v) => `${v.title} | ${v.body}`)

beforeEach(() => {
  focused = false
  savedWeek = undefined
  visible = []
  open.mockClear()
})

describe('agent stopped', () => {
  const session = (id: string, over: Partial<StoppedSession> = {}): StoppedSession => ({
    id,
    agent: 'claude',
    workedMs: 120_000,
    cwd: `/home/ana/${id}`,
    title: '✳ Arrumando o login',
    ...over
  })

  it('says which agent, where and on what, and opens that tab on click', () => {
    create().agentStopped(session('api'), 0)
    expect(texts()).toEqual(['Claude Code parou em api | Arrumando o login'])
    visible[0].click()
    expect(open).toHaveBeenCalledWith('api')
  })

  it('stays quiet while the user is in the app', () => {
    focused = true
    create().agentStopped(session('api'), 0)
    expect(texts()).toEqual([])
  })

  it('stays quiet for less than a minute of work', () => {
    create().agentStopped(session('api', { workedMs: 59_000 }), 0)
    expect(texts()).toEqual([])
  })

  it('merges agents that stop together, but not later ones', () => {
    const n = create()
    n.agentStopped(session('api'), 0)
    n.agentStopped(session('web', { agent: 'codex' }), 5_000)
    expect(texts()).toEqual(['2 agentes pararam | api, web'])
    n.agentStopped(session('docs'), 60_000)
    expect(texts()).toHaveLength(2)
  })

  it('is dismissed when the user comes back', () => {
    const n = create()
    n.agentStopped(session('api'), 0)
    n.windowFocused()
    expect(texts()).toEqual([])
  })
})

describe('unused weekly credits', () => {
  const usage = (used: number, resetsAt = RESET): UsageSnapshot => ({
    sevenDay: { usedPercentage: used, resetsAt },
    updatedAt: 0
  })

  it('notifies once in the last day, even after a restart', () => {
    const n = create()
    n.checkWeek(usage(16), RESET - 25 * HOUR)
    expect(texts()).toEqual([])
    n.checkWeek(usage(16), RESET - 23 * HOUR)
    n.checkWeek(usage(17, RESET + 2000), RESET - 22 * HOUR)
    create().checkWeek(usage(18), RESET - 21 * HOUR)
    expect(texts()).toEqual(['Ainda dá para usar 84% da semana | Reseta sáb 12:00.'])
  })

  it('notifies again the next week', () => {
    const n = create()
    const next = RESET + 7 * 24 * HOUR
    n.checkWeek(usage(16), RESET - HOUR)
    n.checkWeek(usage(50, next), next - HOUR)
    expect(texts()).toHaveLength(2)
  })

  it('waits until the user leaves the app', () => {
    const n = create()
    focused = true
    n.checkWeek(usage(16), RESET - 20 * HOUR)
    expect(texts()).toEqual([])
    focused = false
    n.checkWeek(usage(16), RESET - 19 * HOUR)
    expect(texts()).toHaveLength(1)
  })

  it.each([
    ['little is left', usage(80), RESET - HOUR],
    ['the week is over', usage(16), RESET + 1],
    ['there is no data', null, RESET - HOUR]
  ])('stays quiet when %s', (_, u, now) => {
    create().checkWeek(u, now)
    expect(texts()).toEqual([])
  })
})
