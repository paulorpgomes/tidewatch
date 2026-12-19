import { homedir } from 'os'
import { join } from 'path'

/** Shared with the statusLine wrapper, which writes next to itself. */
export const TIDEWATCH_DIR = join(
  process.env.XDG_CONFIG_HOME || join(homedir(), '.config'),
  'tidewatch'
)
export const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
