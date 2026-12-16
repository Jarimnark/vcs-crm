import { redirect } from 'next/navigation'

// Edit account is a dialog on the account page (design 3.3).
export default async function EditAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/accounts/${encodeURIComponent(id)}?edit=1`)
}
