import { useEffect, useRef } from 'react'
import { AGENT_LABELS, type AgentKind } from '../../../shared/types'
import { folderName, taskSummary } from '../../../shared/session-label'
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

export default function Sidebar({
  width,
  sessions,
  activeId,
  onSelect,
  onClose,
  onNew
}: Props): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    listRef.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar-list" ref={listRef}>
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
                <div className="sub">{summary ?? folderName(s.info?.cwd, window.api.homeDir)}</div>
              </div>
              {/* Status and close button share one slot; hovering the row swaps them. */}
              <span className="tail">
                {working && <span className="spinner" title="Rodando" />}
                {!working && s.attention && s.id !== activeId && (
                  <span className="attention" title="Parou enquanto você estava em outra aba" />
                )}
                <button
                  className="close"
                  title="Fechar"
                  onClick={(e) => {
                    e.stopPropagation()
                    onClose(s.id)
                  }}
                >
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M3 3l6 6M9 3l-6 6" />
                  </svg>
                </button>
              </span>
            </div>
          )
        })}
      </div>
      <div className="sidebar-footer">
        <UsageFooter />
        <button className="btn" onClick={onNew} title="Ctrl+T">
          + Novo terminal
        </button>
      </div>
    </aside>
  )
}
