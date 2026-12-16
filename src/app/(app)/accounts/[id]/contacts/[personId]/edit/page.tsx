import { redirect } from 'next/navigation'

// Edit contact is a dialog on the account page (design 3.3).
export default async function EditContactPage({ params }: { params: Promise<{ id: string; personId: string }> }) {
  const { id, personId } = await params
  redirect(`/accounts/${encodeURIComponent(id)}?contact=${encodeURIComponent(personId)}`)
}
