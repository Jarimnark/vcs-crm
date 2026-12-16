// Audit log (07-api §4.8 getAuditLog): who changed what, newest first,
// 25 a page. Filter by record kind and by person; ?table=&row= narrows to
// one record. Managers only.
import Link from 'next/link'
import { requireManagerOrRedirect } from '@/lib/session'
import { getAuditLog } from '@/lib/data/audit'
import { listUserOptions } from '@/lib/data/options'
import { Backlink, EmptyState, ListFilters, ListRow, Pagination, Tag } from '@/components/vcs'
import { formatDateTime } from '@/lib/format/date'
import { PAGE_SIZE, parsePage } from '@/lib/list'

export const dynamic = 'force-dynamic'

const TABLE_LABEL: Record<string, string> = {
  account: 'Account',
  person: 'Contact',
  project: 'Project',
  task: 'Task',
  meeting: 'Meeting',
  purchase_order: 'PO',
  document: 'Document',
  quotation: 'Quotation',
  picklist: 'Picklist value',
  note_snippet: 'Snippet',
  company: 'Company settings',
  user: 'User',
}

/** Where a record opens, when it has a page. */
function recordHref(table: string, rowId: string): string | null {
  switch (table) {
    case 'account':
      return `/accounts/${rowId}`
    case 'project':
      return `/projects/${rowId}`
    case 'task':
      return `/tasks/${rowId}`
    case 'meeting':
      return `/meetings/${rowId}`
    case 'quotation':
      return `/quotations/${rowId}`
    default:
      return null
  }
}

const show = (v: unknown): string => {
  if (v == null || v === '') return '—'
  if (Array.isArray(v)) return v.map(show).join(', ')
  if (typeof v === 'object') return JSON.stringify(v)
  const s = String(v)
  return s.length > 60 ? `${s.slice(0, 57)}…` : s
}

/** `name: Old → New · status: open → won`, or the inserted fields. */
function summarize(changes: unknown): string {
  if (!changes || typeof changes !== 'object') return ''
  return Object.entries(changes as Record<string, unknown>)
    .map(([k, v]) => (Array.isArray(v) && v.length === 2 ? `${k}: ${show(v[0])} → ${show(v[1])}` : `${k}: ${show(v)}`))
    .join(' · ')
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ table?: string; row?: string; user?: string; page?: string }> }) {
  const session = await requireManagerOrRedirect()
  const sp = await searchParams
  const table = sp.table && sp.table in TABLE_LABEL ? sp.table : undefined
  const rowId = table && sp.row && /^[\w-]{1,64}$/.test(sp.row) ? sp.row : undefined
  const userId = sp.user && /^[\w-]{1,64}$/.test(sp.user) ? sp.user : undefined
  const page = parsePage(sp.page)
  const [log, users] = await Promise.all([getAuditLog(session, { table, rowId, userId, page }), listUserOptions()])
  const href = (p: number) => {
    const q = new URLSearchParams()
    if (table) q.set('table', table)
    if (rowId) q.set('row', rowId)
    if (userId) q.set('user', userId)
    if (p > 1) q.set('page', String(p))
    const s = q.toString()
    return s ? `/admin/audit?${s}` : '/admin/audit'
  }

  return (
    <div className="vcs-page">
      <Backlink href="/admin">Admin</Backlink>
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Audit log</h1>
      </header>
      <div className="vcs-toolbar">
        <ListFilters
          noSearch
          filters={[
            { key: 'table', label: 'Record', anyLabel: 'Every record', options: Object.entries(TABLE_LABEL).map(([value, label]) => ({ value, label })) },
            { key: 'user', label: 'Changed by', anyLabel: 'Anyone', options: users.map((u) => ({ value: u.id, label: u.name })) },
          ]}
        />
        {rowId ? (
          <Link className="vcs-toolbar__clear" href={`/admin/audit?table=${table}`}>
            Only {TABLE_LABEL[table!]} #{rowId} · show all
          </Link>
        ) : null}
        <span className="vcs-toolbar__count">
          {log.total} change{log.total === 1 ? '' : 's'}
        </span>
      </div>
      <section className="vcs-panel">
        {log.rows.length === 0 ? (
          <EmptyState icon="info" title="No changes recorded">
            Every create and edit lands here as it happens.
          </EmptyState>
        ) : (
          log.rows.map((r) => {
            const label = `${TABLE_LABEL[r.table] ?? r.table} #${r.rowId}`
            const open = recordHref(r.table, r.rowId)
            return (
              <ListRow
                key={r.id}
                title={`${r.action === 'insert' ? 'Created' : r.action === 'delete' ? 'Deleted' : 'Changed'} ${label}`}
                href={open ?? `/admin/audit?table=${r.table}&row=${encodeURIComponent(r.rowId)}`}
                context={[formatDateTime(r.changedAt), r.changedBy ?? 'System', summarize(r.changes)].filter(Boolean).join(' · ')}
              >
                <Tag tone={r.action === 'insert' ? 'success' : r.action === 'delete' ? 'alert-soft' : 'grey'}>{r.action}</Tag>
              </ListRow>
            )
          })
        )}
      </section>
      <Pagination page={log.page} pageCount={log.pageCount} pageSize={PAGE_SIZE} total={log.total} hrefFor={href} />
    </div>
  )
}
