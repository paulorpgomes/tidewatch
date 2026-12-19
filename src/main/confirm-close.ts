import { dialog, type BrowserWindow } from 'electron'
import { homedir } from 'os'
import { folderName } from '../shared/session-label'

export interface Running {
  name: string
  cwd?: string
}

/** Resolves to true when nothing is running or the user agrees to lose it. */
export async function confirmClose(
  win: BrowserWindow,
  message: string,
  running: Running[]
): Promise<boolean> {
  if (!running.length) return true
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message,
    detail: `Ainda em execução, e será encerrado:\n${running
      .map(({ name, cwd }) => `• ${name} em ${folderName(cwd, homedir())}`)
      .join('\n')}`,
    buttons: ['Cancelar', 'Fechar'],
    defaultId: 0,
    cancelId: 0
  })
  return response === 1
}
