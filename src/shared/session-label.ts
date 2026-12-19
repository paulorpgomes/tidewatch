import { AGENT_LABELS, type AgentKind } from './types'

export function folderName(cwd: string | undefined, home: string): string {
  if (!cwd) return '…'
  if (cwd === home) return '~'
  return cwd === '/' ? '/' : cwd.split('/').filter(Boolean).pop() || cwd
}

/** Strips the spinner/status glyph agents prepend to the title and drops generic titles. */
export function taskSummary(agent: AgentKind, rawTitle?: string): string | undefined {
  // Plain shells put "user@host: dir" in the title; the folder is already shown.
  if (agent === 'shell' || !rawTitle) return undefined
  const clean = rawTitle.replace(/^[^\p{L}\p{N}]+/u, '').trim()
  const generic = [AGENT_LABELS[agent], agent].map((x) => x.toLowerCase())
  return clean && !generic.includes(clean.toLowerCase()) ? clean : undefined
}
