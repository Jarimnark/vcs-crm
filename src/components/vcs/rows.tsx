'use client'

// Row components — TaskRow + ListRow. Share the same grid; CSS collapses the side
// column under the title at container-width < 520px.
import type { ReactNode } from 'react'
import { Icon } from './icon'
import { Tag } from './primitives'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/* ---------- TaskRow (2.4) ---------- */

type TaskRowProps = {
  title: string
  /** Task type (Call, Email, …): first in the meta line. */
  type?: string
  context?: ReactNode
  /** Someone else's task (Everyone). */
  owner?: string
  due: string
  dueTone?: 'alert' | 'warn' | 'neutral'
  overdue?: boolean
  reorder?: boolean
  done?: boolean
  href?: string
  /** Assignee, creator or manager only; otherwise no tick (ADR-0053). */
  canTick?: boolean
  onToggle?: () => void
}

export function TaskRow(p: TaskRowProps) {
  const done = !!p.done
  const canTick = p.canTick ?? true
  const tag = done ? (
    <Tag tone="success" icon="check">
      Done
    </Tag>
  ) : p.overdue ? (
    <Tag tone="alert" icon="alert">
      {p.due}
    </Tag>
  ) : (
    <Tag tone={p.dueTone ?? 'neutral'}>{p.due}</Tag>
  )
  const meta: ReactNode[] = []
  if (p.reorder)
    meta.push(
      <span key="auto" className="vcs-row__auto">
        <Icon name="repeat" size={13} />
        Auto reorder
      </span>,
    )
  if (p.type)
    meta.push(
      <span key="type" className="vcs-row__type">
        {p.type}
      </span>,
    )
  if (p.context) meta.push(<span key="ctx">{p.context}</span>)
  if (p.owner) meta.push(<span key="owner">{p.owner}</span>)
  return (
    <div className={cx('vcs-taskrow', done && 'is-done', p.overdue && !done && 'is-overdue')}>
      <div className="vcs-row__grid">
        {canTick ? (
          <label className="vcs-row__check">
            <input
              type="checkbox"
              checked={done}
              onChange={() => p.onToggle?.()}
              aria-label={(done ? 'Mark not done: ' : 'Mark done: ') + p.title}
            />
          </label>
        ) : (
          <span className="vcs-row__check" aria-hidden="true" />
        )}
        <div className="vcs-row__main">
          {p.href ? (
            <a className="vcs-row__title" href={p.href}>
              {p.title}
            </a>
          ) : (
            <span className="vcs-row__title">{p.title}</span>
          )}
          {meta.length ? (
            <div className="vcs-row__ctx">
              {meta.map((m, i) => (
                <span key={i}>
                  {i > 0 ? ' · ' : null}
                  {m}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="vcs-row__side">{tag}</div>
        {p.href ? (
          <span className="vcs-row__chev" aria-hidden="true">
            <Icon name="chevron" />
          </span>
        ) : null}
      </div>
    </div>
  )
}

/* ---------- ListRow ---------- */

type ListRowProps = {
  title: string
  context?: ReactNode
  href?: string
  children?: ReactNode
}

export function ListRow({ title, context, href, children }: ListRowProps) {
  return (
    <div className="vcs-listrow">
      <div className="vcs-row__grid">
        <div className="vcs-row__main">
          {/* Not a link when there is nowhere to go (a "#" link jumps to the top). */}
          {href ? (
            <a className="vcs-row__title" href={href}>
              {title}
            </a>
          ) : (
            <span className="vcs-row__title">{title}</span>
          )}
          {context ? <div className="vcs-row__ctx">{context}</div> : null}
        </div>
        <div className="vcs-row__side">{children}</div>
        {href ? (
          <span className="vcs-row__chev" aria-hidden="true">
            <Icon name="chevron" />
          </span>
        ) : null}
      </div>
    </div>
  )
}
