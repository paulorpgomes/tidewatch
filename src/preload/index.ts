import { contextBridge, ipcRenderer } from 'electron'
import { homedir } from 'os'
import { electronAPI } from '@electron-toolkit/preload'
import type { CreateSessionRequest, SessionInfo } from '../shared/types'

const api = {
  homeDir: homedir(),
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
