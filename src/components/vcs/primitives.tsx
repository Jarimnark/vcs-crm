'use client'

// Primitive DS components. Ported verbatim from the prototype's e9018b3e.bin bundle.
import type { ReactNode } from 'react'
import { Icon, type IconName } from './icon'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/* ---------- Button ---------- */

type ButtonProps = {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'md' | 'lg'
  icon?: IconName
  block?: boolean
  href?: string
  onClick?: () => void
  disabled?: boolean
  type?: 'button' | 'submit' | 'reset'
  ariaLabel?: string
  children?: ReactNode
}

export function Button(p: ButtonProps) {
  const cls = cx('vcs-btn', 'vcs-btn--' + (p.variant ?? 'primary'), p.size === 'lg' && 'vcs-btn--lg', p.block && 'vcs-btn--block')
  const icon = p.icon ? <Icon name={p.icon} size={p.size === 'lg' ? 18 : 16} /> : null
  if (p.href) {
    return (
      <a className={cls} href={p.href} onClick={p.onClick} aria-label={p.ariaLabel}>
        {icon}
        {p.children}
      </a>
    )
  }
  return (
    <button type={p.type ?? 'button'} className={cls} onClick={p.onClick} disabled={p.disabled} aria-label={p.ariaLabel}>
      {icon}
      {p.children}
    </button>
  )
}

/* ---------- Tag ---------- */

export type TagTone = 'alert' | 'alert-soft' | 'alert-solid' | 'info' | 'neutral' | 'grey' | 'outline' | 'success' | 'warn'

export function Tag({ tone = 'grey', icon, children }: { tone?: TagTone; icon?: IconName; children?: ReactNode }) {
  return (
    <span className={cx('vcs-tag', 'vcs-tag--' + tone)}>
      {icon ? <Icon name={icon} size={13} /> : null}
      {children}
    </span>
  )
}

/* ---------- CountBadge ---------- */

export function CountBadge({ tone = 'blue', ariaLabel, children }: { tone?: 'blue' | 'red' | 'amber' | 'onDark'; ariaLabel?: string; children?: ReactNode }) {
  return (
    <span className={cx('vcs-count', 'vcs-count--' + tone)} aria-label={ariaLabel}>
      {children}
    </span>
  )
}

/* ---------- Money ---------- */

const SYMBOL: Record<string, string> = { THB: '฿', EUR: '€', USD: '$' }

type MoneyProps = {
  amount: number | string | null | undefined
  currency?: string
  decimals?: number
  inline?: boolean
  basis?: string
}

export function Money({ amount, currency = 'THB', decimals, inline, basis }: MoneyProps) {
  const cur = currency.toUpperCase()
  const n = Number(amount ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 2,
  })
  const text = SYMBOL[cur] ? SYMBOL[cur] + n : cur + ' ' + n
  return (
    <span className={cx('vcs-money', inline && 'vcs-money--inline')}>
      <span className="vcs-money__v">{text}</span>
      {basis ? <span className="vcs-money__basis">{basis}</span> : null}
    </span>
  )
}

/* ---------- Progress ---------- */

export function Progress({ value, label }: { value: number; label?: string }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <span className="vcs-progress">
      <span className="vcs-progress__bar" aria-hidden="true">
        <span className="vcs-progress__fill" style={{ width: v + '%' }} />
      </span>
      <span className="vcs-progress__text">
        <b>{v}%</b> {label ?? ''}
      </span>
    </span>
  )
}

/* ---------- StatusBadge ---------- */

const STATUS_TONE: Record<string, TagTone> = { Open: 'outline', Won: 'success', Lost: 'grey' }

export function StatusBadge({ status }: { status: 'Open' | 'Won' | 'Lost' | string }) {
  return <Tag tone={STATUS_TONE[status] ?? 'grey'}>{status}</Tag>
}
