'use client'

// Layout DS components.
import type { ReactNode } from 'react'
import { Icon, type IconName } from './icon'
import { CountBadge, Money } from './primitives'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/* ---------- SectionPanel ---------- */

type SectionPanelProps = {
  id?: string
  title: string
  count?: number | string
  aside?: ReactNode
  tone?: 'alert' | 'warn'
  footer?: ReactNode
  children?: ReactNode
  className?: string
}

export function SectionPanel({ id, title, count, aside, tone, footer, children, className }: SectionPanelProps) {
  const headId = id ? id + '-head' : undefined
  const alert = tone === 'alert'
  const warn = tone === 'warn'
  return (
    <section className={cx('vcs-panel', alert && 'vcs-panel--alert', warn && 'vcs-panel--warn', className)} aria-labelledby={headId}>
      <div className="vcs-panel__head" id={headId}>
        <span>{title}</span>
        {count != null ? (
          <CountBadge tone={alert ? 'red' : warn ? 'amber' : 'blue'}>{count}</CountBadge>
        ) : null}
        {aside ? <span className="vcs-panel__aside">{aside}</span> : null}
      </div>
      <div className="vcs-panel__body">{children}</div>
      {footer ? <div className="vcs-panel__foot">{footer}</div> : null}
    </section>
  )
}

/* ---------- MoneyStat ---------- */

type MoneyStatProps = {
  label: string
  amount: number | string | null | undefined
  currency?: string
  basis?: string
  muted?: boolean
}

export function MoneyStat({ label, amount, currency, basis, muted }: MoneyStatProps) {
  return (
    <div className={cx('vcs-stat', muted && 'is-muted')}>
      <div className="vcs-stat__label">{label}</div>
      <div className="vcs-stat__v">
        <Money amount={amount} currency={currency} whole inline />
      </div>
      {basis ? <div className="vcs-stat__basis">{basis}</div> : null}
    </div>
  )
}

/* ---------- Tabs ---------- */

type TabItem = { label: string; href?: string; active?: boolean; count?: number | string; onClick?: () => void }

export function Tabs({ items, label, fit }: { items: TabItem[]; label?: string; fit?: boolean }) {
  return (
    <div className={cx('vcs-tabs', fit && 'vcs-tabs--fit')} role="tablist" aria-label={label ?? 'Sections'}>
      {items.map((it, i) =>
        it.href ? (
          <a
            key={i}
            role="tab"
            aria-selected={!!it.active}
            className={cx('vcs-tabs__t', it.active && 'is-on')}
            href={it.href}
            onClick={it.onClick}
          >
            {it.label}
            {it.count != null ? <span className="vcs-tabs__n">{it.count}</span> : null}
          </a>
        ) : (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={!!it.active}
            className={cx('vcs-tabs__t', it.active && 'is-on')}
            onClick={it.onClick}
          >
            {it.label}
            {it.count != null ? <span className="vcs-tabs__n">{it.count}</span> : null}
          </button>
        ),
      )}
    </div>
  )
}

/* ---------- Timeline ---------- */

type TimelineItem = { date: string; who?: string; icon?: IconName; title: string; detail?: string; tone?: 'alert' | 'warn' | 'success' }

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="vcs-tl">
      {items.map((it, i) => (
        <li key={i} className={cx('vcs-tl__i', it.tone && 'is-' + it.tone)}>
          <span className="vcs-tl__dot" aria-hidden="true">
            <Icon name={it.icon ?? 'info'} size={14} />
          </span>
          <div className="vcs-tl__body">
            <div className="vcs-tl__meta">
              {it.date}
              {it.who ? ' · ' + it.who : ''}
            </div>
            <div className="vcs-tl__title">{it.title}</div>
            {it.detail ? <div className="vcs-tl__detail">{it.detail}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}
