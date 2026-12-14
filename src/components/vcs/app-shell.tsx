"use client";

// AppShell (design system 2.5, 3.1). Both rails, the phone header and the tab
// bar are rendered; CSS in globals.css shows the one the width needs:
// phone < 600 · tablet 600–1023 (compact rail) · desktop ≥ 1024 (full rail).
// Menu: My Tasks · Projects · Meetings · Accounts · Reports, Admin at the
// bottom for managers. Search sits under + New. Late tasks: red count on My
// Tasks only.
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut as authSignOut } from "@/lib/auth-client";
import {
  CompactRail,
  MobileHeader,
  MobileTabBar,
  NavRail,
  type CreateItem,
  type NavItem,
} from "./nav";
import { ToastProvider } from "./toast";

const SECTIONS: Omit<NavItem, "active" | "count">[] = [
  { label: "My Tasks", href: "/tasks", icon: "tasks" },
  { label: "Projects", href: "/projects", icon: "folder" },
  { label: "Meetings", href: "/meetings", icon: "calendar" },
  { label: "Accounts", href: "/accounts", icon: "building" },
  { label: "Reports", href: "/reports", icon: "chart" },
];
const ADMIN = { label: "Admin", href: "/admin", icon: "sliders" as const };
const SEARCH = "/search";

// Quotation is left out: the builder is desktop-only (flows doc §C). Order and
// Document are filed from their project or account until their dialogs land.
const CREATE: CreateItem[] = [
  { label: "Project", href: "/projects/new", icon: "folder" },
  { label: "Task", href: "/tasks/new", icon: "tasks" },
  { label: "Meeting", href: "/meetings/new", icon: "calendar" },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "?";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

type AppShellProps = {
  user: { name: string };
  isManager: boolean;
  /** Open tasks assigned to me that are past due. */
  lateCount: number;
  children: ReactNode;
};

export function AppShell({
  user,
  isManager,
  lateCount,
  children,
}: AppShellProps) {
  const pathname = usePathname() ?? "";
  const router = useRouter();

  const items: NavItem[] = SECTIONS.map((s) => ({
    ...s,
    active: isActive(pathname, s.href),
    count: s.href === "/tasks" && lateCount > 0 ? lateCount : undefined,
  }));
  const admin: NavItem | null = isManager
    ? { ...ADMIN, active: isActive(pathname, ADMIN.href) }
    : null;
  const navUser = { name: user.name, initials: initialsOf(user.name) };
  const signOut = async () => {
    await authSignOut();
    router.push("/sign-in");
    router.refresh();
  };
  const rail = {
    items,
    admin,
    create: CREATE,
    searchHref: SEARCH,
    searchActive: isActive(pathname, SEARCH),
    user: navUser,
    onSignOut: signOut,
  };
  const title =
    [...items, ...(admin ? [admin] : [])].find((i) => i.active)?.label ??
    (isActive(pathname, SEARCH) ? "Search" : "VCS CRM");

  return (
    <ToastProvider>
      <div className="vcs-root vcs-shell">
        <aside className="vcs-shell__rail">
          <NavRail {...rail} />
        </aside>
        <aside className="vcs-shell__crail">
          <CompactRail {...rail} />
        </aside>
        <div className="vcs-shell__mhead">
          <MobileHeader title={title} searchHref={SEARCH} create={CREATE} />
        </div>
        <main className="vcs-shell__main">{children}</main>
        <div className="vcs-shell__tabbar">
          <MobileTabBar
            items={items.slice(0, 4)}
            more={[items[4], ...(admin ? [admin] : [])]}
            user={navUser}
            onSignOut={signOut}
          />
        </div>
      </div>
    </ToastProvider>
  );
}
