export type Shortcut =
  | { type: 'new' }
  | { type: 'close' }
  | { type: 'cycle'; step: 1 | -1 }
  | { type: 'go'; index: number }

type Key = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>

/** Same keys as GNOME Terminal. Plain Ctrl+letter is left alone: it belongs to the shell. */
export function matchShortcut(e: Key): Shortcut | null {
  if (e.metaKey) return null
  const key = e.key.toLowerCase()
  if (e.ctrlKey && !e.altKey) {
    if (key === 'tab') return { type: 'cycle', step: e.shiftKey ? -1 : 1 }
    if (e.shiftKey && key === 't') return { type: 'new' }
    if (e.shiftKey && key === 'w') return { type: 'close' }
  }
  if (e.altKey && !e.ctrlKey && !e.shiftKey && /^[1-9]$/.test(key)) {
    return { type: 'go', index: Number(key) - 1 }
  }
  return null
}
