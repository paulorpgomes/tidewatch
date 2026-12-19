import { describe, expect, it } from 'vitest'
import { parseTabs } from '../../src/renderer/src/lib/saved-tabs'
import { matchShortcut } from '../../src/renderer/src/lib/shortcuts'

describe('matchShortcut', () => {
  const match = (combo: string): ReturnType<typeof matchShortcut> => {
    const parts = combo.split('+')
    return matchShortcut({
      key: parts.at(-1)!,
      ctrlKey: parts.includes('Ctrl'),
      shiftKey: parts.includes('Shift'),
      altKey: parts.includes('Alt'),
      metaKey: parts.includes('Super')
    })
  }

  it.each([
    ['Ctrl+t', { type: 'new' }],
    ['Ctrl+w', { type: 'close' }],
    ['Ctrl+Shift+T', { type: 'new' }],
    ['Ctrl+Shift+W', { type: 'close' }],
    ['Ctrl+Tab', { type: 'cycle', step: 1 }],
    ['Ctrl+Shift+Tab', { type: 'cycle', step: -1 }],
    ['Alt+3', { type: 'go', index: 2 }]
  ])('maps %s', (combo, action) => expect(match(combo)).toEqual(action))

  it.each(['Ctrl+r', 'Ctrl+c', 'Tab', 'Shift+Tab', '3', 'Alt+b', 'Super+Tab'])(
    'leaves %s to the terminal',
    (combo) => expect(match(combo)).toBeNull()
  )
})

describe('parseTabs', () => {
  it('reads saved tabs', () =>
    expect(parseTabs('{"folders":["/a","/b"],"active":1}')).toEqual({
      folders: ['/a', '/b'],
      active: 1
    }))
  it('falls back to the first tab', () =>
    expect(parseTabs('{"folders":["/a"],"active":7}').active).toBe(0))
  it.each([null, '', 'x', '{}', '{"folders":[1]}'])('treats %j as no tabs', (raw) =>
    expect(parseTabs(raw)).toEqual({ folders: [], active: 0 })
  )
})
