'use client'

// Row components — TaskRow + ListRow. Share the same grid; CSS collapses the side
// column under the title at container-width < 520px.
import type { ReactNode } from 'react'
import { Icon } from './icon'
import { Tag } from './primitives'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/* ---------- TaskRow ---------- */

type TaskRowProps = {
  title: string
  context?: ReactNode
  due: string
  dueTone?: 'alert' | 'warn' | 'neutral'
  overdue?: boolean
  reorder?: boolean
  done?: boolean
  href?: string
  onToggle?: () => void
}

export function TaskRow(p: TaskRowProps) {
  const done = !!p.done
  const tag = done ? (
    <Tag tone="success" icon="check">
      Done
    </Tag>
  ) : (
    <Tag tone={p.overdue ? 'alert' : p.dueTone ?? 'neutral'}>{p.due}</Tag>
  )
  return (
    <div className={cx('vcs-taskrow', done && 'is-done', p.overdue && !done && 'is-overdue')}>
      <div className="vcs-row__grid">
        <label className="vcs-row__check">
          <input
            type="checkbox"
            checked={done}
            onChange={() => p.onToggle?.()}
            aria-label={(done ? 'Mark not done: ' : 'Mark done: ') + p.title}
          />
        </label>
        <div className="vcs-row__main">
          <a className="vcs-row__title" href={p.href ?? '#'}>
            {p.title}
          </a>
          <div className="vcs-row__ctx">
            {p.reorder ? (
              <span className="vcs-row__auto">
                <Icon name="repeat" size={13} />
                Auto reorder
              </span>
            ) : null}
            {p.reorder && p.context ? ' · ' : null}
            {p.context ?? null}
          </div>
        </div>
        <div className="vcs-row__side">{tag}</div>
        <span className="vcs-row__chev" aria-hidden="true">
          <Icon name="chevron" />
        </span>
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
