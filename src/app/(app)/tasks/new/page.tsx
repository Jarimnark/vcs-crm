// New task is a dialog over My Tasks (design 3.3); this address opens it.
import { redirect } from 'next/navigation'

export default function NewTaskPage() {
  redirect('/tasks?new=1')
}
