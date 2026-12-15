// New project is a dialog over Projects (design 3.3); this address opens it,
// keeping ?account= so the account page's "New project" comes pre-filled.
import { redirect } from 'next/navigation'

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const { account } = await searchParams
  const id = Number(account)
  redirect(Number.isInteger(id) && id > 0 ? `/projects?new=1&account=${id}` : '/projects?new=1')
}
