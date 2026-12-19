import { BrowserWindow, ipcMain } from 'electron'
import { PtyManager } from './pty-manager'
import { UsageService } from './usage-service'
import {
  autoSetupStatusLine,
  disableStatusLine,
  enableStatusLine,
  getStatusLineState
} from './statusline-install'
import type { CreateSessionRequest } from '../shared/types'

export function registerIpc(getWindow: () => BrowserWindow | null): {
  ptys: PtyManager
  usage: UsageService
} {
  const send = (channel: string, ...args: unknown[]): void => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
  }

  const manager = new PtyManager({
    onData: (id, data) => send('pty:data', id, data),
    onExit: (id, code) => send('pty:exit', id, code),
    onInfo: (id, info) => send('pty:info', id, info)
  })

  ipcMain.handle('pty:create', (_e, req: CreateSessionRequest) => manager.create(req))
  ipcMain.on('pty:write', (_e, id: string, data: string) => manager.write(id, data))
  ipcMain.on('pty:resize', (_e, id: string, cols: number, rows: number) =>
    manager.resize(id, cols, rows)
  )
  ipcMain.on('pty:kill', (_e, id: string) => manager.kill(id))

  autoSetupStatusLine()
  ipcMain.handle('statusline:get', () => getStatusLineState())
  ipcMain.handle('statusline:enable', () => enableStatusLine())
  ipcMain.handle('statusline:disable', () => disableStatusLine())

  const usage = new UsageService((u) => send('usage:update', u))
  ipcMain.handle('usage:get', () => usage.get())
  ipcMain.handle('usage:refresh', () => usage.refresh())

  return { ptys: manager, usage }
}
