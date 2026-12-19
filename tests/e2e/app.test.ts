import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { _electron, type ElectronApplication, type Page } from 'playwright-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// Drives the real app in a throwaway home. TIDEWATCH_BIN points at a packaged build;
// otherwise the output of `electron-vite build` is used.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const packaged = process.env.TIDEWATCH_BIN
const electron = createRequire(import.meta.url)('electron') as unknown as string

let home: string
let app: ElectronApplication | undefined

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'tidewatch-e2e-'))
  mkdirSync(join(home, '.claude'))
})
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') {
    const page = app?.windows()[0]
    console.log(`Screen when "${task.name}" failed:\n${await page?.locator('body').innerText()}`)
  }
  // Close without the "still running" question.
  await app?.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  })
  await app?.close()
  app = undefined
  rmSync(home, { recursive: true, force: true, maxRetries: 5 })
})

async function launch(): Promise<Page> {
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') } as Record<
    string,
    string
  >
  for (const key of ['CLAUDE_CONFIG_DIR', 'ELECTRON_RENDERER_URL', 'ELECTRON_RUN_AS_NODE'])
    delete env[key]
  app = await _electron.launch({
    executablePath: packaged ? resolve(packaged) : electron,
    // Ubuntu only grants the sandbox to the copy installed in /opt.
    // Headless keeps the windows off the developer's desktop, away from real keys and clicks.
    args: [
      ...(packaged ? [] : ['.']),
      '--no-sandbox',
      '--ozone-platform=headless',
      '--ozone-override-screen-size=1600,1000', // it defaults to 1x1, where nothing is clickable
      `--user-data-dir=${join(home, 'data')}`
    ],
    env
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15_000)
  await page.locator('.sidebar').waitFor() // keys pressed before this are lost
  return page
}

async function openTerminal(page: Page): Promise<(command: string) => Promise<void>> {
  await page.getByRole('button', { name: '+ Novo terminal' }).click()
  await page.locator('.xterm-rows', { hasText: '$' }).waitFor()
  return async (command) => {
    await page.keyboard.type(command)
    await page.keyboard.press('Enter')
  }
}

/** Sends a key the way a keyboard does, through Electron's own handlers and menus. */
const press = (keyCode: string, ...modifiers: ('control' | 'shift' | 'alt')[]): Promise<void> =>
  app!.evaluate(
    ({ BrowserWindow }, { keyCode, modifiers }) => {
      const { webContents } = BrowserWindow.getAllWindows()[0]
      webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
      webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    },
    { keyCode, modifiers }
  )

const terminalWith = (page: Page, hasText: string): Promise<void> =>
  page.locator('.term-wrap:not(.hidden) .xterm-rows', { hasText }).waitFor()

it('leaves shell keys to the shell', async () => {
  const page = await launch()
  expect(await app!.evaluate(({ Menu }) => Menu.getApplicationMenu())).toBeNull()
  await openTerminal(page)
  await press('R', 'control')
  await terminalWith(page, 'reverse-i-search')
})

it('copies and pastes with Ctrl+Shift+C and Ctrl+Shift+V', async () => {
  const page = await launch()
  await openTerminal(page)
  const clipboard = (): Promise<string> => app!.evaluate(({ clipboard }) => clipboard.readText())
  await app!.evaluate(({ clipboard }) => clipboard.writeText('echo um-dois'))
  await press('V', 'control', 'shift')
  await terminalWith(page, 'um-dois')
  // Pasted once, not by us and the browser both.
  expect((await page.locator('.xterm-rows').innerText()).match(/um-dois/g)).toHaveLength(1)

  await app!.evaluate(({ clipboard }) => clipboard.writeText('antigo'))
  await page.locator('.xterm-screen').click({ clickCount: 3, position: { x: 30, y: 8 } })
  await press('C', 'control', 'shift')
  await expect.poll(clipboard).toContain('echo um-dois')
})

it('switches tabs from the keyboard', async () => {
  const page = await launch()
  const active = (index: number): Promise<void> =>
    page.locator(`.session:nth-child(${index + 1}).active`).waitFor()
  for (const i of [0, 1, 2]) {
    await press('T', 'control')
    await active(i)
  }
  await press('Tab', 'control')
  await active(0)
  await press('Tab', 'control', 'shift')
  await active(2)
  await press('2', 'alt')
  await active(1)
  await press('W', 'control')
  await active(0)
  expect(await page.locator('.session').count()).toBe(2)

  // With more tabs than fit, the active one stays in view.
  for (let i = 2; i < 16; i++) {
    await press('T', 'control')
    await active(i)
  }
  const visible = (): Promise<boolean> =>
    page.locator('.session.active').evaluate((el) => {
      const list = el.parentElement!.getBoundingClientRect()
      const tab = el.getBoundingClientRect()
      return tab.top >= list.top && tab.bottom <= list.bottom
    })
  await expect.poll(visible).toBe(true)
  await press('1', 'alt')
  await active(0)
  await expect.poll(visible).toBe(true)
})

it('reopens tabs in their folders', async () => {
  mkdirSync(join(home, 'api'))
  mkdirSync(join(home, 'web'))
  let page = await launch()
  for (const [i, folder] of ['api', 'web'].entries()) {
    await press('T', 'control')
    await page.locator(`.session:nth-child(${i + 1}).active`).waitFor()
    await terminalWith(page, '$')
    await page.keyboard.type(`cd ~/${folder}`)
    await page.keyboard.press('Enter')
    await page.locator('.session.active .sub', { hasText: folder }).waitFor()
  }
  await press('1', 'alt')
  await page.locator('.session.active .sub', { hasText: 'api' }).waitFor()
  await app!.close()

  page = await launch()
  await page.locator('.session').nth(1).waitFor()
  await expect.poll(() => page.locator('.session .sub').allInnerTexts()).toEqual(['api', 'web'])
  await page.locator('.session.active .sub', { hasText: 'api' }).waitFor()
  await terminalWith(page, '$')
  await page.keyboard.type('pwd')
  await page.keyboard.press('Enter')
  await terminalWith(page, join(home, 'api'))
})

it('asks before closing the window or a tab only while something is running', async () => {
  const page = await launch()
  await app!.evaluate(({ dialog }) => {
    const asked: string[] = []
    Object.assign(globalThis, { asked })
    dialog.showMessageBox = (async (_: unknown, options: Electron.MessageBoxOptions) => {
      asked.push(options.detail ?? '')
      return { response: 0, checkboxChecked: false }
    }) as unknown as typeof dialog.showMessageBox
  })
  const asked = (): Promise<string[]> =>
    app!.evaluate((_, key) => globalThis[key] as string[], 'asked' as keyof typeof globalThis)
  const closeWindow = (): Promise<void> =>
    app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())

  const run = await openTerminal(page)
  await run('sleep 1000')
  await page.locator('.session .spinner').waitFor()
  await closeWindow()
  await expect.poll(asked).toEqual([expect.stringContaining('• sleep em ~')])
  await press('W', 'control')
  await expect.poll(asked).toHaveLength(2)
  expect(await page.locator('.session').count()).toBe(1)
  await page.keyboard.press('Control+c')
  await page.locator('.session .spinner').waitFor({ state: 'detached' })

  const closed = app!.waitForEvent('close')
  await closeWindow().catch(() => {}) // the app may be gone before it answers
  await closed
  app = undefined
})

