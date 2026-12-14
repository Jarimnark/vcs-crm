// Meetings list (Flow G) — search, status filter, "Not updated" amber tag
// for planned meetings whose date has passed.

import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { listMeetings } from '@/lib/data/meetings'
import { listUserOptions } from '@/lib/data/options'
import { parseOwnerParam } from '@/lib/data/scope'
import { ownerFilter } from '@/lib/owner-filter'
import { bangkokToday } from '@/lib/data/tasks'
import { PAGE_SIZE, parsePage, parseSize } from '@/lib/list'
import { restoreListState } from '@/lib/list-state'
import { Button, ListFilters, Pagination, Tag, ListStateSaver, ShowMore } from '@/components/vcs'
import type { MeetingStatus } from '@/db/schema'
import { formatDate } from '@/lib/format/date'

export const dynamic = 'force-dynamic'

const STATUSES: MeetingStatus[] = ['planned', 'completed', 'cancelled', 'no_show']

const STATUS_LABEL: Record<MeetingStatus, string> = {
  planned: 'Planned',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
}

export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; size?: string; scope?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  await restoreListState(session.userId, 'meetings', sp, '/meetings')
  const q = sp.q?.trim() ?? ''
  const status = STATUSES.includes(sp.status as MeetingStatus) ? (sp.status as MeetingStatus) : undefined
  const page = parsePage(sp.page)
  const size = parseSize(sp.size)
  const scope = parseOwnerParam(sp.scope)
  const [result, users] = await Promise.all([
    listMeetings(session, { q: q || undefined, status, scope, page, size }),
    listUserOptions(),
  ])
  const today = bangkokToday()

  function params(): URLSearchParams {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (status) params.set('status', status)
    if (scope) params.set('scope', scope)
    return params
  }
  function hrefFor(p: number): string {
    const params_ = params()
    if (size !== PAGE_SIZE) params_.set('size', String(size))
    if (p > 1) params_.set('page', String(p))
    const qs = params_.toString()
    return qs ? `/meetings?${qs}` : '/meetings'
  }
  // Phone: "Show 25 more" grows the page instead of paging (2.5).
  const moreParams = params()
  moreParams.set('size', String(Math.min(size + PAGE_SIZE, 200)))
  const moreHref = `/meetings?${moreParams.toString()}`

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1200 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)', flex: '1 1 240px' }}>Meetings</h1>
        <Button icon="calendar" href="/meetings/new">
          Log meeting
        </Button>
      </header>

      <ListFilters
        placeholder="Search title or account…"
        filters={[
          ownerFilter(session, users, 'scope', 'Whose'),
          {
            key: 'status',
            label: 'Status',
            anyLabel: 'All statuses',
            options: STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
          },
        ]}
      />

      <div
        className="vcs-table__wrap"
        style={{
          background: 'var(--surface-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
        }}
      >
        <table className="vcs-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Title</th>
              <th>Account</th>
              <th>Visit type</th>
              <th>Hours</th>
              <th>Projects</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="vcs-table__empty">
                  No meetings found.
                </td>
              </tr>
            ) : (
              result.rows.map((m) => {
                const stale = m.status === 'planned' && m.meetingDate < today
                return (
                  <tr key={m.id} className="is-link">
                    <td className="vcs-num" style={{ whiteSpace: 'nowrap' }}>
                      {formatDate(m.meetingDate)}
                    </td>
                    <td className="vcs-table__strong">
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        <Link href={`/meetings/${m.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                          {m.title}
                        </Link>
                        {stale ? (
                          <Tag tone="warn">Not updated</Tag>
                        ) : m.status !== 'completed' ? (
                          <Tag tone="grey">{STATUS_LABEL[m.status]}</Tag>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      {m.accountId ? (
                        <Link href={`/accounts/${m.accountId}`} style={{ color: 'var(--brand-blue)', textDecoration: 'none' }}>
                          {m.accountName}
                        </Link>
                      ) : (
                        <span style={{ color: 'var(--ink-muted)' }}>—</span>
                      )}
                    </td>
                    <td>{m.visitType ?? '—'}</td>
                    <td className="vcs-num">{m.durationHours ?? '—'}</td>
                    <td>
                      {m.projects.length === 0 ? (
                        <span style={{ color: 'var(--ink-muted)' }}>—</span>
                      ) : (
                        m.projects.map((p, i) => (
                          <span key={p.id}>
                            {i > 0 && ', '}
                            <Link href={`/projects/${p.id}`} style={{ color: 'var(--brand-blue)', textDecoration: 'none' }}>
                              {p.name}
                            </Link>
                          </span>
                        ))
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        pageSize={size}
        desktopOnly
        total={result.total}
        hrefFor={hrefFor}
      />
      <ShowMore href={moreHref} shown={(result.page - 1) * size + result.rows.length} total={result.total} />
      <ListStateSaver list="meetings" />
    </div>
  )
}
