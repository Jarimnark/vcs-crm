// Meetings (design 2.5 / 3.1, 07-api §3.6). Mine / Everyone, then
// Upcoming · Past · All with counts, search and status. A table from 600 px;
// rows on a phone. "Not updated" = planned and the date has passed.
import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { listMeetings, type MeetingWhen } from '@/lib/data/meetings'
import { loadMeetingFormOptions } from '@/lib/data/options'
import { parseOwnerParam, resolveOwner } from '@/lib/data/scope'
import { bangkokToday } from '@/lib/data/tasks'
import { PAGE_SIZE, parsePage, parseSize } from '@/lib/list'
import { restoreListState } from '@/lib/list-state'
import { EmptyState, ListFilters, ListRow, ListStateSaver, Pagination, ScopeSwitch, ShowMore, Tag } from '@/components/vcs'
import type { MeetingStatus } from '@/db/schema'
import { formatDate } from '@/lib/format/date'
import { LogMeetingLauncher } from './log-meeting-launcher'

export const dynamic = 'force-dynamic'

const STATUSES: (MeetingStatus | 'stale')[] = ['stale', 'planned', 'completed', 'cancelled', 'no_show']
const STATUS_LABEL: Record<MeetingStatus | 'stale', string> = {
  stale: 'Not updated',
  planned: 'Planned',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
}
const WHENS: { value: MeetingWhen; label: string }[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'all', label: 'All' },
]

type SP = { q?: string; status?: string; when?: string; page?: string; size?: string; scope?: string; clear?: string; new?: string }

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  await restoreListState(session.userId, 'meetings', sp, '/meetings')
  const q = sp.q?.trim() ?? ''
  const status = STATUSES.includes(sp.status as MeetingStatus) ? (sp.status as MeetingStatus | 'stale') : undefined
  const when: MeetingWhen = WHENS.some((w) => w.value === sp.when) ? (sp.when as MeetingWhen) : 'upcoming'
  const scope = parseOwnerParam(sp.scope)
  const everyone = resolveOwner(session, scope) === null
  const page = parsePage(sp.page)
  const size = parseSize(sp.size)
  const [result, options] = await Promise.all([
    listMeetings(session, { q: q || undefined, status, when, scope, page, size }),
    loadMeetingFormOptions(session.userId),
  ])
  const today = bangkokToday()

  const href = (over: Partial<Record<keyof SP, string | undefined>>) => {
    const v: Partial<Record<keyof SP, string | undefined>> = {
      q: q || undefined,
      status,
      when: when === 'upcoming' ? undefined : when,
      scope,
      size: size !== PAGE_SIZE ? String(size) : undefined,
      ...over,
    }
    const p = new URLSearchParams()
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x)
    const qs = p.toString()
    return qs ? `/meetings?${qs}` : '/meetings'
  }
  const filtered = Boolean(q || status || when !== 'upcoming')

  return (
    <div className="vcs-page">
      <ListStateSaver list="meetings" />
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Meetings</h1>
        <LogMeetingLauncher options={options} openOnLoad={sp.new === '1'} />
      </header>

      <div className="vcs-toolbar">
        <ScopeSwitch
          value={everyone ? 'all' : 'mine'}
          mineHref={href({ scope: 'me', page: undefined })}
          allHref={href({ scope: 'all', page: undefined })}
        />
        <div className="vcs-chips" role="group" aria-label="When">
          {WHENS.map((w) => (
            <Link
              key={w.value}
              className={`vcs-chip${w.value === when ? ' is-active' : ''}`}
              aria-current={w.value === when ? 'page' : undefined}
              href={href({ when: w.value === 'upcoming' ? undefined : w.value, page: undefined })}
            >
              {w.label} <span className="vcs-count vcs-count--blue">{result.counts[w.value]}</span>
            </Link>
          ))}
        </div>
        {filtered ? (
          <Link className="vcs-toolbar__clear" href="/meetings?clear=1">
            Clear
          </Link>
        ) : null}
        <span className="vcs-toolbar__count">
          {result.total} meeting{result.total === 1 ? '' : 's'}
        </span>
      </div>
      <ListFilters
        placeholder="Search title, account or attendee…"
        filters={[
          {
            key: 'status',
            label: 'Status',
            anyLabel: 'Any status',
            options: STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
          },
        ]}
      />

      {result.rows.length === 0 ? (
        <section className="vcs-panel">
          <EmptyState icon="calendar" title={filtered ? 'No meetings match' : when === 'upcoming' ? 'Nothing planned' : 'No meetings yet'}>
            {filtered ? 'Try fewer filters, or Past and All.' : 'Log a visit or a call when it happens, or plan the next one.'}
          </EmptyState>
        </section>
      ) : (
        <>
          <div className="vcs-table__wrap vcs-only-wide" style={{ background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
            <table className="vcs-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Title</th>
                  <th>Account</th>
                  <th>Visit type</th>
                  <th className="num">Hours</th>
                  {everyone ? <th>Owner</th> : null}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((m) => {
                  const stale = m.status === 'planned' && m.meetingDate < today
                  return (
                    <tr key={m.id} className="is-link">
                      <td className="vcs-num" style={{ whiteSpace: 'nowrap' }}>
                        {formatDate(m.meetingDate)}
                        {m.startTime ? <span className="vcs-table__sub">{m.startTime.slice(0, 5)}</span> : null}
                      </td>
                      <td>
                        <Link className="vcs-table__strong" href={`/meetings/${m.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                          {m.title}
                        </Link>{' '}
                        {stale ? <Tag tone="warn">Not updated</Tag> : m.status !== 'completed' ? <Tag tone="grey">{STATUS_LABEL[m.status]}</Tag> : null}
                        {m.projects.length ? <span className="vcs-table__sub">{m.projects.map((p) => p.name).join(', ')}</span> : null}
                      </td>
                      <td>
                        {m.accountId ? (
                          <Link className="vcs-link" href={`/accounts/${m.accountId}`}>
                            {m.accountName}
                          </Link>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>No account</span>
                        )}
                      </td>
                      <td>{m.visitType ?? '—'}</td>
                      <td className="vcs-num" style={{ textAlign: 'right' }}>
                        {m.durationHours ?? '—'}
                      </td>
                      {everyone ? <td>{m.createdByName}</td> : null}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <section className="vcs-panel vcs-only-phone">
            {result.rows.map((m) => {
              const stale = m.status === 'planned' && m.meetingDate < today
              const meta = [
                formatDate(m.meetingDate, 'weekday'),
                m.startTime?.slice(0, 5),
                m.accountName ?? 'No account',
                m.visitType,
                everyone ? m.createdByName : null,
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <ListRow key={m.id} title={m.title} context={meta} href={`/meetings/${m.id}`}>
                  {stale ? <Tag tone="warn">Not updated</Tag> : m.status !== 'completed' ? <Tag tone="grey">{STATUS_LABEL[m.status]}</Tag> : null}
                </ListRow>
              )
            })}
          </section>
        </>
      )}

      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        pageSize={size}
        desktopOnly
        total={result.total}
        hrefFor={(p) => href({ page: p > 1 ? String(p) : undefined })}
      />
      <ShowMore
        href={href({ size: String(Math.min(size + PAGE_SIZE, 200)), page: undefined })}
        shown={(result.page - 1) * size + result.rows.length}
        total={result.total}
      />
    </div>
  )
}
