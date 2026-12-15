'use client'

// Primitive DS components. Ported verbatim from the prototype's e9018b3e.bin bundle.
import type { ReactNode } from 'react'
import { Icon, type IconName } from './icon'
import { formatCurrency } from '@/lib/format/money'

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
  /** Submit a form by id (a dialog's action sits outside the form). */
  form?: string
  ariaLabel?: string
  /**
   * Loading (2.1): spinner + "Saving…", locked so a double tap cannot submit
   * twice. Not the same as disabled: Save is never greyed out.
   */
  loading?: boolean
  loadingLabel?: string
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
  if (p.loading) {
    return (
      <button type="button" className={cls} aria-busy="true" aria-disabled="true" aria-label={p.ariaLabel}>
        <span className="vcs-spin" aria-hidden="true" />
        {p.loadingLabel ?? 'Saving…'}
      </button>
    )
  }
  return (
    <button
      type={p.type ?? 'button'}
      form={p.form}
      className={cls}
      onClick={p.onClick}
      disabled={p.disabled}
      aria-label={p.ariaLabel}
    >
      {icon}
      {p.children}
    </button>
  )
}

/* ---------- Tag ---------- */

// 2.3: eight tones; alert-solid was dropped (nothing needs a louder signal than red text).
export type TagTone = 'alert' | 'alert-soft' | 'info' | 'neutral' | 'grey' | 'outline' | 'success' | 'warn'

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

type MoneyProps = {
  amount: number | string | null | undefined
  currency?: string
  /** Whole units: stats and table totals only (design 2.4). Default: two decimals. */
  whole?: boolean
  inline?: boolean
  basis?: string
}

export function Money({ amount, currency = 'THB', whole, inline, basis }: MoneyProps) {
  const text = formatCurrency(amount, currency, { whole })
  return (
    <span className={cx('vcs-money', inline && 'vcs-money--inline')}>
      <span className="vcs-money__v">{text}</span>
      {basis ? <span className="vcs-money__basis">{basis}</span> : null}
    </span>
  )
}

/* ---------- Progress ---------- */

/** `frozen`: a lost project's progress, kept as where it was lost (2.4). */
export function Progress({ value, label, frozen }: { value: number; label?: string; frozen?: boolean }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <span className={cx('vcs-progress', frozen && 'vcs-progress--frozen')}>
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
