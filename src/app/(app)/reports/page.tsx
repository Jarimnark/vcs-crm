// Reports — docs/07-api.md §3.9. Tabs choose the report; the period chip
// row filters time-ranged reports. CSV download hits /api/reports/{name}.csv
// which runs the same query unpaged.

import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { Button, Tabs } from '@/components/vcs'
import {
  REPORT_LABEL,
  REPORT_NAMES,
  runReport,
  type ReportName,
  type ReportPeriod,
} from '@/lib/data/reports'

export const dynamic = 'force-dynamic'

function reportFromSearch(raw: string | undefined): ReportName {
  return REPORT_NAMES.includes(raw as ReportName) ? (raw as ReportName) : 'pipeline'
}

const PERIODS: { value: ReportPeriod; label: string }[] = [
  { value: '', label: 'All time' },
  { value: 'month', label: 'Last month' },
  { value: 'quarter', label: 'Last quarter' },
  { value: 'year', label: 'Last year' },
]

function periodFromSearch(raw: string | undefined): ReportPeriod {
  const v = raw ?? ''
  if (v === 'month' || v === 'quarter' || v === 'year') return v
  return ''
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ r?: string; period?: string }>
}) {
  await requireSessionOrRedirect()
  const sp = await searchParams
  const name = reportFromSearch(sp.r)
  const period = periodFromSearch(sp.period)

  const table = await runReport(name, { period })

  function tabHref(n: ReportName): string {
    const p = new URLSearchParams()
    if (n !== 'pipeline') p.set('r', n)
    if (period) p.set('period', period)
    const qs = p.toString()
    return qs ? `/reports?${qs}` : '/reports'
  }

  function periodHref(v: ReportPeriod): string {
    const p = new URLSearchParams()
    if (name !== 'pipeline') p.set('r', name)
    if (v) p.set('period', v)
    const qs = p.toString()
    return qs ? `/reports?${qs}` : '/reports'
  }

  const csvHref = (() => {
    const p = new URLSearchParams()
    if (period) p.set('period', period)
    const qs = p.toString()
    return `/api/reports/${name}.csv${qs ? '?' + qs : ''}`
  })()

  const showPeriod = name === 'winloss'

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1200 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)', flex: '1 1 240px' }}>Reports</h1>
        <Button variant="secondary" icon="doc" href={csvHref}>
          Download CSV
        </Button>
      </header>

      <section
        style={{
          background: 'var(--surface-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '0 8px' }}>
          <Tabs
            label="Reports"
            items={REPORT_NAMES.map((n) => ({
              label: REPORT_LABEL[n],
              href: tabHref(n),
              active: n === name,
            }))}
          />
        </div>

        {showPeriod ? (
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--divider)' }}>
            <PeriodChipRow current={period} hrefFor={periodHref} />
          </div>
        ) : null}

        <div className="vcs-table__wrap">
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
              {table.rows.length === 0 ? (
                <tr>
                  <td colSpan={table.columns.length} className="vcs-table__empty">
                    No rows for this report.
                  </td>
                </tr>
              ) : (
                table.rows.map((r, i) => (
                  <tr key={i}>
                    {table.columns.map((c) => (
                      <td
                        key={c.key}
                        className={c.align === 'right' ? 'vcs-num' : undefined}
                        style={c.align === 'right' ? { textAlign: 'right' } : undefined}
                      >
                        {r[c.key] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {table.footnote ? (
          <div style={{ padding: '12px 16px', borderTop: '1px solid var(--divider)', color: 'var(--ink-muted)', fontSize: 13 }}>
            {table.footnote}
          </div>
        ) : null}
      </section>
    </div>
  )
}

// Server-rendered chip row. Anchor styling matches `.vcs-chip` from the DS.
function PeriodChipRow({
  current,
  hrefFor,
}: {
  current: ReportPeriod
  hrefFor: (v: ReportPeriod) => string
}) {
  return (
    <div className="vcs-chips" role="group" aria-label="Period">
      {PERIODS.map((p) => {
        const active = p.value === current
        return (
          <Link
            key={p.value}
            className={`vcs-chip${active ? ' is-active' : ''}`}
            href={hrefFor(p.value)}
            aria-current={active ? 'page' : undefined}
          >
            {p.label}
          </Link>
        )
      })}
    </div>
  )
}
