// Change password (design 3.3): a full-page card. Forced after a manager's
// reset or for a new user (the session flag sends every page here first).
import { requireSessionOrRedirect } from '@/lib/session'
import { ChangePasswordForm } from './change-password-form'

export const dynamic = 'force-dynamic'

export default async function ChangePasswordPage() {
  const session = await requireSessionOrRedirect({ allowPasswordChange: true })
  return <ChangePasswordForm name={session.name} forced={session.mustChangePassword} />
}
