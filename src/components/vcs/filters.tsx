'use client'

// Filter components for list pages — FilterChips, FilterSelect, FilterToggle.
// Ported from the prototype's e9018b3e.bin bundle.

import type { ChangeEvent, ReactNode } from 'react'
import { Icon } from './icon'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/* ---------- FilterChips ---------- */

type Chip = {
  label: string
  count?: number
  active?: boolean
  alert?: boolean
  warn?: boolean
  onClick?: () => void
}

export function FilterChips({ items, label, fit }: { items: Chip[]; label?: string; fit?: boolean }) {
  return (
    <div className={cx('vcs-chips', fit && 'vcs-chips--fit')} role="group" aria-label={label ?? 'Filter'}>
      {items.map((it, i) => (
        <button
          key={i}
          type="button"
          className={cx('vcs-chip', it.active && 'is-active')}
          aria-pressed={!!it.active}
          onClick={it.onClick}
        >
          {it.label}
          {it.count != null ? (
            <span
              className={cx(
                'vcs-chip__n',
                it.alert && it.count > 0 && 'is-alert',
                it.warn && it.count > 0 && 'is-warn',
              )}
            >
              {it.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

/* ---------- FilterSelect ---------- */

type FilterSelectOption = { value: string; label: string }

export function FilterSelect({
  label,
  value,
  defaultValue = '',
  options,
  anyLabel,
  showValue,
  onChange,
}: {
  label: string
  value?: string
  defaultValue?: string
  options: FilterSelectOption[]
  /** Label when "any" is selected; pass `false` to disable the fallback option. */
  anyLabel?: string | false
  /** Show the chosen value next to the label even when it equals the default. */
  showValue?: boolean
  onChange?: (value: string) => void
}) {
  const val = value == null ? '' : String(value)
  const def = defaultValue == null ? '' : String(defaultValue)
  const cur = options.find((o) => String(o.value) === val)
  const on = val !== def && !!cur
  const shownValue = cur && (on || showValue) ? cur.label : null

  return (
    <label className={cx('vcs-fsel', on && 'is-on')}>
      <span className="vcs-fsel__k">
        {label}
        {shownValue ? ':' : ''}
      </span>
      {shownValue ? <span className="vcs-fsel__v">{shownValue}</span> : null}
      <Icon name="down" size={14} />
      <select
        className="vcs-fsel__el"
        value={val}
        aria-label={label}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange?.(e.target.value)}
      >
        {anyLabel !== false && !options.some((o) => String(o.value) === def) ? (
          <option value={def}>{anyLabel ?? 'Any'}</option>
        ) : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {on && onChange ? (
        <button
          type="button"
          className="vcs-fsel__x"
          aria-label={`Clear ${label}`}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onChange(def)
          }}
        >
          <Icon name="x" size={14} />
        </button>
      ) : null}
    </label>
  )
}

/* ---------- FilterToggle ---------- */

export function FilterToggle({
  label,
  active,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  onClick?: () => void
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      className={cx('vcs-fsel', active && 'is-on')}
      aria-pressed={!!active}
      onClick={onClick}
    >
      {active ? <Icon name="check" size={14} /> : null}
      <span className="vcs-fsel__k">{label}</span>
      {children}
    </button>
  )
}
