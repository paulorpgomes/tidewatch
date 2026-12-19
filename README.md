<p align="center"><img src="build/icon.png" width="96" alt=""></p>

# Tidewatch

A terminal manager for AI coding agents that also helps you use up your Claude
credits before they reset. For Ubuntu and other Debian-based Linux distributions.

![Tidewatch with several terminals open and the usage panel](docs/screenshot.png)

- **Every agent at a glance.** The sidebar shows which agent runs in each tab, what it is
  working on, and whether it is busy. Claude Code, Codex, OpenCode, Gemini and Grok are
  recognized; the model is shown for Claude Code only.
- **Claude usage.** How much of the 5-hour and weekly limits is used, when they reset, and
  whether you are on pace to run out or to leave credits behind.
- **Quiet notifications.** Only while you are in another window: when an agent stops after at
  least a minute of work, and once a week if credits are about to expire.
- **Tabs come back.** Terminals reopen in the same folders the next time you start the app.

The interface is in Brazilian Portuguese.

## Install

Download the `.deb` (amd64) from the [latest release](https://github.com/paulorpgomes/tidewatch/releases/latest), then:

```bash
sudo apt install ./tidewatch_*_amd64.deb
```

## Shortcuts

| Keys                            | Action                |
| ------------------------------- | --------------------- |
| `Ctrl+T`                        | New terminal          |
| `Ctrl+W`                        | Close terminal        |
| `Ctrl+Tab` / `Ctrl+Shift+Tab`   | Next / previous       |
| `Alt+1` … `Alt+9`               | Go to terminal 1 to 9 |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copy / paste          |

`Ctrl+W` asks first if something is still running. It replaces the shell's "delete word"; use
`Alt+Backspace` for that.

## How usage tracking works

Claude Code reports your limits to its [status line](https://code.claude.com/docs/en/statusline)
command. Tidewatch reads them from there: it never touches your Claude login and sends nothing
over the network.

This means it changes one setting in `~/.claude/settings.json`:

- If no status line is configured, Tidewatch sets its own on first start.
- If you already have one, nothing changes until you click **Ativar**. Yours then keeps
  working: Tidewatch saves the numbers and passes everything on to it.
- The file is backed up next to the original before every change.

To undo it, remove `statusLine` from `settings.json`, or restore a
`settings.json.tidewatch-backup-*` file. Tidewatch will not add it back. Do this before
uninstalling, since the package does not revert it.

Numbers update while Claude Code is in use, so they can lag behind after usage elsewhere.

## Development

Requires Node.js 24, Python 3 and a C++ compiler (`sudo apt install build-essential`).

```bash
npm install
npm run dev:nosandbox   # Ubuntu only allows Chromium's sandbox for the installed app
```

```bash
npm run lint
npm run typecheck
npm test                                 # unit tests
npm run build && npm run test:e2e        # drives the real app, without opening windows
npm run build:linux                      # .deb in dist/
```

Pushing a `v*` tag that matches the version in `package.json` runs all checks and publishes the
release.

## License

[MIT](LICENSE). Agent logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons) and
belong to their respective owners.
