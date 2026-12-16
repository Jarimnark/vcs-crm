// Users (07-api §4.8, design 3.3): add and edit in a dialog (not on phone),
// reset a password (confirm, then the new one shown once), deactivate.
// Mobile prints as the quotation salesperson. Managers only.
import { requireManagerOrRedirect } from '@/lib/session'
import { listUsers } from '@/lib/data/admin'
import { Backlink } from '@/components/vcs'
import { UsersTable } from './users-table'

export const dynamic = 'force-dynamic'

export default async function UsersPage() {
  const session = await requireManagerOrRedirect()
  const users = await listUsers()
  return (
    <div className="vcs-page">
      <Backlink href="/admin">Admin</Backlink>
      <UsersTable users={users} me={session.userId} />
    </div>
  )
}
