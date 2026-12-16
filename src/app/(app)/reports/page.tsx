// Reports (design 3.4): a list of six, each with what it shows and who can
// see it (R1). Each opens on its own page, /reports/[name]. Margin shows
// cost, so it is desktop and tablet only and limited to managers and the
// project owner; phone does not list it.
import { redirect } from 'next/navigation'
import { requireSessionOrRedirect } from '@/lib/session'
import { ListRow } from '@/components/vcs'
import { REPORT_ABOUT, REPORT_LABEL, REPORT_NAMES, type ReportName } from '@/lib/data/reports'

export const dynamic = 'force-dynamic'

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSessionOrRedirect()
  // Old links were /reports?r=<name>&…: send them to the report's own page.
  const { r, ...rest } = await searchParams
  if (r && REPORT_NAMES.includes(r as ReportName)) {
    const qs = new URLSearchParams(Object.entries(rest).filter((e): e is [string, string] => Boolean(e[1]))).toString()
    redirect(`/reports/${r}${qs ? `?${qs}` : ''}`)
  }
  return (
    <div className="vcs-page">
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Reports</h1>
      </header>
      <p style={{ margin: 0, font: 'var(--text-body)', color: 'var(--ink-muted)' }}>
        Fixed reports with filters and CSV export. Every report opens on Mine; anyone may switch to Everyone.
      </p>
      <section className="vcs-panel">
        {REPORT_NAMES.map((n) => (
          <div key={n} className={n === 'margin' ? 'vcs-only-wide' : undefined}>
            <ListRow title={REPORT_LABEL[n]} href={`/reports/${n}`} context={REPORT_ABOUT[n].shows}>
              <span style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)', whiteSpace: 'nowrap' }} className="vcs-only-wide">
                {REPORT_ABOUT[n].who}
              </span>
            </ListRow>
          </div>
        ))}
      </section>
    </div>
  )
}
