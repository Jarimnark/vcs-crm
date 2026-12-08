import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { listProjects } from '@/lib/data/projects'
import { formatCurrency } from '@/lib/format/money'
import { listUserOptions } from '@/lib/data/options'
import { parseOwnerParam } from '@/lib/data/scope'
import { ownerFilter } from '@/lib/owner-filter'
import { parsePage, PAGE_SIZE } from '@/lib/list'
import { Button, ListFilters, Pagination, StatusBadge, Tag } from '@/components/vcs'
import type { ProjectStatus, ProjectType } from '@/db/schema'

export const dynamic = 'force-dynamic'

const STATUSES: ProjectStatus[] = ['open', 'won', 'lost']
const TYPES: ProjectType[] = ['consumable', 'equipment', 'part', 'service']

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; type?: string; page?: string; owner?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  const q = sp.q?.trim() ?? ''
  const status = STATUSES.includes(sp.status as ProjectStatus) ? (sp.status as ProjectStatus) : undefined
  const type = TYPES.includes(sp.type as ProjectType) ? (sp.type as ProjectType) : undefined
  const page = parsePage(sp.page)
  const owner = parseOwnerParam(sp.owner)
  const [result, users] = await Promise.all([
    listProjects(session, { q: q || undefined, status, type, owner, page }),
    listUserOptions(),
  ])

  function hrefFor(p: number): string {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (status) params.set('status', status)
    if (type) params.set('type', type)
    if (owner) params.set('owner', owner)
    if (p > 1) params.set('page', String(p))
    const qs = params.toString()
    return qs ? `/projects?${qs}` : '/projects'
  }

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1200 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)', flex: '1 1 240px' }}>Projects</h1>
        <Button icon="plus" href="/projects/new">
          New project
        </Button>
      </header>

      <ListFilters
        placeholder="Search project, PRJ or QUO number, or account…"
        filters={[
          ownerFilter(session, users),
          {
            key: 'status',
            label: 'Status',
            anyLabel: 'All statuses',
            options: STATUSES.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
          },
          {
            key: 'type',
            label: 'Type',
            anyLabel: 'All types',
            options: TYPES.map((t) => ({ value: t, label: t.charAt(0).toUpperCase() + t.slice(1) })),
          },
        ]}
      />

      <div className="vcs-table__wrap" style={{ background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
        <table className="vcs-table">
          <thead>
            <tr>
              <th>Project</th>
              <th>Account</th>
              <th>Type</th>
              <th>Progress</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Expected</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="vcs-table__empty">
                  No projects found.
                </td>
              </tr>
            ) : (
              result.rows.map((p) => (
                <tr key={p.id} className="is-link">
                  <td className="vcs-table__strong">
                    <Link href={`/projects/${p.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                      {p.name}
                    </Link>
                    <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>{p.projectNo}</div>
                  </td>
                  <td>
                    <Link href={`/accounts/${p.accountId}`} style={{ color: 'var(--brand-blue)', textDecoration: 'none' }}>
                      {p.accountName}
                    </Link>
                  </td>
                  <td>
                    <Tag tone="grey">{p.type}</Tag>
                  </td>
                  <td className="vcs-num">{p.progress}%</td>
                  <td>
                    <StatusBadge status={p.status.charAt(0).toUpperCase() + p.status.slice(1)} />
                  </td>
                  <td className="vcs-num" style={{ textAlign: 'right' }}>
                    {p.expectedAmount != null ? formatCurrency(p.expectedAmount, p.currency) : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        pageSize={PAGE_SIZE}
        total={result.total}
        hrefFor={hrefFor}
      />
    </div>
  )
}
