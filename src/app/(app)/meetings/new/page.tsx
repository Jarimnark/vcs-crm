import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { listAccountOptions, listPersonOptions, listPicklistOptions, listProjectOptions } from '@/lib/data/options'
import { NewMeetingForm } from '../new-meeting-form'

export const dynamic = 'force-dynamic'

export default async function NewMeetingPage() {
  await requireSessionOrRedirect()
  const [accounts, projects, people, visitTypes] = await Promise.all([
    listAccountOptions(),
    listProjectOptions(),
    listPersonOptions(),
    listPicklistOptions('visit_type'),
  ])

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 13 }}>
          <Link href="/meetings" style={{ fontWeight: 500, textDecoration: 'none' }}>
            Meetings
          </Link>
        </div>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)' }}>Log meeting</h1>
      </header>
      <NewMeetingForm accounts={accounts} projects={projects} people={people} visitTypes={visitTypes} />
    </div>
  )
}
