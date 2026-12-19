import { Notification, type BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import icon from '../../resources/icon.png?asset'
import { Notifier } from './notifier'
import { TIDEWATCH_DIR } from './paths'

const WEEK_FILE = join(TIDEWATCH_DIR, 'notified-week.json')

/** Wires the notification rules to the desktop and to our window. */
export function createDesktopNotifier(getWindow: () => BrowserWindow | null): Notifier {
  // A notification that gets garbage collected loses its click handler.
  const shown = new Set<Notification>()
  let week: number | undefined
  try {
    const saved: unknown = JSON.parse(readFileSync(WEEK_FILE, 'utf8'))?.resetsAt
    if (typeof saved === 'number') week = saved
  } catch {
    /* nothing notified yet */
  }

  return new Notifier({
    home: homedir(),
    isFocused: () => getWindow()?.isFocused() ?? true,
    show: (title, body, onClick) => {
      if (!Notification.isSupported()) return () => {}
      const n = new Notification({ title, body, icon, silent: true })
      shown.add(n)
      n.on('close', () => shown.delete(n))
      n.on('click', () => {
        shown.delete(n)
        onClick()
      })
      n.show()
      return () => {
        if (shown.delete(n)) n.close()
      }
    },
    open: (sessionId) => {
      const win = getWindow()
      if (!win) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      if (sessionId) win.webContents.send('session:activate', sessionId)
    },
    loadNotifiedWeek: () => week,
    saveNotifiedWeek: (resetsAt) => {
      week = resetsAt
      try {
        writeFileSync(WEEK_FILE, JSON.stringify({ resetsAt }))
      } catch (err) {
        console.error('could not save notification state:', err)
      }
    }
  })
}
