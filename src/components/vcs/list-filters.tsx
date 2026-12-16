'use client'

// URL-synced filter row for list pages. Pass the field definitions; this
// writes the chosen values back to the current URL's query string and
// navigates on every change (debounced for the search input).

import { useRef, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { FilterSelect } from './filters'
import { SearchField } from './search'

export type FilterSelectDef = {
  key: string
  label: string
  anyLabel?: string
  defaultValue?: string
  options: { value: string; label: string }[]
}

type Props = {
  placeholder?: string
  searchKey?: string
  filters?: FilterSelectDef[]
  /** No search box: only the selects (Reports). */
  noSearch?: boolean
}

export function ListFilters({ placeholder, searchKey = 'q', filters = [], noSearch }: Props) {
  const router = useRouter()
  const sp = useSearchParams()
  const initialQ = sp?.get(searchKey) ?? ''

  const [q, setQ] = useState(initialQ)
  const [, start] = useTransition()
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Push a new URL with a mutated key. Resets the page on any change.
  function push(mutator: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(sp?.toString() ?? '')
    mutator(next)
    next.delete('page')
    const qs = next.toString()
    start(() => router.push(qs ? `?${qs}` : '?'))
  }

  function onSearch(value: string) {
    setQ(value)
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = setTimeout(() => {
      push((p) => {
        if (value) p.set(searchKey, value)
        else p.delete(searchKey)
      })
    }, 300)
  }

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
      }}
    >
      {noSearch ? null : <SearchField value={q} placeholder={placeholder} onChange={onSearch} style={{ flex: '0 1 320px' }} />}
      {filters.map((f) => (
        <FilterSelect
          key={f.key}
          label={f.label}
          anyLabel={f.anyLabel}
          defaultValue={f.defaultValue ?? ''}
          value={sp?.get(f.key) ?? f.defaultValue ?? ''}
          options={f.options}
          onChange={(v) =>
            push((p) => {
              if (v && v !== (f.defaultValue ?? '')) p.set(f.key, v)
              else p.delete(f.key)
            })
          }
        />
      ))}
    </div>
  )
}