it('runs commands in a terminal and follows its folder', async () => {
  const page = await launch()
  const run = await openTerminal(page)
  await page.locator('.session .sub', { hasText: /^~$/ }).waitFor()
  await run('mkdir -p projeto && cd projeto && echo ok-$((6*7))')
  await page.locator('.xterm-rows', { hasText: 'ok-42' }).waitFor()
  await page.locator('.session .sub', { hasText: /^projeto$/ }).waitFor()
  await page.getByTitle('Fechar').click()
  await page.locator('.session').waitFor({ state: 'detached' })
})

/** Stand-in for the CLI: sets the title, prints until ~/stop exists, then waits for input. */
function fakeClaude(): void {
  const path = join(home, 'claude')
  writeFileSync(
    path,
    `#!/bin/bash
printf '\\033]0;✳ Arrumando o login\\007'
while [ ! -e "$HOME/stop" ]; do echo trabalhando; sleep 0.05; done
read -r
`
  )
  chmodSync(path, 0o755)
}

/** Records notifications instead of showing them, and controls whether we look focused. */
async function captureNotifications(focused: boolean): Promise<{
  shown: () => Promise<{ title: string; body: string }[]>
  click: () => Promise<void>
}> {
  await app!.evaluate(({ BrowserWindow, Notification }, focused) => {
    const log: Electron.Notification[] = []
    Object.assign(globalThis, { notifications: log })
    BrowserWindow.prototype.isFocused = () => focused
    Notification.isSupported = () => true
    Notification.prototype.show = function () {
      log.push(this)
    }
  }, focused)
  const list = 'notifications' as keyof typeof globalThis
  return {
    shown: () =>
      app!.evaluate(
        (_, list) =>
          (globalThis[list] as Electron.Notification[]).map(({ title, body }) => ({ title, body })),
        list
      ),
    click: () =>
      app!.evaluate((_, list) => {
        ;(globalThis[list] as Electron.Notification[])[0].emit('click')
      }, list)
  }
}

