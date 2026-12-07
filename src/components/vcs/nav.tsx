'use client'

// Navigation shells — NavRail (desktop), MobileHeader + MobileTabBar (phone).
import type { ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Icon, type IconName } from './icon'
import { CountBadge } from './primitives'

/* ---------- NavRail (desktop) ---------- */

export type NavItem = {
  label: string
  href: string
  icon?: IconName
  active?: boolean
  count?: number
  bottom?: boolean
}

type NavRailProps = {
  items: NavItem[]
  brandName?: string
  logo?: string
  user?: { name: string; initials: string }
}

function RailItem(it: NavItem) {
  return (
    <Link key={it.href} className="vcs-rail__item" href={it.href} aria-current={it.active ? 'page' : undefined}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <Icon name={it.icon ?? 'tasks'} size={18} />
        {it.label}
      </span>
      {it.count ? <CountBadge tone="onDark">{it.count}</CountBadge> : null}
    </Link>
  )
}

export function NavRail({ items, brandName = 'Customer', logo, user }: NavRailProps) {
  const top = items.filter((i) => !i.bottom)
  const bottom = items.filter((i) => i.bottom)
  return (
    <nav className="vcs-rail" aria-label="Main">
      <Link className="vcs-brand" href="/" aria-label={`${brandName} CRM home`}>
        <span className="vcs-brand__logo">
          {logo ? (
            <Image src={logo} alt="" width={120} height={32} />
          ) : (
            <span className="vcs-brand__ph">{brandName} logo</span>
          )}
        </span>
        <span aria-hidden="true">CRM</span>
      </Link>
      {top.map((it) => (
        <RailItem key={it.href} {...it} />
      ))}
      <span className="vcs-rail__spacer" />
      {bottom.map((it) => (
        <RailItem key={it.href} {...it} />
      ))}
      {user ? (
        <div className="vcs-rail__user">
          <span className="vcs-avatar" aria-hidden="true">
            {user.initials}
          </span>
          {user.name}
        </div>
      ) : null}
    </nav>
  )
}

/* ---------- MobileHeader ---------- */

type MobileHeaderProps = {
  title: string
  backHref?: string
  onBack?: () => void
  onMenu?: () => void
  /** Pass a handler to wire the "+" button, or `false` to hide it entirely. */
  onNew?: (() => void) | false
  action?: ReactNode
}

export function MobileHeader(p: MobileHeaderProps) {
  const leftButton = p.backHref ? (
    <a className="vcs-iconbtn" href={p.backHref} aria-label="Back">
      <Icon name="back" size={22} />
    </a>
  ) : p.onBack ? (
    <button type="button" className="vcs-iconbtn" onClick={p.onBack} aria-label="Back">
      <Icon name="back" size={22} />
    </button>
  ) : (
    <button type="button" className="vcs-iconbtn" onClick={p.onMenu} aria-label="Menu">
      <Icon name="menu" size={22} />
    </button>
  )
  const rightButton = p.action
    ? p.action
    : p.onNew !== false
      ? (
          <button type="button" className="vcs-iconbtn" onClick={p.onNew} aria-label="Create new">
            <Icon name="plus" size={22} />
          </button>
        )
      : null
  return (
    <header className="vcs-mhead">
      {leftButton}
      <h1 className="vcs-mhead__title" style={{ margin: 0 }}>
        {p.title}
      </h1>
      {rightButton}
    </header>
  )
}

/* ---------- MobileTabBar ---------- */

export type TabBarItem = { label: string; href?: string; icon?: IconName; active?: boolean; count?: number; onClick?: () => void }

export function MobileTabBar({ items }: { items: TabBarItem[] }) {
  return (
    <nav className="vcs-tabbar" aria-label="Main">
      {items.map((it, i) =>
        it.href ? (
          <Link
            key={i}
            className="vcs-tab"
            href={it.href}
            onClick={it.onClick}
            aria-current={it.active ? 'page' : undefined}
          >
            <Icon name={it.icon ?? 'tasks'} size={22} />
            {it.label}
            {it.count ? (
              <span className="vcs-tab__badge">
                <CountBadge tone="red">{it.count}</CountBadge>
              </span>
            ) : null}
          </Link>
        ) : (
          <button
            key={i}
            type="button"
            className="vcs-tab"
            onClick={it.onClick}
            aria-current={it.active ? 'page' : undefined}
          >
            <Icon name={it.icon ?? 'tasks'} size={22} />
            {it.label}
            {it.count ? (
              <span className="vcs-tab__badge">
                <CountBadge tone="red">{it.count}</CountBadge>
              </span>
            ) : null}
          </button>
        ),
      )}
    </nav>
  )
}
