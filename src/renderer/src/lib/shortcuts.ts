export type Shortcut =
  | { type: 'new' }
  | { type: 'close' }
  | { type: 'cycle'; step: 1 | -1 }
  | { type: 'go'; index: number }

type Key = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>

/**
 * Ctrl+T and Ctrl+W work as in a browser, at the cost of the shell's own use of them; Shift is
 * accepted too, as in GNOME Terminal. Every other Ctrl+letter is left to the shell.
 */
export function matchShortcut(e: Key): Shortcut | null {
  if (e.metaKey) return null
  const key = e.key.toLowerCase()
  if (e.ctrlKey && !e.altKey) {
    if (key === 'tab') return { type: 'cycle', step: e.shiftKey ? -1 : 1 }
    if (key === 't') return { type: 'new' }
    if (key === 'w') return { type: 'close' }
  }
  if (e.altKey && !e.ctrlKey && !e.shiftKey && /^[1-9]$/.test(key)) {
    return { type: 'go', index: Number(key) - 1 }
  }
  return null
}
