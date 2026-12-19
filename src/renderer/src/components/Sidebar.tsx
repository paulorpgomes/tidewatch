import { AGENT_LABELS, type AgentKind } from '../../../shared/types'
import type { Session } from '../App'
import UsageFooter from './UsageFooter'
import claudeIcon from '../assets/agents/claude.svg'
import codexIcon from '../assets/agents/codex.svg'
import geminiIcon from '../assets/agents/gemini.svg'
import opencodeIcon from '../assets/agents/opencode.svg'
import grokIcon from '../assets/agents/grok.svg'

interface Props {
  width: number
  sessions: Session[]
  activeId: string | null
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onNew: () => void
}

// Logos: @lobehub/icons-static-svg (MIT); the marks belong to their respective owners.
const AGENT_ICON: Record<Exclude<AgentKind, 'shell'>, string> = {
  claude: claudeIcon,
  codex: codexIcon,
  opencode: opencodeIcon,
  gemini: geminiIcon,
  grok: grokIcon
}

const folderName = (cwd?: string): string => {
  if (!cwd) return '…'
  if (cwd === window.api.homeDir) return '~'
  return cwd === '/' ? '/' : cwd.split('/').filter(Boolean).pop() || cwd
}

/** Strips the spinner/status glyph agents prepend to the title and drops generic titles. */
function taskSummary(agent: AgentKind, rawTitle?: string): string | undefined {
  // Plain shells put "user@host: dir" in the title; the folder is already shown.
  if (agent === 'shell' || !rawTitle) return undefined
  const clean = rawTitle.replace(/^[^\p{L}\p{N}]+/u, '').trim()
  const generic = [AGENT_LABELS[agent], agent].map((x) => x.toLowerCase())
  return clean && !generic.includes(clean.toLowerCase()) ? clean : undefined
}

export default function Sidebar({
  width,
  sessions,
  activeId,
  onSelect,
  onClose,
  onNew
}: Props): React.JSX.Element {
  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar-list">
        {sessions.map((s) => {
          const agent = s.info?.agent ?? 'shell'
          const title = [AGENT_LABELS[agent], s.info?.model].filter(Boolean).join(' · ')
          const summary = taskSummary(agent, s.title)
          const working = !s.exited && s.info?.status === 'working'
          return (
            <div
              key={s.id}
              className={`session${s.id === activeId ? ' active' : ''}${s.exited ? ' exited' : ''}`}
              onClick={() => onSelect(s.id)}
              title={s.info?.cwd}
            >
              <span className="icon">
                {agent === 'shell' ? (
                  <span className="shell-glyph">&gt;_</span>
                ) : (
                  <img src={AGENT_ICON[agent]} alt={AGENT_LABELS[agent]} draggable={false} />
                )}
              </span>
              <div className="meta">
                <div className="title">{title}</div>
                <div className="sub">{summary ?? folderName(s.info?.cwd)}</div>
              </div>
              {working && <span className="spinner" title="Rodando" />}
              <button
                className="close"
                title="Fechar"
                onClick={(e) => {
                  e.stopPropagation()
                  onClose(s.id)
                }}
              >
                ✕
              </button>
            </div>
          )
        })}
      </div>
      <div className="sidebar-footer">
        <UsageFooter />
        <button className="btn" onClick={onNew}>
          + Novo terminal
        </button>
      </div>
    </aside>
  )
}
