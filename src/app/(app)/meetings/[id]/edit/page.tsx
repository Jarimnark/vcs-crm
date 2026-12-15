// Editing is a dialog on the meeting (design 3.3); old links land there.
import { redirect } from 'next/navigation'

export default async function EditMeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/meetings/${encodeURIComponent(id)}?edit=1`)
}
