import { app, shell, BrowserWindow, Menu, powerMonitor } from 'electron'
import { homedir } from 'os'
import { join } from 'path'
import { electronApp, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { confirmClose } from './confirm-close'
import { registerIpc } from './ipc'
import type { PtyManager } from './pty-manager'
import type { UsageService } from './usage-service'

let mainWindow: BrowserWindow | null = null
let ptyManager: PtyManager | null = null
let usageService: UsageService | null = null

function createWindow(): void {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 780,
    backgroundColor: '#000000',
    title: 'Tidewatch',
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      additionalArguments: [`--tidewatch-home=${homedir()}`]
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  let asking = false
  mainWindow.on('close', async (event) => {
    const win = mainWindow
    if (closeAllowed || !win) return
    event.preventDefault()
    if (asking) return
    asking = true
    closeAllowed = await confirmClose(
      win,
      'Fechar o Tidewatch?',
      ptyManager?.running() ?? []
    ).finally(() => (asking = false))
    if (closeAllowed) win.close()
  })

  // A reloaded page starts over with its own terminals.
  mainWindow.webContents.on('did-navigate', () => ptyManager?.killAll())

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev) {
    mainWindow.webContents.on('before-input-event', (_e, { type, key }) => {
      if (type === 'keyDown' && key === 'F12') mainWindow?.webContents.toggleDevTools()
    })
  }

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

/** Set once closing was confirmed, or when the system is shutting us down. */
let closeAllowed = false

app.whenReady().then(() => {
  electronApp.setAppUserModelId('dev.tidewatch.app')

  // The default menu, even when hidden, claims shell keys: Ctrl+W, Ctrl+Q, Ctrl+Z, Ctrl+R...
  Menu.setApplicationMenu(null)

  const services = registerIpc(() => mainWindow)
  ptyManager = services.ptys
  usageService = services.usage

  // Don't hold up a shutdown with a question.
  const quitNow = (): void => {
    closeAllowed = true
    app.quit()
  }
  powerMonitor.on('shutdown', quitNow)
  process.on('SIGTERM', quitNow)

  createWindow()
})

app.on('window-all-closed', () => app.quit())

// Not before-quit: the user can still cancel then, and open tabs must be saved first.
app.on('will-quit', () => {
  ptyManager?.dispose()
  usageService?.close()
})
