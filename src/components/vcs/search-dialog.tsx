'use client'

// Search over the page (design 2.5): desktop and tablet open this dialog
// from the rail's Search item or Ctrl/⌘ + K; phone goes to the /search page.
// Results come grouped by kind, five each, with "See all" opening the full
// page for that kind. Arrow keys move through the results; Enter opens one.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Icon, type IconName } from './icon'
import { useFocusTrap, useScrollLock } from './overlay'

export type SearchHitLite = { kind: string; id: number; title: string; subtitle?: string; href: string }
export type SearchResultLite = {
  q: string
  counts: Record<string, number>
  groups: { kind: string; label: string; rows: SearchHitLite[] }[]
}

const KIND_ICON: Record<string, IconName> = {
  quotation: 'quote',
  account: 'building',
  project: 'folder',
  person: 'phone',
  item: 'tasks',
  document: 'doc',
}

export function SearchDialog({
  open,
  onClose,
  search,
}: {
  open: boolean
  onClose: () => void
  search: (q: string) => Promise<SearchResultLite>
}) {
  const router = useRouter()
  const ref = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [result, setResult] = useState<SearchResultLite | null>(null)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const seq = useRef(0)
  // Each opening starts empty; the old text made typing append to it (BUG-4).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setQ('')
      setResult(null)
      setActive(0)
    }
  }
  useFocusTrap(open, ref, 'input')
  useScrollLock(open)

  useEffect(() => {
    const term = q.trim()
    const n = ++seq.current
    if (term.length < 2) return
    const t = setTimeout(async () => {
      setLoading(true)
      const r = await search(term)
      if (n !== seq.current) return
      setResult(r)
      setActive(0)
      setLoading(false)
    }, 200)
    return () => clearTimeout(t)
  }, [q, search])

  const term = q.trim()
  const shown = term.length >= 2 ? result : null
  const flat = shown?.groups.flatMap((g) => g.rows) ?? []

  function go(href: string) {
    onClose()
    router.push(href)
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, flat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (flat[active]) go(flat[active].href)
      else if (term.length >= 2) go(`/search?q=${encodeURIComponent(term)}`)
    }
  }

  if (!open) return null
  let index = -1
  return (
    <div className="vcs-ov vcs-ov--sheet vcs-sdlg" ref={ref} onKeyDown={onKey}>
      <button type="button" className="vcs-ov__scrim" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div className="vcs-dlg vcs-sdlg__box" role="dialog" aria-modal="true" aria-label="Search">
        <div className="vcs-sdlg__field">
          <Icon name="search" size={20} />
          <input
            className="vcs-sdlg__input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="QUO or PRJ number, account, person, item, file name…"
            aria-label="Search"
            aria-controls="vcs-sdlg-results"
            aria-activedescendant={flat[active] ? `vcs-sdlg-${active}` : undefined}
            autoComplete="off"
          />
          {loading && term.length >= 2 ? <span className="vcs-spin" aria-hidden="true" /> : null}
          <button type="button" className="vcs-iconbtn" aria-label="Close search" onClick={onClose}>
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="vcs-sdlg__results" id="vcs-sdlg-results" role="listbox" aria-label="Results">
          {term.length < 2 ? (
            <p className="vcs-sdlg__hint">Type two characters or more. Quotation and project numbers work in part: “QUO6905”, “PRJ-2569-00”.</p>
          ) : shown && shown.groups.length === 0 && !loading ? (
            <p className="vcs-sdlg__hint">Nothing matches “{term}”.</p>
          ) : (
            shown?.groups.map((g) => (
              <div key={g.kind} className="vcs-sdlg__group">
                <div className="vcs-sdlg__ghead">
                  <span>{g.label}</span>
                  {(shown.counts[g.kind] ?? 0) > g.rows.length ? (
                    <a className="vcs-link" href={`/search?q=${encodeURIComponent(term)}&kind=${g.kind}`} onClick={(e) => (e.preventDefault(), go(`/search?q=${encodeURIComponent(term)}&kind=${g.kind}`))}>
                      See all {shown.counts[g.kind]}
                    </a>
                  ) : null}
                </div>
                {g.rows.map((r) => {
                  index += 1
                  const i = index
                  return (
                    <a
                      key={`${r.kind}-${r.id}`}
                      id={`vcs-sdlg-${i}`}
                      role="option"
                      aria-selected={i === active}
                      className={`vcs-sdlg__row${i === active ? ' is-active' : ''}`}
                      href={r.href}
                      onMouseEnter={() => setActive(i)}
                      onClick={(e) => {
                        e.preventDefault()
                        go(r.href)
                      }}
                    >
                      <Icon name={KIND_ICON[r.kind] ?? 'search'} size={18} />
                      <span className="vcs-sdlg__txt">
                        <span className="vcs-sdlg__title">{r.title}</span>
                        {r.subtitle ? <span className="vcs-sdlg__sub">{r.subtitle}</span> : null}
                      </span>
                    </a>
                  )
                })}
              </div>
            ))
          )}
        </div>
        <div className="vcs-sdlg__foot">
          <span>↑ ↓ to move · Enter to open · Esc to close</span>
          {term.length >= 2 ? (
            <a className="vcs-link" href={`/search?q=${encodeURIComponent(term)}`} onClick={(e) => (e.preventDefault(), go(`/search?q=${encodeURIComponent(term)}`))}>
              Open full results
            </a>
          ) : null}
        </div>
      </div>
    </div>
  )
}
