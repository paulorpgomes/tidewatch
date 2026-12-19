import { app, BrowserWindow, clipboard, ipcMain } from 'electron'
import { confirmClose } from './confirm-close'
import { createDesktopNotifier } from './desktop-notifier'
import { PtyManager } from './pty-manager'
import { UsageService } from './usage-service'
import { autoSetupStatusLine, enableStatusLine, getStatusLineState } from './statusline-install'
import type { CreateSessionRequest } from '../shared/types'

const USAGE_CHECK_MS = 60_000

export function registerIpc(getWindow: () => BrowserWindow | null): {
  ptys: PtyManager
  usage: UsageService
} {
  const send = (channel: string, ...args: unknown[]): void => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
  }

  const notifier = createDesktopNotifier(getWindow)
  app.on('browser-window-focus', () => notifier.windowFocused())

  const manager = new PtyManager({
    onData: (id, data) => send('pty:data', id, data),
    onExit: (id, code) => send('pty:exit', id, code),
    onInfo: (id, info) => send('pty:info', id, info),
    onStopped: (session) => {
      send('pty:stopped', session.id)
      notifier.agentStopped(session, Date.now())
    }
  })

  ipcMain.handle('pty:create', (_e, req: CreateSessionRequest) => manager.create(req))
  ipcMain.on('pty:attach', (_e, id: string) => manager.attach(id))
  ipcMain.on('pty:write', (_e, id: string, data: string) => manager.write(id, data))
  ipcMain.on('pty:resize', (_e, id: string, cols: number, rows: number) =>
    manager.resize(id, cols, rows)
  )
  ipcMain.on('pty:title', (_e, id: string, title: string) => manager.setTitle(id, title))
  ipcMain.handle('pty:confirmClose', (_e, id: string) => {
    const win = getWindow()
    return !win || confirmClose(win, 'Fechar este terminal?', manager.running(id))
  })
  ipcMain.on('pty:kill', (_e, id: string) => manager.kill(id))

  ipcMain.handle('clipboard:read', () => clipboard.readText())
  ipcMain.on('clipboard:write', (_e, text: string) => clipboard.writeText(text))

  autoSetupStatusLine()
  ipcMain.handle('statusline:get', () => getStatusLineState())
  ipcMain.handle('statusline:enable', () => enableStatusLine())

  const usage = new UsageService((u) => {
    send('usage:update', u)
    notifier.checkWeek(u, Date.now())
  })
  setInterval(() => notifier.checkWeek(usage.get(), Date.now()), USAGE_CHECK_MS)
  ipcMain.handle('usage:get', () => usage.get())

  return { ptys: manager, usage }
}
