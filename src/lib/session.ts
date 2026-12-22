// G1: every Server Action and Route Handler authenticates first —
// authenticate → authorize → validate, in that order. Render-time gating
// (only rendering a form on an authenticated page) is not a security boundary.
import 'server-only'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { isManagerRole, type Actor } from '@/lib/permissions'

export interface AppSession {
  userId: string
  name: string
  email: string
  role: string
  phoneMobile: string | null
  /** A temporary password is in use: pages send the user to /change-password. */
  mustChangePassword: boolean
}

function toAppSession(s: NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>): AppSession {
  const u = s.user as typeof s.user & { role?: string; phoneMobile?: string | null; active?: boolean; mustChangePassword?: boolean }
  return {
    userId: u.id,
    name: u.name,
    email: u.email,
    role: u.role ?? 'sales_engineer',
    phoneMobile: u.phoneMobile ?? null,
    mustChangePassword: u.mustChangePassword === true,
  }
}

/**
 * For Server Actions and Route Handlers: throw if unauthenticated. A user
 * still on a temporary password can only change it; pages redirect them,
 * and this stops a direct call to any other action or route (CRM-013).
 */
export async function requireSession(opts: { allowPasswordChange?: boolean } = {}): Promise<AppSession> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session || (session.user as { active?: boolean }).active === false) {
    throw new Error('Unauthenticated')
  }
  const s = toAppSession(session)
  if (s.mustChangePassword && !opts.allowPasswordChange) throw new Error('Unauthenticated: change the temporary password first')
  return s
}

/**
 * For pages/layouts: redirect to sign-in instead of throwing. Someone still
 * on a temporary password goes to /change-password first (07-api §4.8).
 */
export async function requireSessionOrRedirect(opts: { allowPasswordChange?: boolean } = {}): Promise<AppSession> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session || (session.user as { active?: boolean }).active === false) {
    redirect('/sign-in')
  }
  const s = toAppSession(session)
  if (s.mustChangePassword && !opts.allowPasswordChange) redirect('/change-password')
  return s
}

/** The current session's token, so a password change keeps this sign-in. */
export async function currentSessionToken(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() })
  return session?.session.token ?? null
}

/** User administration is manager work (docs/01 §2). */
export function isManager(session: AppSession): boolean {
  return isManagerRole(session.role)
}

/** The session as an `Actor` for the edit-rights rules in `lib/permissions`. */
export function actorOf(session: AppSession): Actor {
  return { userId: session.userId, role: session.role }
}

/**
 * Admin pages (07-api §2: managers only). Per page, not in a layout — a
 * layout does not re-render on navigation. The data layer refuses anyway;
 * this only spares a non-manager a form that cannot save.
 */
export async function requireManagerOrRedirect(): Promise<AppSession> {
  const session = await requireSessionOrRedirect()
  if (!isManager(session)) redirect('/admin')
  return session
}
