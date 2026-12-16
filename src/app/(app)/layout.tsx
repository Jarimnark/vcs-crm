// Authenticated shell. The redirect here is UX only — the security boundary
// is requireSession() inside every Server Action and Route Handler (G1).
import { isManager, requireSessionOrRedirect } from '@/lib/session'
import { countLateTasks } from '@/lib/data/tasks'
import { AppShell } from '@/components/vcs'
import { searchAction } from './search/actions'

// G5: authenticated routes render dynamically. Nothing user-scoped is cached.
export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSessionOrRedirect()
  const lateCount = await countLateTasks(session.userId)

  return (
    <AppShell user={{ name: session.name }} isManager={isManager(session)} lateCount={lateCount} search={searchAction}>
      {children}
    </AppShell>
  )
}
