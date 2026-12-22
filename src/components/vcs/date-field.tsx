'use client'

// Date field (2.2, ADR-0055): typed as DD/MM/BBBB, or picked on a calendar
// shown in Buddhist-era years. A year typed as 2026 is understood as C.E. and
// shown as 2569. The form posts ISO C.E. (`2026-12-08`) through a hidden
// input, so the server never sees a B.E. date.
import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from './icon'
import { usePopoverStyle } from './popover'
import { beYear, parseDateInput, todayIso } from '@/lib/format/date'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DOW = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

const pad = (n: number) => String(n).padStart(2, '0')

/** ISO → what the field shows: 08/12/2569. */
export function isoToDisplay(iso: string | null | undefined): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return `${pad(d)}/${pad(m)}/${beYear(y)}`
}

/** 42 ISO dates (six Monday-first weeks) covering the month of `year`/`month` (1–12). */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const lead = (first.getUTCDay() + 6) % 7 // Monday = 0
  const start = Date.UTC(year, month - 1, 1 - lead)
  return Array.from({ length: 42 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10))
}

type Props = {
  id?: string
  /** Posted as ISO under this name. */
  name?: string
  value: string | null
  onChange: (iso: string | null) => void
  required?: boolean
  invalid?: boolean
  disabled?: boolean
  ariaLabel?: string
  /** Called when typed text is not a real date (null when it becomes valid). */
  onTextError?: (message: string | null) => void
}

export function DateField({ id, name, value, onChange, required, invalid, disabled, ariaLabel, onTextError }: Props) {
  const autoId = useId()
  const inputId = id ?? autoId
  const [text, setText] = useState(isoToDisplay(value))
  const [open, setOpen] = useState(false)
  const today = todayIso()
  const initial = (value ?? today).split('-').map(Number)
  const [view, setView] = useState<{ y: number; m: number }>({ y: initial[0], m: initial[1] })
  const root = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const calStyle = usePopoverStyle(open, box, { height: 340, width: 308 })

  // Follow outside changes (e.g. a form reset): adjust state while rendering.
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setText(isoToDisplay(value))
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    // Capture phase, before a surrounding dialog's Esc handler, which skips
    // handled events: Esc closes only this popup (BUG-6).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  function commit(raw: string) {
    if (!raw.trim()) {
      onTextError?.(null)
      onChange(null)
      return
    }
    const iso = parseDateInput(raw)
    if (!iso) {
      onTextError?.('Use DD/MM/YYYY, for example 08/12/2569')
      return
    }
    onTextError?.(null)
    setText(isoToDisplay(iso))
    onChange(iso)
  }

  function pick(iso: string) {
    onTextError?.(null)
    onChange(iso)
    setText(isoToDisplay(iso))
    setOpen(false)
  }

  function shift(delta: number) {
    setView((v) => {
      const m0 = v.m - 1 + delta
      return { y: v.y + Math.floor(m0 / 12), m: ((m0 % 12) + 12) % 12 + 1 }
    })
  }

  const days = monthGrid(view.y, view.m)
  return (
    <div className={`vcs-date${open ? ' is-open' : ''}`} ref={root}>
      <div className="vcs-input" ref={box}>
        <input
          id={inputId}
          className="vcs-input__el"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          autoComplete="off"
          value={text}
          required={required}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit((e.target as HTMLInputElement).value)
            }
          }}
        />
        <button
          type="button"
          className="vcs-iconbtn vcs-date__open"
          aria-label="Open calendar"
          aria-haspopup="dialog"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => {
            const base = (value ?? today).split('-').map(Number)
            setView({ y: base[0], m: base[1] })
            setOpen((o) => !o)
          }}
        >
          <Icon name="calendar" size={20} />
        </button>
      </div>
      {name ? <input type="hidden" name={name} value={value ?? ''} /> : null}
      {open ? (
        <div className="vcs-cal" role="dialog" aria-label="Choose date" style={{ ...calStyle, maxHeight: undefined }}>
          <div className="vcs-cal__head">
            <button type="button" className="vcs-iconbtn" aria-label="Previous month" onClick={() => shift(-1)}>
              <Icon name="back" size={18} />
            </button>
            <b className="vcs-cal__title">
              {MONTHS[view.m - 1]} {beYear(view.y)}
            </b>
            <button type="button" className="vcs-iconbtn" aria-label="Next month" onClick={() => shift(1)}>
              <Icon name="chevron" size={18} />
            </button>
          </div>
          <div className="vcs-cal__grid">
            {DOW.map((d) => (
              <span key={d} className="vcs-cal__dow">
                {d}
              </span>
            ))}
            {days.map((iso) => {
              const [y, m, d] = iso.split('-').map(Number)
              const cls = [
                'vcs-cal__d',
                m !== view.m && 'is-out',
                iso === today && 'is-today',
                iso === value && 'is-on',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <button
                  key={iso}
                  type="button"
                  className={cls}
                  aria-label={`${d} ${MONTHS[m - 1]} ${beYear(y)}`}
                  aria-pressed={iso === value}
                  onClick={() => pick(iso)}
                >
                  {d}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
