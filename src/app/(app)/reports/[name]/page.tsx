// One report (design 3.4, 07-api §3.9). Back to Reports → title and Export
// CSV → filters (Mine / Everyone, period, owner, type) ending with when the
// data was read → three figures → the table with a totals row, pinned
// header, 25 rows a page. Phone: the same filters, the figures, then rows;
// no CSV and no Margin (it shows cost, principle 4).
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { isManager, requireSessionOrRedirect } from '@/lib/session'
import type { ProjectType } from '@/db/schema'
import { Backlink, Button, EmptyState, ListFilters, ListRow, Pagination, ScopeSwitch, Stats } from '@/components/vcs'
import { listUserOptions } from '@/lib/data/options'
import { parseOwnerParam } from '@/lib/data/scope'
import {
  REPORT_ABOUT,
  REPORT_LABEL,
  REPORT_NAMES,
  REPORT_USES_PERIOD,
  REPORT_USES_TYPE,
  runReport,
  type ReportColumn,
  type ReportName,
  type ReportPeriod,
} from '@/lib/data/reports'
import { formatDate, formatDateTime } from '@/lib/format/date'
import { PAGE_SIZE, parsePage } from '@/lib/list'
import { PROJECT_TYPE_LABEL, PROJECT_TYPES } from '@/lib/projects/labels'

export const dynamic = 'force-dynamic'

const PERIODS: { value: ReportPeriod; label: string }[] = [
  { value: 'month', label: 'Last month' },
  { value: 'quarter', label: 'Last quarter' },
  { value: 'year', label: 'Last year' },
  { value: '', label: 'All time' },
]

type SP = { period?: string; owner?: string; type?: string; page?: string }

/** Screen formatting only; the CSV keeps raw numbers and ISO C.E. dates (ADR-0055). */
function cell(v: string | number | undefined, c: ReportColumn): string {
  if (v == null || v === '') return '—'
  const s = String(v)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDate(s)
  if (/^\d{4}-\d{2}$/.test(s)) return formatDate(`${s}-01`, 'month')
  if (c.align === 'right' && /^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s)
    return s.includes('.') && !c.key.includes('pct') && c.key !== 'hours' && c.key !== 'lost_at'
      ? n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
      : n.toLocaleString('en-US', { maximumFractionDigits: 1 })
  }
  return s
}

