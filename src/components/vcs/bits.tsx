'use client'

// Small kit parts from design system 2.2–2.5, 3.1–3.3. Markup follows the
// design file so the generated vcs.css styles them.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Icon, type IconName } from './icon'
import { Banner } from './sheet'

const cx = (...p: Array<string | false | null | undefined>) => p.filter(Boolean).join(' ')

/* ---------- Check (2.2): 20 px box in a 44 px row ---------- */

export function Check({
  label,
  hint,
  checked,
  onChange,
  name,
  value,
  disabled,
}: {
  label: ReactNode
  hint?: ReactNode
  checked: boolean
  onChange?: (checked: boolean) => void
  name?: string
  value?: string
  disabled?: boolean
}) {
  return (
    <label className={cx('vcs-check', disabled && 'is-disabled')}>
      <input
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      <span>
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  )
}

/* ---------- Stats (2.4) ---------- */

/** `wideOnly`: shown from 600 px, never on a phone (Margin, principle 4). */
export type StatItem = { label: string; value: ReactNode; basis?: ReactNode; tone?: 'muted' | 'warn'; wideOnly?: boolean }

export function Stats({ items }: { items: StatItem[] }) {
  return (
    <div className="vcs-stats">
      {items.map((s) => (
        <div key={s.label} className={cx('vcs-stat', s.tone && `is-${s.tone}`, s.wideOnly && 'vcs-only-wide')}>
          <span className="vcs-stat__label">{s.label}</span>
          <span className="vcs-stat__v">{s.value}</span>
          {s.basis ? <span className="vcs-stat__basis">{s.basis}</span> : null}
        </div>
      ))}
    </div>
  )
}

/* ---------- Owner line (2.4, ADR-0053) ---------- */

export function OwnerLine({ name, canEdit, action }: { name: string; canEdit: boolean; action?: ReactNode }) {
  const initial = name.trim()[0]?.toUpperCase() ?? '?'
  return (
    <span className="vcs-owner">
      <span className="vcs-avatar vcs-avatar--sm" style={canEdit ? undefined : { background: 'var(--ink-muted)' }} aria-hidden="true">
        {initial}
      </span>
      Owner <b>{name}</b> ·{' '}
      {canEdit ? (
        'you can edit'
      ) : (
        <>
          <Icon name="lock" size={13} /> view only
        </>
      )}
      {action}
    </span>
  )
}

/** The read-only banner on records the reader does not own (2.3, ADR-0053). */
export function ReadOnlyBanner({ owner, what = 'record' }: { owner: string; what?: string }) {
  return (
    <Banner tone="info" icon="lock" title={`You can view this ${what}`}>
      Only {owner} or a manager can change it.
    </Banner>
  )
}

/* ---------- Empty state, skeleton (2.4) ---------- */

export function EmptyState({ icon = 'folder', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="vcs-empty">
      <span className="vcs-empty__ic">
        <Icon name={icon} size={22} />
      </span>
      <b>{title}</b>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  )
}

/** Grey rows shaped like the content while it loads. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--divider)' }}>
          <div style={{ flex: 1, display: 'grid', gap: 6 }}>
            <span className="vcs-skel" style={{ width: `${[70, 55, 80][i % 3]}%` }} />
            <span className="vcs-skel" style={{ width: `${[45, 60, 40][i % 3]}%`, height: 10 }} />
          </div>
          <span className="vcs-skel" style={{ width: 64 }} />
        </div>
      ))}
    </div>
  )
}

/* ---------- List toolbar (2.5, 3.1) ---------- */

/** Mine / Everyone switch: links, so the choice is in the address. */
export function ScopeSwitch({ value, mineHref, allHref, fill }: { value: 'mine' | 'all'; mineHref: string; allHref: string; fill?: boolean }) {
  return (
    <div className={cx('vcs-scope', fill && 'vcs-scope--fill')} role="group" aria-label="Whose">
      <Link className="vcs-scope__o" href={mineHref} aria-pressed={value === 'mine'}>
        Mine
      </Link>
      <Link className="vcs-scope__o" href={allHref} aria-pressed={value === 'all'}>
        Everyone
      </Link>
    </div>
  )
}

