import { redirect } from 'next/navigation'

// New account is a dialog on the Accounts page (design 3.3).
export default function NewAccountPage() {
  redirect('/accounts?new=1')
}
