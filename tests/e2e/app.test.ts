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
afterEach(async () => {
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
    args: [...(packaged ? [] : ['.']), '--no-sandbox', `--user-data-dir=${join(home, 'data')}`],
    env
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15_000)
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

it('shows agent, model, task and activity of a running Claude', async () => {
  const project = join(home, 'meu_app')
  mkdirSync(project)
  const logs = join(home, '.claude/projects', project.replace(/[^a-zA-Z0-9]/g, '-'))
  mkdirSync(logs, { recursive: true })
  writeFileSync(join(logs, 's.jsonl'), '{"message":{"model":"claude-opus-5-5"}}')
  // Stand-in for the CLI: sets the title, prints until told to stop, then waits for input.
  const fake = join(home, 'claude')
  writeFileSync(
    fake,
    `#!/bin/bash
printf '\\033]0;✳ Arrumando o login\\007'
while [ ! -e "$HOME/stop" ]; do echo trabalhando; sleep 0.2; done
read -r
`
  )
  chmodSync(fake, 0o755)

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
  await page.locator('.usage-head').click()
  await page.locator('.meter').first().waitFor({ state: 'detached' })
})
