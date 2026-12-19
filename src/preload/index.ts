import { contextBridge, ipcRenderer } from 'electron'
import { homedir } from 'os'
import { electronAPI } from '@electron-toolkit/preload'
import type {
  CreateSessionRequest,
  SessionInfo,
  StatusLineState,
  UsageSnapshot
} from '../shared/types'

const api = {
  homeDir: homedir(),
  statusLine: {
    get: (): Promise<StatusLineState> => ipcRenderer.invoke('statusline:get'),
    enable: (): Promise<StatusLineState> => ipcRenderer.invoke('statusline:enable'),
    disable: (): Promise<StatusLineState> => ipcRenderer.invoke('statusline:disable')
  },
  usage: {
    get: (): Promise<UsageSnapshot | null> => ipcRenderer.invoke('usage:get'),
    refresh: (): Promise<UsageSnapshot | null> => ipcRenderer.invoke('usage:refresh'),
    onUpdate: (cb: (u: UsageSnapshot) => void): (() => void) => {
      const h = (_: unknown, u: UsageSnapshot): void => cb(u)
      ipcRenderer.on('usage:update', h)
      return () => ipcRenderer.removeListener('usage:update', h)
    }
  },
  pty: {
    create: (req: CreateSessionRequest): Promise<string> => ipcRenderer.invoke('pty:create', req),
    write: (id: string, data: string): void => ipcRenderer.send('pty:write', id, data),
    resize: (id: string, cols: number, rows: number): void =>
      ipcRenderer.send('pty:resize', id, cols, rows),
    kill: (id: string): void => ipcRenderer.send('pty:kill', id),
    onData: (cb: (id: string, data: string) => void): (() => void) => {
      const h = (_: unknown, id: string, data: string): void => cb(id, data)
      ipcRenderer.on('pty:data', h)
      return () => ipcRenderer.removeListener('pty:data', h)
    },
    onInfo: (cb: (id: string, info: SessionInfo) => void): (() => void) => {
      const h = (_: unknown, id: string, info: SessionInfo): void => cb(id, info)
      ipcRenderer.on('pty:info', h)
      return () => ipcRenderer.removeListener('pty:info', h)
    },
    onExit: (cb: (id: string, code: number) => void): (() => void) => {
      const h = (_: unknown, id: string, code: number): void => cb(id, code)
      ipcRenderer.on('pty:exit', h)
      return () => ipcRenderer.removeListener('pty:exit', h)
    }
  }
}

export type Api = typeof api

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