/** Toolbar: controls, then Clear (when filtered) and the count on the right. */
export function Toolbar({ children, count, clearHref }: { children: ReactNode; count?: ReactNode; clearHref?: string | null }) {
  return (
    <div className="vcs-toolbar">
      {children}
      {clearHref ? (
        <Link className="vcs-toolbar__clear" href={clearHref}>
          Clear
        </Link>
      ) : null}
      {count != null ? <span className="vcs-toolbar__count">{count}</span> : null}
    </div>
  )
}

export function Backlink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="vcs-backlink" href={href}>
      <Icon name="back" size={16} />
      {children}
    </Link>
  )
}

/** "For AD4950 trial · Thai Poly Chem  Change" at the top of a form (3.3). */
export function LinkedChip({ icon = 'folder', children, onChange }: { icon?: IconName; children: ReactNode; onChange?: () => void }) {
  return (
    <div className="vcs-linked">
      <Icon name={icon} size={16} />
      <span>{children}</span>
      {onChange ? (
        <button type="button" className="vcs-linked__chg" onClick={onChange}>
          Change
        </button>
      ) : null}
    </div>
  )
}

/** Optional fields, closed by default on create forms (3.3). */
export function MoreDetails({ summary, children, defaultOpen }: { summary?: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(defaultOpen))
  return (
    <div>
      <button type="button" className="vcs-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name={open ? 'down' : 'chevron'} size={16} />
        More details
        {summary && !open ? <span>{summary}</span> : null}
      </button>
      {open ? <div style={{ display: 'grid', gap: 'var(--space-4)' }}>{children}</div> : null}
    </div>
  )
}

/* ---------- Files (2.2, 3.4 upload) ---------- */

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function FileList({ files, onRemove }: { files: { name: string; size: number }[]; onRemove?: (index: number) => void }) {
  if (files.length === 0) return null
  return (
    <div className="vcs-filelist">
      {files.map((f, i) => (
        <span key={`${f.name}-${i}`}>
          <Icon name="doc" size={16} />
          {f.name} <small>{formatBytes(f.size)}</small>
          {onRemove ? (
            <button type="button" className="vcs-iconbtn" aria-label={`Remove ${f.name}`} onClick={() => onRemove(i)} style={{ marginLeft: 'auto', width: 32, height: 32 }}>
              <Icon name="x" size={14} />
            </button>
          ) : null}
        </span>
      ))}
    </div>
  )
}

/** Drop zone that is also a "choose files" button. */
export function DropZone({ accept, onFiles, hint }: { accept: string; onFiles: (files: File[]) => void; hint: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      className="vcs-drop"
      role="button"
      tabIndex={0}
      style={over ? { borderColor: 'var(--brand-blue)', background: 'var(--blue-tint)' } : undefined}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        onFiles(Array.from(e.dataTransfer.files))
      }}
    >
      <Icon name="doc" size={22} />
      <b>Drop files here or choose files</b>
      <span>{hint}</span>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        hidden
        aria-label="Files"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
    </div>
  )
}

/* ---------- Paging on phone (2.5) ---------- */

/** "Show 25 more" (phone only; the pager shows from 600 px). */
export function ShowMore({ href, shown, total, step = 25 }: { href: string; shown: number; total: number; step?: number }) {
  if (shown >= total) return null
  return (
    <div className="vcs-showmore">
      <Link className="vcs-btn vcs-btn--secondary" href={href} scroll={false}>
        Show {Math.min(step, total - shown)} more
      </Link>
    </div>
  )
}

/* ---------- ⋯ menu for rare and final actions (3.2) ---------- */

export type MenuAction = { label: string; icon?: IconName; onSelect: () => void; danger?: boolean; hint?: string }

export function ActionMenu({ actions, label = 'More actions' }: { actions: MenuAction[]; label?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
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
  if (actions.length === 0) return null
  return (
    <div className="vcs-anchor" ref={ref}>
      <button type="button" className="vcs-iconbtn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="dots" size={20} />
      </button>
      <div className={cx('vcs-menu', open && 'is-open')} role="menu" aria-label={label} style={{ left: 'auto', right: 0 }}>
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            role="menuitem"
            className="vcs-menu__item"
            style={a.danger ? { color: 'var(--signal-red)' } : undefined}
            onClick={() => {
              setOpen(false)
              a.onSelect()
            }}
          >
            {a.icon ? <Icon name={a.icon} size={20} /> : null}
            <span>
              {a.label}
              {a.hint ? <small>{a.hint}</small> : null}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
