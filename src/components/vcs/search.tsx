'use client'

import type { CSSProperties } from 'react'
import { Icon } from './icon'

type SearchFieldProps = {
  label?: string
  placeholder?: string
  value?: string
  defaultValue?: string
  size?: 'md' | 'lg'
  name?: string
  autoFocus?: boolean
  onChange?: (value: string) => void
  style?: CSSProperties
}

export function SearchField(p: SearchFieldProps) {
  return (
    <label className={['vcs-search', p.size === 'lg' && 'vcs-search--lg'].filter(Boolean).join(' ')} style={p.style}>
      <Icon name="search" />
      <span className="vcs-sr">{p.label ?? 'Search'}</span>
      <input
        type="search"
        name={p.name}
        placeholder={p.placeholder ?? 'Search accounts, QUO numbers, items…'}
        value={p.value}
        defaultValue={p.defaultValue}
        autoFocus={p.autoFocus}
        onChange={p.onChange ? (e) => p.onChange!(e.target.value) : undefined}
        aria-label={p.label ?? 'Search'}
      />
    </label>
  )
}
