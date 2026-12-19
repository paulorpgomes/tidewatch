import { contextBridge, ipcRenderer } from 'electron'
import type {
  CreateSessionRequest,
  SessionInfo,
  StatusLineState,
  UsageSnapshot
} from '../shared/types'

// Sandboxed preloads can't import Node's `os`, so the main process passes this in.
const HOME_ARG = '--tidewatch-home='
const homeDir = process.argv.find((a) => a.startsWith(HOME_ARG))?.slice(HOME_ARG.length) ?? ''

const api = {
  homeDir,
  clipboard: {
    read: (): Promise<string> => ipcRenderer.invoke('clipboard:read'),
    write: (text: string): void => ipcRenderer.send('clipboard:write', text)
  },
  statusLine: {
    get: (): Promise<StatusLineState> => ipcRenderer.invoke('statusline:get'),
    enable: (): Promise<StatusLineState> => ipcRenderer.invoke('statusline:enable')
  },
  usage: {
    get: (): Promise<UsageSnapshot | null> => ipcRenderer.invoke('usage:get'),
    onUpdate: (cb: (u: UsageSnapshot) => void): (() => void) => {
      const h = (_: unknown, u: UsageSnapshot): void => cb(u)
      ipcRenderer.on('usage:update', h)
      return () => ipcRenderer.removeListener('usage:update', h)
    }
  },
  pty: {
    create: (req: CreateSessionRequest): Promise<string> => ipcRenderer.invoke('pty:create', req),
    attach: (id: string): void => ipcRenderer.send('pty:attach', id),
    write: (id: string, data: string): void => ipcRenderer.send('pty:write', id, data),
    resize: (id: string, cols: number, rows: number): void =>
      ipcRenderer.send('pty:resize', id, cols, rows),
    setTitle: (id: string, title: string): void => ipcRenderer.send('pty:title', id, title),
    confirmClose: (id: string): Promise<boolean> => ipcRenderer.invoke('pty:confirmClose', id),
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
    onStopped: (cb: (id: string) => void): (() => void) => {
      const h = (_: unknown, id: string): void => cb(id)
      ipcRenderer.on('pty:stopped', h)
      return () => ipcRenderer.removeListener('pty:stopped', h)
    },
    onActivate: (cb: (id: string) => void): (() => void) => {
      const h = (_: unknown, id: string): void => cb(id)
      ipcRenderer.on('session:activate', h)
      return () => ipcRenderer.removeListener('session:activate', h)
    },
    onExit: (cb: (id: string, code: number) => void): (() => void) => {
      const h = (_: unknown, id: string, code: number): void => cb(id, code)
      ipcRenderer.on('pty:exit', h)
      return () => ipcRenderer.removeListener('pty:exit', h)
    }
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
