'use client'

// Navigation (design system 2.5): full rail (desktop ≥ 1024), compact 64 px
// rail (tablet 600–1023), header + tab bar (phone < 600). The + New menu is a
// popover on the rails and a bottom sheet on phone; the fifth tab, More,
// opens a sheet with Reports, Admin and Sign out.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './icon'
import { CountBadge } from './primitives'

export type NavItem = {
  label: string
  href: string
  icon: IconName
  active?: boolean
  /** Red count (late tasks). Nothing else carries a count (2.5). */
  count?: number
}

export type CreateItem = { label: string; href: string; icon: IconName; hint?: string }

export type NavUser = { name: string; initials: string }

/* ---------- shared: close on Escape / outside click ---------- */

function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [open, close, ref])
}

function MenuItems({ items, onPick }: { items: CreateItem[]; onPick: () => void }) {
  return (
    <>
      {items.map((it) => (
        <Link key={it.href} className="vcs-menu__item" role="menuitem" href={it.href} onClick={onPick}>
          <Icon name={it.icon} size={20} />
          <span>
            {it.label}
            {it.hint ? <small>{it.hint}</small> : null}
          </span>
        </Link>
      ))}
    </>
  )
}

/** + New: popover menu anchored to its trigger (rails). */
function NewMenu({ items, compact }: { items: CreateItem[]; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, () => setOpen(false), ref)
  return (
    <div className="vcs-anchor" ref={ref} style={compact ? undefined : { width: '100%' }}>
      {compact ? (
        <button
          type="button"
          className="vcs-rail__item"
          aria-label="New"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          style={{ background: 'var(--brand-blue)', color: '#fff' }}
        >
          <Icon name="plus" size={22} />
          <span className="vcs-tip vcs-tip--right">New</span>
        </button>
      ) : (
        <button
          type="button"
          className="vcs-btn vcs-btn--primary vcs-rail__new"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="plus" size={16} />
          New
        </button>
      )}
      <div className={`vcs-menu${open ? ' is-open' : ''}`} role="menu" aria-label="Create new">
        <MenuItems items={items} onPick={() => setOpen(false)} />
      </div>
    </div>
  )
}

