'use client'

// Searchable picker (2.2) for accounts, people, projects and users. Typing
// filters the list; arrows and Enter pick; Esc closes. Optionally offers
// "Create … as new account" at the bottom. Posts the chosen value through a
// hidden input. Replaces PickerField's separate dialog.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icon'
import { usePopoverStyle } from './popover'

export type ComboOption = { value: string; label: string; hint?: string }

const fold = (s: string) => s.normalize('NFKC').toLowerCase()

/**
 * Options whose label or hint contains every word typed, in any order; the
 * ones whose label starts with the query come first. Max `limit`.
 */
export function filterOptions(options: ComboOption[], query: string, limit = 50): ComboOption[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return options.slice(0, limit)
  const q = fold(query.trim())
  const hits = options.filter((o) => {
    const hay = fold(`${o.label} ${o.hint ?? ''}`)
    return words.every((w) => hay.includes(w))
  })
  hits.sort((a, b) => Number(fold(b.label).startsWith(q)) - Number(fold(a.label).startsWith(q)))
  return hits.slice(0, limit)
}

/** Wrap the first match of `query` in <mark>. */
function highlight(text: string, query: string): ReactNode {
  const q = query.trim()
  if (!q) return text
  const i = fold(text).indexOf(fold(q))
  if (i < 0) return text
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  )
}

type Props = {
  id?: string
  name?: string
  options: ComboOption[]
  value: string | null
  onChange: (value: string | null, option: ComboOption | null) => void
  placeholder?: string
  /** Offer "Create … as new …" when the text matches nothing exactly. */
  onCreate?: (text: string) => void
  createNoun?: string
  invalid?: boolean
  disabled?: boolean
  ariaLabel?: string
}

export function Combo({
  id,
  name,
  options,
  value,
  onChange,
  placeholder = 'Search',
  onCreate,
  createNoun = 'account',
  invalid,
  disabled,
  ariaLabel,
}: Props) {
  const autoId = useId()
  const inputId = id ?? autoId
  const listId = `${inputId}-list`
  const selected = options.find((o) => o.value === value) ?? null
  const [text, setText] = useState(selected?.label ?? '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const listStyle = usePopoverStyle(open, box, { height: 280, matchWidth: true })

  // Follow outside changes to the value: adjust state while rendering.
  const [seen, setSeen] = useState(selected?.label ?? '')
  if ((selected?.label ?? '') !== seen) {
    setSeen(selected?.label ?? '')
    setText(selected?.label ?? '')
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close()
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  })

  const query = selected && text === selected.label ? '' : text
  const shown = useMemo(() => filterOptions(options, query), [options, query])
  const exact = shown.some((o) => fold(o.label) === fold(text.trim()))
  const canCreate = Boolean(onCreate && text.trim().length >= 2 && !exact)
  const total = shown.length + (canCreate ? 1 : 0)

  function close() {
    setOpen(false)
    setText(selected?.label ?? '')
  }
  function choose(i: number) {
    if (i < shown.length) {
      const o = shown[i]
      onChange(o.value, o)
      setText(o.label)
      setOpen(false)
    } else if (canCreate) {
      onCreate!(text.trim())
      setOpen(false)
    }
  }

  return (
    <div className={`vcs-combo${open ? ' is-open' : ''}`} ref={root}>
      <div className="vcs-input" ref={box}>
        <Icon name="search" size={16} />
        <input
          id={inputId}
          className="vcs-input__el"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && total ? `${listId}-${active}` : undefined}
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel}
          autoComplete="off"
          placeholder={placeholder}
          disabled={disabled}
          value={text}
          // Click, typing or ↓ opens the list; focus alone does not, or the
          // dialog's first-field and first-error focus would drop it over the
          // form and its Save button (CRM-016).
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
            setOpen(true)
            if (!e.target.value) onChange(null, null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setActive((a) => Math.min(a + 1, Math.max(total - 1, 0)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter' && open && total) {
              e.preventDefault()
              choose(active)
            } else if (e.key === 'Escape' && open) {
              e.preventDefault()
              close()
            }
          }}
        />
      </div>
      {name ? <input type="hidden" name={name} value={value ?? ''} /> : null}
      <ul className="vcs-combo__list" id={listId} role="listbox" style={listStyle}>
        {shown.map((o, i) => (
          <li
            key={o.value}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={o.value === value}
            className={`vcs-combo__opt${i === active ? ' is-active' : ''}`}
            onPointerDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(i)}
          >
            <span>{highlight(o.label, query)}</span>
            {o.hint ? <small>{o.hint}</small> : null}
          </li>
        ))}
        {shown.length === 0 && !canCreate ? <li className="vcs-combo__empty">Nothing matches “{text}”.</li> : null}
        {canCreate ? (
          <li
            id={`${listId}-${shown.length}`}
            role="option"
            aria-selected={false}
            className={`vcs-combo__opt vcs-combo__opt--new${active === shown.length ? ' is-active' : ''}`}
            onPointerDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(shown.length)}
            onClick={() => choose(shown.length)}
          >
            <Icon name="plus" size={16} />
            Create “{text.trim()}” as new {createNoun}
          </li>
        ) : null}
      </ul>
    </div>
  )
}
