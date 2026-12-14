import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { listAccounts } from '@/lib/data/accounts'
import { PAGE_SIZE, parsePage, parseSize } from '@/lib/list'
import { restoreListState } from '@/lib/list-state'
import { Button, ListFilters, Pagination, Tag, ListStateSaver, ShowMore } from '@/components/vcs'
import type { AccountStatus, AccountType } from '@/db/schema'

export const dynamic = 'force-dynamic'

const TYPE_LABELS: Record<string, string> = {
  client: 'Client',
  supplier: 'Supplier',
  manufacturer: 'Manufacturer',
  service_provider: 'Service provider',
  logistics: 'Logistics',
}
const STATUSES: AccountStatus[] = ['active', 'prospect', 'inactive']

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; status?: string; page?: string; size?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  await restoreListState(session.userId, 'accounts', sp, '/accounts')
  const q = sp.q?.trim() ?? ''
  const type = Object.keys(TYPE_LABELS).includes(sp.type ?? '') ? (sp.type as AccountType) : undefined
  const status = STATUSES.includes(sp.status as AccountStatus) ? (sp.status as AccountStatus) : undefined
  const page = parsePage(sp.page)
  const size = parseSize(sp.size)
  const result = await listAccounts({ q: q || undefined, type, status, page, size })

  function params(): URLSearchParams {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (type) params.set('type', type)
    if (status) params.set('status', status)
    return params
  }
  function hrefFor(p: number): string {
    const params_ = params()
    if (size !== PAGE_SIZE) params_.set('size', String(size))
    if (p > 1) params_.set('page', String(p))
    const qs = params_.toString()
    return qs ? `/accounts?${qs}` : '/accounts'
  }
  // Phone: "Show 25 more" grows the page instead of paging (2.5).
  const moreParams = params()
  moreParams.set('size', String(Math.min(size + PAGE_SIZE, 200)))
  const moreHref = `/accounts?${moreParams.toString()}`

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1200 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)', flex: '1 1 240px' }}>Accounts</h1>
        <Button icon="plus" href="/accounts/new">
          New account
        </Button>
      </header>

      <ListFilters
        placeholder="Search name or tax ID…"
        filters={[
          {
            key: 'type',
            label: 'Type',
            anyLabel: 'All types',
            options: Object.entries(TYPE_LABELS).map(([v, l]) => ({ value: v, label: l })),
          },
          {
            key: 'status',
            label: 'Status',
            anyLabel: 'All statuses',
            options: STATUSES.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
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
              <th>Name</th>
              <th>Types</th>
              <th>Phone</th>
              <th>Status</th>
              <th>Tax ID</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="vcs-table__empty">
                  No accounts found.
                </td>
              </tr>
            ) : (
              result.rows.map((a) => (
                <tr key={a.id} className="is-link">
                  <td className="vcs-table__strong">
                    <Link href={`/accounts/${a.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                      {a.name}
                    </Link>
                  </td>
                  <td>
                    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4 }}>
                      {a.types.map((t) => (
                        <Tag key={t} tone="grey">
                          {TYPE_LABELS[t] ?? t}
                        </Tag>
                      ))}
                    </span>
                  </td>
                  <td>{a.phone ?? ''}</td>
                  <td>
                    <Tag tone={a.status === 'active' ? 'success' : a.status === 'prospect' ? 'info' : 'grey'}>
                      {a.status.charAt(0).toUpperCase() + a.status.slice(1)}
                    </Tag>
                  </td>
                  <td>
                    {a.taxId}
                    {a.taxBranch ? ` (${a.taxBranch})` : ''}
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
        pageSize={size}
        desktopOnly
        total={result.total}
        hrefFor={hrefFor}
      />
      <ShowMore href={moreHref} shown={(result.page - 1) * size + result.rows.length} total={result.total} />
      <ListStateSaver list="accounts" />
    </div>
  )
}
