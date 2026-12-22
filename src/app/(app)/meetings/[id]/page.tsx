// A meeting (design 2.4 record parts). Everyone reads; the person who logged
// it or a manager edits and marks it completed (ADR-0053).
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireSessionOrRedirect } from '@/lib/session'
import { getMeeting } from '@/lib/data/meetings'
import { loadMeetingFormOptions } from '@/lib/data/options'
import { bangkokToday } from '@/lib/data/tasks'
import { formatDate } from '@/lib/format/date'
import { Backlink, FieldList, OwnerLine, ReadOnlyBanner, Tag } from '@/components/vcs'
import { MeetingActions } from './meeting-actions'

export const dynamic = 'force-dynamic'

const STATUS_LABEL = { planned: 'Planned', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show' } as const

export default async function MeetingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ edit?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const { id } = await params
  const { edit } = await searchParams
  const meetingId = Number(id)
  if (!Number.isInteger(meetingId)) notFound()
  const m = await getMeeting(meetingId, session)
  if (!m) notFound()
  const options = m.canEdit ? await loadMeetingFormOptions(session.userId) : null
  const stale = m.status === 'planned' && m.meetingDate < bangkokToday()
  const time = m.startTime ? ` · ${m.startTime.slice(0, 5)}` : ''
  const customers = m.attendees.filter((a) => a.kind === 'person').map((a) => a.name)
  const team = m.attendees.filter((a) => a.kind === 'user').map((a) => a.name)

  return (
    <div className="vcs-page" style={{ maxWidth: 820 }}>
      <Backlink href="/meetings">Meetings</Backlink>
      <header className="vcs-page__head">
        <div style={{ flex: '1 1 320px', minWidth: 0, display: 'grid', gap: 6 }}>
          <h1 className="vcs-page__title">{m.title}</h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {stale ? <Tag tone="warn">Not updated</Tag> : <Tag tone={m.status === 'completed' ? 'success' : 'grey'}>{STATUS_LABEL[m.status]}</Tag>}
            {m.visitType ? <Tag tone="grey">{m.visitType}</Tag> : null}
            <span style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
              {formatDate(m.meetingDate, 'weekday')} {formatDate(m.meetingDate).split(' ').slice(-1)[0]}
              {time}
              {m.durationHours ? ` · ${m.durationHours} h` : ''}
            </span>
          </div>
          <OwnerLine name={m.createdByName ?? 'Unknown'} canEdit={m.canEdit} />
        </div>
        {m.canEdit && options ? (
          <MeetingActions
            options={options}
            openEdit={edit === '1'}
            canComplete={m.status === 'planned'}
            meeting={{
              id: m.id,
              expectedUpdatedAt: m.updatedAt,
              title: m.title,
              meetingDate: m.meetingDate,
              startTime: m.startTime ? m.startTime.slice(0, 5) : '',
              durationHours: m.durationHours ?? '',
              visitTypeId: m.visitTypeId,
              status: m.status,
              accountId: m.accountId,
              projectIds: m.projectIds,
              attendeePersonIds: m.attendeePersonIds,
              attendeeUserIds: m.attendeeUserIds,
              ownerUserId: m.ownerUserId,
              location: m.location ?? '',
              agenda: m.agenda ?? '',
              outcomeNotes: m.outcomeNotes ?? '',
            }}
          />
        ) : null}
      </header>

      {stale && m.canEdit ? (
        <div className="vcs-banner vcs-banner--warn" role="status">
          <div className="vcs-banner__text">
            <b>Did it happen?</b>
            <span>The date has passed and the meeting is still planned. Use Update to say whether it happened and what came of it.</span>
          </div>
        </div>
      ) : null}
      {!m.canEdit ? <ReadOnlyBanner owner={m.createdByName ?? 'the person who logged it'} what="meeting" /> : null}

      <section style={{ background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 16 }}>
        <FieldList
          items={[
            { label: 'Date', value: `${formatDate(m.meetingDate, 'long')}${time}` },
            { label: 'Hours', value: m.durationHours ? `${m.durationHours} h` : 'Not set' },
            { label: 'Account', value: m.accountName ?? 'No account', href: m.accountId ? `/accounts/${m.accountId}` : undefined },
            {
              label: 'Projects',
              value: m.projects.length ? (
                <span>
                  {m.projects.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 ? ', ' : ''}
                      <Link className="vcs-link" href={`/projects/${p.id}`}>
                        {p.name}
                      </Link>
                    </span>
                  ))}
                </span>
              ) : (
                'None'
              ),
            },
            { label: 'Customer', value: customers.length ? customers.join(', ') : 'Not set' },
            { label: 'Our team', value: team.length ? team.join(', ') : 'Not set' },
            { label: 'Location', value: m.location ?? 'Not set' },
            { label: 'Agenda', value: m.agenda ? <span style={{ whiteSpace: 'pre-wrap' }}>{m.agenda}</span> : 'Not set' },
            { label: 'Outcome', value: m.outcomeNotes ? <span style={{ whiteSpace: 'pre-wrap' }}>{m.outcomeNotes}</span> : 'Not set' },
          ]}
        />
      </section>
    </div>
  )
}
