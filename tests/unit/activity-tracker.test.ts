import { beforeEach, describe, expect, it } from 'vitest'
import { ActivityTracker, type Stopped } from '../../src/main/activity-tracker'
import type { AgentKind } from '../../src/shared/types'

describe('ActivityTracker', () => {
  let tracker: ActivityTracker
  let now: number
  beforeEach(() => {
    tracker = new ActivityTracker()
    now = 0
  })

  /** Samples once a second, like the app's poll, and returns what was reported. */
  const during = (seconds: number, working: boolean, agent: AgentKind = 'claude'): Stopped[] => {
    const events: Stopped[] = []
    for (let i = 0; i < seconds; i++) {
      now += 1000
      const e = tracker.sample('a', agent, working, now)
      if (e) events.push(e)
    }
    return events
  }

  it('reports once, after the agent has been quiet for a while', () => {
    expect(during(61, true)).toEqual([])
    expect(during(4, false)).toEqual([])
    expect(during(30, false)).toEqual([{ agent: 'claude', workedMs: 60_000 }])
  })

  it('treats short pauses as part of the same work', () => {
    during(30, true)
    expect(during(4, false)).toEqual([])
    during(30, true)
    expect(during(10, false)).toEqual([{ agent: 'claude', workedMs: 63_000 }])
  })

  it('ignores short bursts', () => {
    during(3, true)
    expect(during(20, false)).toEqual([])
  })

  it('ignores commands in a plain shell', () => {
    during(100, true, 'shell')
    expect(during(20, false, 'shell')).toEqual([])
  })

  it('reports an agent that quits back to the shell', () => {
    during(61, true)
    expect(during(10, false, 'shell')).toEqual([{ agent: 'claude', workedMs: 60_000 }])
  })

  it('does not mistake typing for work', () => {
    for (let i = 0; i < 90; i++) {
      during(1, true)
      tracker.input('a', 'x', now)
    }
    expect(during(20, false)).toEqual([])
  })

  it('does not count automatic terminal replies as typing', () => {
    during(61, true)
    tracker.input('a', '\x1b[O', now)
    expect(during(10, false)).toHaveLength(1)
  })

  it('says nothing about a closed session', () => {
    during(61, true)
    tracker.forget('a')
    expect(during(10, false)).toEqual([])
  })
})
