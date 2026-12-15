// Log meeting is a dialog over Meetings (design 3.3); this address opens it.
import { redirect } from 'next/navigation'

export default function NewMeetingPage() {
  redirect('/meetings?new=1')
}