/** Runs the main process clock 10x faster, so a minute of work takes 6 seconds. */
const speedUpClock = (): Promise<void> =>
  app!.evaluate(() => {
    const real = Date.now.bind(Date)
    const start = real()
    Date.now = () => start + (real() - start) * 10
  })

it.each([
  { focused: false, expected: [{ title: 'Claude Code parou em ~', body: 'Arrumando o login' }] },
  { focused: true, expected: [] }
])('marks a tab whose agent stopped (window focused: $focused)', async ({ focused, expected }) => {
  fakeClaude()
  const page = await launch()
  const { shown, click } = await captureNotifications(focused)
  await speedUpClock()
  const run = await openTerminal(page)
  await run('~/claude')
  await page.locator('.session .spinner').waitFor()
  await page.getByRole('button', { name: '+ Novo terminal' }).click()
  await page.locator('.session').nth(1).waitFor()
  const clock = (): Promise<number> => app!.evaluate(() => Date.now())
  const minuteLater = (await clock()) + 62_000
  await expect.poll(clock, { timeout: 15_000 }).toBeGreaterThan(minuteLater)
  expect(await shown()).toEqual([])
  writeFileSync(join(home, 'stop'), '')

  await page.locator('.session .attention').waitFor()
  expect(await shown()).toEqual(expected)
  if (focused) await page.locator('.session').first().click()
  else await click()
  await page.locator('.session.active', { hasText: 'Claude Code' }).waitFor()
  await page.locator('.session .attention').waitFor({ state: 'detached' })
})

it('shows agent, model, task and activity of a running Claude', async () => {
  const project = join(home, 'meu_app')
  mkdirSync(project)
  const logs = join(home, '.claude/projects', project.replace(/[^a-zA-Z0-9]/g, '-'))
  mkdirSync(logs, { recursive: true })
  writeFileSync(join(logs, 's.jsonl'), '{"message":{"model":"claude-opus-5-5"}}')
  fakeClaude()

  const page = await launch()
  const run = await openTerminal(page)
  await run('cd ~/meu_app && ~/claude')
  await page.locator('.session .title', { hasText: 'Claude Code · Opus 5.5' }).waitFor()
  await page.locator('.session .sub', { hasText: /^Arrumando o login$/ }).waitFor()
  await page.locator('.session .spinner').waitFor()
  writeFileSync(join(home, 'stop'), '')
  await page.locator('.session .spinner').waitFor({ state: 'detached' })
})

it('asks before wrapping another statusLine, then updates usage live', async () => {
  const settings = join(home, '.claude/settings.json')
  writeFileSync(settings, '{"statusLine":{"type":"command","command":"cat"}}')
  const page = await launch()
  await page.getByRole('button', { name: 'Ativar' }).click()
  await page.getByText('Sem dados recentes').waitFor()
  expect(readFileSync(settings, 'utf8')).toContain('tidewatch/statusline.sh')

  const notifications = await captureNotifications(false)
  const inHours = (h: number): number => Math.floor(Date.now() / 1000) + h * 3600
  writeFileSync(
    join(home, '.config/tidewatch/statusline-input.json'),
    JSON.stringify({
      rate_limits: {
        five_hour: { used_percentage: 33, resets_at: inHours(2) },
        seven_day: { used_percentage: 16, resets_at: inHours(12) }
      }
    })
  )
  await page.locator('.usage-head', { hasText: '33%' }).waitFor()
  await page.getByText('Ainda dá para usar 84%').waitFor()
  expect(await notifications.shown()).toMatchObject([{ title: 'Ainda dá para usar 84% da semana' }])
  await page.locator('.usage-head').click()
  await page.locator('.meter').first().waitFor({ state: 'detached' })
})