/** Bottom sheet menu (phone). */
function SheetMenu({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  // Portalled: inside the sticky phone header it shares the header's z-index
  // and the tab bar paints over its last item (BUG-1).
  return createPortal(
    <div className="vcs-msheet">
      <button type="button" className="vcs-msheet__scrim" aria-label="Close" onClick={onClose} />
      <div className="vcs-sheet" role="menu" aria-label={title}>
        <div className="vcs-sheet__grab" />
        <div className="vcs-sheet__title">{title}</div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Full rail (desktop) ---------- */

type RailProps = {
  items: NavItem[]
  admin?: NavItem | null
  create: CreateItem[]
  searchHref: string
  searchActive?: boolean
  /** Open the search dialog instead of going to the page (desktop, tablet). */
  onSearch?: () => void
  user: NavUser
  onSignOut: () => void
  brandName?: string
}

export function NavRail({ items, admin, create, searchHref, searchActive, onSearch, user, onSignOut, brandName = 'VCS' }: RailProps) {
  return (
    <nav className="vcs-rail" aria-label="Main">
      <Link className="vcs-brand" href="/" aria-label={`${brandName} CRM home`}>
        <span className="vcs-brand__logo">
          <span className="vcs-brand__ph">{brandName} logo</span>
        </span>
        <span aria-hidden="true">CRM</span>
      </Link>
      <NewMenu items={create} />
      <Link
        className="vcs-rail__item"
        href={searchHref}
        aria-current={searchActive ? 'page' : undefined}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={(e) => {
          if (!onSearch) return
          e.preventDefault()
          onSearch()
        }}
      >
        <Icon name="search" size={20} />
        Search
      </Link>
      <span style={{ height: 8 }} />
      {items.map((it) => (
        <Link
          key={it.href}
          className="vcs-rail__item"
          href={it.href}
          aria-current={it.active ? 'page' : undefined}
          aria-label={it.count ? `${it.label}, ${it.count} late` : undefined}
        >
          <Icon name={it.icon} size={20} />
          {it.label}
          {it.count ? <CountBadge tone="red">{it.count}</CountBadge> : null}
        </Link>
      ))}
      <span className="vcs-rail__spacer" />
      {admin ? (
        <Link className="vcs-rail__item" href={admin.href} aria-current={admin.active ? 'page' : undefined}>
          <Icon name={admin.icon} size={20} />
          {admin.label}
        </Link>
      ) : null}
      <div className="vcs-rail__user">
        <span className="vcs-avatar" aria-hidden="true">
          {user.initials}
        </span>
        <div>
          <b>{user.name}</b>
          <button type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </div>
    </nav>
  )
}

/* ---------- Compact rail (tablet) ---------- */

export function CompactRail({ items, admin, create, searchHref, searchActive, onSearch, onSignOut, brandName = 'VCS' }: RailProps) {
  const tipped = (it: NavItem, onClick?: () => void) => (
    <Link
      key={it.href}
      className="vcs-rail__item"
      href={it.href}
      onClick={
        onClick
          ? (e) => {
              e.preventDefault()
              onClick()
            }
          : undefined
      }
      aria-label={it.count ? `${it.label}, ${it.count} late` : it.label}
      aria-current={it.active ? 'page' : undefined}
    >
      <Icon name={it.icon} size={22} />
      {it.count ? (
        <span className="vcs-rail__dot" aria-hidden="true">
          {it.count > 99 ? '99+' : it.count}
        </span>
      ) : null}
      <span className="vcs-tip vcs-tip--right">{it.label}</span>
    </Link>
  )
  return (
    <nav className="vcs-rail vcs-rail--compact" aria-label="Main">
      <Link className="vcs-brand" href="/" aria-label={`${brandName} CRM home`}>
        <span className="vcs-brand__mark">{brandName}</span>
      </Link>
      <NewMenu items={create} compact />
      {tipped({ label: 'Search', href: searchHref, icon: 'search', active: searchActive }, onSearch)}
      <span style={{ height: 8 }} />
      {items.map((it) => tipped(it))}
      <span className="vcs-rail__spacer" />
      {admin ? tipped(admin) : null}
      <button type="button" className="vcs-rail__item" aria-label="Sign out" onClick={onSignOut}>
        <Icon name="logout" size={22} />
        <span className="vcs-tip vcs-tip--right">Sign out</span>
      </button>
    </nav>
  )
}

/* ---------- Phone header ---------- */

export function MobileHeader({ title, searchHref, create }: { title: string; searchHref: string; create: CreateItem[] }) {
  const [open, setOpen] = useState(false)
  return (
    <header className="vcs-mhead">
      <h1 className="vcs-mhead__title">{title}</h1>
      <Link className="vcs-iconbtn vcs-iconbtn--dark" href={searchHref} aria-label="Search">
        <Icon name="search" size={22} />
      </Link>
      <button
        type="button"
        className={`vcs-iconbtn vcs-iconbtn--dark${open ? ' is-active' : ''}`}
        aria-label="Create new"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" size={22} />
      </button>
      <SheetMenu open={open} onClose={() => setOpen(false)} title="Create new">
        <MenuItems items={create} onPick={() => setOpen(false)} />
      </SheetMenu>
    </header>
  )
}

/* ---------- Phone tab bar ---------- */

export function MobileTabBar({
  items,
  more,
  user,
  onSignOut,
}: {
  /** The first four sections; More is added here. */
  items: NavItem[]
  /** Behind More: Reports, Admin (managers). */
  more: NavItem[]
  user: NavUser
  onSignOut: () => void
}) {
  const [open, setOpen] = useState(false)
  const moreActive = more.some((m) => m.active)
  return (
    <>
      <nav className="vcs-tabbar" aria-label="Main">
        {items.map((it) => (
          <Link
            key={it.href}
            className="vcs-tab"
            href={it.href}
            aria-current={it.active ? 'page' : undefined}
            aria-label={it.count ? `${it.label}, ${it.count} late` : undefined}
          >
            <Icon name={it.icon} size={22} />
            {it.label}
            {it.count ? (
              <span className="vcs-tab__badge">
                <CountBadge tone="red">{it.count}</CountBadge>
              </span>
            ) : null}
          </Link>
        ))}
        <button
          type="button"
          className="vcs-tab"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-current={moreActive ? 'page' : undefined}
          onClick={() => setOpen(true)}
        >
          <Icon name="menu" size={22} />
          More
        </button>
      </nav>
      <SheetMenu open={open} onClose={() => setOpen(false)} title="More">
        {more.map((m) => (
          <Link key={m.href} className="vcs-menu__item" role="menuitem" href={m.href} onClick={() => setOpen(false)}>
            <Icon name={m.icon} size={20} />
            <span>
              {m.label}
              {m.icon === 'sliders' ? <small>Managers only</small> : null}
            </span>
          </Link>
        ))}
        <div className="vcs-menu__sep" />
        <button type="button" className="vcs-menu__item" role="menuitem" onClick={onSignOut}>
          <Icon name="logout" size={20} />
          <span>
            Sign out
            <small>Signed in as {user.name}</small>
          </span>
        </button>
      </SheetMenu>
    </>
  )
}
