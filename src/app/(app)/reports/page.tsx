// Reports — docs/07-api.md §3.9. Tabs choose the report; chips choose Mine /
// Everyone (R1: Mine by default), type and period. Export CSV hits
// /api/reports/{name}.csv, the same query unpaged. Rebuilt in phase 9.

import Link from 'next/link'
import { isManager, requireSessionOrRedirect } from '@/lib/session'
import type { ProjectType } from '@/db/schema'
import { Button, Tabs } from '@/components/vcs'
import {
  REPORT_LABEL,
  REPORT_NAMES,
  REPORT_USES_PERIOD,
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

const TYPES: { value: ProjectType | ''; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'equipment', label: 'Equipment' },
  { value: 'consumable', label: 'Consumable' },
  { value: 'part', label: 'Spare parts' },
  { value: 'service', label: 'Service' },
]

type Query = { r: ReportName; period: ReportPeriod; owner: 'me' | 'all'; type: ProjectType | '' }

function href(base: string, q: Query, over: Partial<Query> = {}): string {
  const v = { ...q, ...over }
  const p = new URLSearchParams()
  if (base === '/reports' && v.r !== 'pipeline') p.set('r', v.r)
  if (v.period) p.set('period', v.period)
  if (v.owner === 'all') p.set('owner', 'all') // R1: Mine is the default
  if (v.type) p.set('type', v.type)
  const qs = p.toString()
  return qs ? `${base}?${qs}` : base
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ r?: string; period?: string; owner?: string; type?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  const q: Query = {
    r: reportFromSearch(sp.r),
    period: periodFromSearch(sp.period),
    owner: sp.owner === 'all' ? 'all' : 'me',
    type: TYPES.some((t) => t.value === sp.type) ? (sp.type as ProjectType | '') : '',
  }
  const name = q.r
  const table = await runReport(session, name, {
    period: q.period,
    owner: q.owner,
    type: q.type || undefined,
  })
  const csvHref = href(`/api/reports/${name}.csv`, q)
  const marginLimited = name === 'margin' && !isManager(session)

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1200 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)', flex: '1 1 240px' }}>Reports</h1>
        <Button variant="secondary" icon="doc" href={csvHref}>
          Export CSV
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
              href: href('/reports', q, { r: n }),
              active: n === name,
            }))}
          />
        </div>

        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--divider)', display: 'grid', gap: 8 }}>
          {marginLimited ? (
            <div style={{ color: 'var(--ink-muted)', fontSize: 13 }}>Margin shows your own projects. Managers see everyone&rsquo;s.</div>
          ) : (
            <ChipRow
              label="Whose"
              items={[
                { label: 'Mine', href: href('/reports', q, { owner: 'me' }), active: q.owner === 'me' },
                { label: 'Everyone', href: href('/reports', q, { owner: 'all' }), active: q.owner === 'all' },
              ]}
            />
          )}
          {name !== 'activity' && name !== 'spares' ? (
            <ChipRow
              label="Type"
              items={TYPES.map((t) => ({ label: t.label, href: href('/reports', q, { type: t.value }), active: t.value === q.type }))}
            />
          ) : null}
          {REPORT_USES_PERIOD[name] ? (
            <ChipRow
              label="Period"
              items={PERIODS.map((p) => ({ label: p.label, href: href('/reports', q, { period: p.value }), active: p.value === q.period }))}
            />
          ) : null}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, padding: 16 }}>
          {table.figures.map((f) => (
            <div key={f.label} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 14px' }}>
              <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>{f.label}</div>
              <div style={{ fontSize: 22, fontWeight: 600 }} className="vcs-num">
                {f.value}
              </div>
            </div>
          ))}
        </div>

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
function ChipRow({ label, items }: { label: string; items: { label: string; href: string; active: boolean }[] }) {
  return (
    <div className="vcs-chips" role="group" aria-label={label}>
      {items.map((it) => (
        <Link
          key={it.label}
          className={`vcs-chip${it.active ? ' is-active' : ''}`}
          href={it.href}
          aria-current={it.active ? 'page' : undefined}
        >
          {it.label}
        </Link>
      ))}
    </div>
  )
}
