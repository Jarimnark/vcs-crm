'use client'

// AppShell — responsive wrapper used by the authenticated layout.
// Desktop: NavRail on the left + main content on the right.
// Phone (< 768px): MobileHeader on top + main content + MobileTabBar on the bottom.
// Visibility is driven by CSS media queries in globals.css, so the server
// renders both and the client only pays for the one the viewport shows.

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { MobileHeader, MobileTabBar, NavRail, type NavItem, type TabBarItem } from './nav'

type Entry = {
  label: string
  href: string
  icon: NavItem['icon']
  // Nav items that appear in both the desktop rail and the mobile tab bar.
  // Items without `onTabBar: true` live only in the desktop rail (e.g. Admin).
  onTabBar?: boolean
  // Bottom section of the desktop rail (e.g. Admin, Sign out).
  bottom?: boolean
}

const NAV: Entry[] = [
  { label: 'My Tasks', href: '/tasks', icon: 'tasks', onTabBar: true },
  { label: 'Projects', href: '/projects', icon: 'folder', onTabBar: true },
  { label: 'Accounts', href: '/accounts', icon: 'phone', onTabBar: true },
  { label: 'Meetings', href: '/meetings', icon: 'calendar', onTabBar: true },
  { label: 'Expenses', href: '/expenses', icon: 'doc' },
  { label: 'Reports', href: '/reports', icon: 'flag' },
  { label: 'Search', href: '/search', icon: 'search' },
  { label: 'Admin', href: '/admin', icon: 'edit', bottom: true },
]

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/'
  return pathname === href || pathname.startsWith(href + '/')
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.[0] ?? '?'
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return (first + last).toUpperCase()
}

type AppShellProps = {
  user: { name: string }
  signOut: ReactNode
  children: ReactNode
}

export function AppShell({ user, signOut, children }: AppShellProps) {
  const pathname = usePathname() ?? ''

  const railItems: NavItem[] = NAV.map((e) => ({
    label: e.label,
    href: e.href,
    icon: e.icon,
    active: isActive(pathname, e.href),
    bottom: e.bottom,
  }))

  const tabBarItems: TabBarItem[] = NAV.filter((e) => e.onTabBar).map((e) => ({
    label: e.label,
    href: e.href,
    icon: e.icon,
    active: isActive(pathname, e.href),
  }))

  const current = NAV.find((e) => isActive(pathname, e.href))
  const mobileTitle = current?.label ?? 'VCS CRM'

  return (
    <div className="vcs-root vcs-shell">
      <aside className="vcs-shell__rail">
        <NavRail
          items={railItems}
          brandName="VCS"
          user={{ name: user.name, initials: initialsOf(user.name) }}
        />
        <div className="vcs-shell__rail-foot">{signOut}</div>
      </aside>

      <header className="vcs-shell__mhead">
        <MobileHeader title={mobileTitle} onNew={false} />
      </header>

      <main className="vcs-shell__main">{children}</main>

      <nav className="vcs-shell__tabbar">
        <MobileTabBar items={tabBarItems} />
      </nav>
    </div>
  )
}
