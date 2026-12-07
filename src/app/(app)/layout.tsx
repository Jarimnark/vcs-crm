// Authenticated shell. The redirect here is UX only — the security boundary
// is requireSession() inside every Server Action and Route Handler (G1).
import { requireSessionOrRedirect } from '@/lib/session'
import { AppShell } from '@/components/vcs'
import { SignOutButton } from './sign-out-button'

// G5: authenticated routes render dynamically. Nothing user-scoped is cached.
export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSessionOrRedirect()

  return (
    <AppShell user={{ name: session.name }} signOut={<SignOutButton />}>
      {children}
    </AppShell>
  )
}