export default async function ReportPage({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<SP> }) {
  const session = await requireSessionOrRedirect()
  const { name: raw } = await params
  if (!REPORT_NAMES.includes(raw as ReportName)) notFound()
  const name = raw as ReportName
  const sp = await searchParams
  const period: ReportPeriod = sp.period === 'month' || sp.period === 'quarter' || sp.period === 'year' ? sp.period : ''
  const owner = parseOwnerParam(sp.owner) ?? 'me' // R1: every report opens on Mine
  const type = REPORT_USES_TYPE[name] && PROJECT_TYPES.includes(sp.type as ProjectType) ? (sp.type as ProjectType) : undefined
  const manager = isManager(session)
  const marginOwnOnly = name === 'margin' && !manager
  const [table, users] = await Promise.all([runReport(session, name, { period, owner, type }), listUserOptions()])
  const readAt = formatDateTime(new Date())

  const href = (over: Partial<SP>) => {
    const v: SP = { period: period || undefined, owner: owner === 'me' ? undefined : owner, type, ...over }
    const p = new URLSearchParams()
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x)
    const qs = p.toString()
    return qs ? `/reports/${name}?${qs}` : `/reports/${name}`
  }
  // CSV of every row, with the filters in the file name (the route builds it).
  const csv = new URLSearchParams()
  if (period) csv.set('period', period)
  if (owner !== 'me') csv.set('owner', owner)
  if (type) csv.set('type', type)
  const csvHref = `/api/reports/${name}.csv${csv.size ? `?${csv}` : ''}`

  const page = parsePage(sp.page)
  const pageCount = Math.max(1, Math.ceil(table.rows.length / PAGE_SIZE))
  const rows = table.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const sums = table.columns.filter((c) => c.sum)
  const totals = Object.fromEntries(sums.map((c) => [c.key, table.rows.reduce((a, r) => a + Number(r[c.key] ?? 0), 0)]))
  const barCol = table.columns.find((c) => c.bar)
  const barMax = barCol ? Math.max(0, ...table.rows.map((r) => Number(r[barCol.key] ?? 0))) : 0
  const first = table.columns[0]
  const filtered = Boolean(period || type || owner !== 'me')
  const whose = owner === 'all' ? 'everyone' : owner === 'me' ? 'mine' : (users.find((u) => u.id === owner)?.name ?? 'one person')

  const body =
    table.rows.length === 0 ? (
      <section className="vcs-panel">
        <EmptyState icon="chart" title="Nothing to show">
          {filtered ? 'Try a longer period, another type, or Everyone.' : 'Rows appear here as the work is recorded.'}
        </EmptyState>
      </section>
    ) : (
      <>
        <div
          className="vcs-table__wrap vcs-table__wrap--pin vcs-only-wide"
          style={{ background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}
        >
          <table className="vcs-table">
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th key={c.key} style={c.align === 'right' ? { textAlign: 'right' } : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {table.columns.map((c) => (
                    <td key={c.key} className={c.align === 'right' ? 'vcs-num' : undefined} style={c.align === 'right' ? { textAlign: 'right', whiteSpace: 'nowrap' } : undefined}>
                      {c.bar && barMax > 0 ? (
                        <span className="vcs-rbar">
                          <span className="vcs-rbar__fill" style={{ width: `${Math.max(0, (Number(r[c.key] ?? 0) / barMax) * 100)}%` }} aria-hidden="true" />
                          <span>{cell(r[c.key], c)}</span>
                        </span>
                      ) : (
                        cell(r[c.key], c)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {sums.length ? (
              <tfoot>
                <tr>
                  {table.columns.map((c, i) => (
                    <td key={c.key} className={c.align === 'right' ? 'vcs-num' : undefined} style={{ fontWeight: 600, textAlign: c.align === 'right' ? 'right' : undefined }}>
                      {i === 0 ? 'Total' : c.sum ? cell(String(totals[c.key].toFixed(c.key === 'hours' ? 1 : 2).replace(/\.00$/, '')), c) : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
        <section className="vcs-panel vcs-only-phone">
          {rows.map((r, i) => {
            const rest = table.columns.slice(1)
            const main = barCol ?? rest[rest.length - 1]
            return (
              <ListRow
                key={i}
                title={cell(r[first.key], first)}
                context={rest
                  .filter((c) => c !== main)
                  .map((c) => `${c.label}: ${cell(r[c.key], c)}`)
                  .join(' · ')}
              >
                {main ? <span className="vcs-num" style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{cell(r[main.key], main)}</span> : null}
              </ListRow>
            )
          })}
        </section>
        <Pagination page={page} pageCount={pageCount} pageSize={PAGE_SIZE} total={table.rows.length} hrefFor={(n) => href({ page: n > 1 ? String(n) : undefined })} />
      </>
    )

  return (
    <div className="vcs-page">
      <Backlink href="/reports">Reports</Backlink>
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">{REPORT_LABEL[name]}</h1>
        <span className="vcs-only-wide">
          <Button variant="secondary" icon="doc" href={csvHref}>
            Export CSV
          </Button>
        </span>
      </header>
      <p style={{ margin: 0, font: 'var(--text-body)', color: 'var(--ink-muted)' }}>{REPORT_ABOUT[name].shows}</p>

      {name === 'margin' ? (
        // Phone never shows cost (principle 4).
        <section className="vcs-panel vcs-only-phone">
          <EmptyState icon="lock" title="Margin is on desktop">
            It shows cost, so it opens on a computer or tablet only.
          </EmptyState>
        </section>
      ) : null}

      <div className={name === 'margin' ? 'vcs-only-wide' : undefined} style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <div className="vcs-toolbar">
          {marginOwnOnly ? (
            <span style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>Your own projects. Managers see everyone’s.</span>
          ) : (
            <ScopeSwitch value={owner === 'all' ? 'all' : 'mine'} mineHref={href({ owner: undefined, page: undefined })} allHref={href({ owner: 'all', page: undefined })} />
          )}
          {REPORT_USES_PERIOD[name] ? (
            <div className="vcs-chips" role="group" aria-label="Period">
              {PERIODS.map((p) => (
                <Link key={p.label} className={`vcs-chip${p.value === period ? ' is-active' : ''}`} aria-current={p.value === period ? 'page' : undefined} href={href({ period: p.value || undefined, page: undefined })}>
                  {p.label}
                </Link>
              ))}
            </div>
          ) : null}
          {filtered ? (
            <Link className="vcs-toolbar__clear" href={`/reports/${name}`}>
              Clear
            </Link>
          ) : null}
          <span className="vcs-toolbar__count">Data as of {readAt}</span>
        </div>
        <ListFilters
          noSearch
          filters={[
            ...(marginOwnOnly
              ? []
              : [
                  {
                    key: 'owner',
                    label: 'Owner',
                    anyLabel: 'Mine',
                    options: [{ value: 'all', label: 'Everyone' }, ...users.filter((u) => u.id !== session.userId).map((u) => ({ value: u.id, label: u.name }))],
                  },
                ]),
            ...(REPORT_USES_TYPE[name]
              ? [{ key: 'type', label: 'Type', anyLabel: 'All types', options: PROJECT_TYPES.map((t) => ({ value: t, label: PROJECT_TYPE_LABEL[t] })) }]
              : []),
          ]}
        />

        <Stats items={table.figures.map((f, i) => ({ label: f.label, value: f.value, basis: i === 0 ? `${table.ownerId ? (whose === 'mine' ? 'Mine' : whose) : 'Everyone'}${type ? `, ${PROJECT_TYPE_LABEL[type]}` : ''}` : undefined }))} />

        {body}

        {table.footnote ? <p style={{ margin: 0, font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>{table.footnote}</p> : null}
      </div>
    </div>
  )
}
