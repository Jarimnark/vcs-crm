// Projects (design 3.1 list page, 07-api §3.2). Title and New project, then
// the toolbar: Mine / Everyone, status chips with counts, search and type.
// Desktop: a table of up to seven columns with the header pinned. Tablet: four
// (project, progress, status, value); the account and number move under the
// name. Phone: rows, with the value in the meta line.
import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { listProjects } from '@/lib/data/projects'
import { loadProjectFormOptions } from '@/lib/data/options'
import { parseOwnerParam, resolveOwner } from '@/lib/data/scope'
import { formatCurrency } from '@/lib/format/money'
import { PAGE_SIZE, parsePage, parseSize } from '@/lib/list'
import { restoreListState } from '@/lib/list-state'
import { EmptyState, ListFilters, ListRow, ListStateSaver, Pagination, Progress, ScopeSwitch, ShowMore, Tag } from '@/components/vcs'
import type { ProjectStatus, ProjectType } from '@/db/schema'
import { PROJECT_STATUS_LABEL, PROJECT_TYPE_LABEL, PROJECT_TYPES, progressDefinition } from '@/lib/projects/labels'
import { NewProjectLauncher } from './new-project-launcher'

export const dynamic = 'force-dynamic'

const STATUSES: ProjectStatus[] = ['open', 'won', 'lost']
const STATUS_TONE = { open: 'outline', won: 'success', lost: 'grey' } as const

type SP = { q?: string; status?: string; type?: string; page?: string; size?: string; scope?: string; clear?: string; new?: string; account?: string }

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  await restoreListState(session.userId, 'projects', sp, '/projects')
  const q = sp.q?.trim() ?? ''
  const status = STATUSES.includes(sp.status as ProjectStatus) ? (sp.status as ProjectStatus) : undefined
  const type = PROJECT_TYPES.includes(sp.type as ProjectType) ? (sp.type as ProjectType) : undefined
  const scope = parseOwnerParam(sp.scope)
  const everyone = resolveOwner(session, scope) === null
  const page = parsePage(sp.page)
  const size = parseSize(sp.size)
  const [result, options] = await Promise.all([
    listProjects(session, { q: q || undefined, status, type, owner: scope, page, size }),
    loadProjectFormOptions(),
  ])

  const href = (over: Partial<Record<keyof SP, string | undefined>>) => {
    const v: Partial<Record<keyof SP, string | undefined>> = {
      q: q || undefined,
      status,
      type,
      scope,
      size: size !== PAGE_SIZE ? String(size) : undefined,
      ...over,
    }
    const p = new URLSearchParams()
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x)
    const qs = p.toString()
    return qs ? `/projects?${qs}` : '/projects'
  }
  const filtered = Boolean(q || status || type)
  const presetAccount = Number(sp.account)

  return (
    <div className="vcs-page">
      <ListStateSaver list="projects" />
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Projects</h1>
        <NewProjectLauncher
          options={options}
          openOnLoad={sp.new === '1'}
          presetAccountId={Number.isInteger(presetAccount) && presetAccount > 0 ? presetAccount : null}
        />
      </header>

      <div className="vcs-toolbar">
        <ScopeSwitch
          value={everyone ? 'all' : 'mine'}
          mineHref={href({ scope: 'me', page: undefined })}
          allHref={href({ scope: 'all', page: undefined })}
        />
        <div className="vcs-chips" role="group" aria-label="Status">
          {STATUSES.map((s) => (
            <Link
              key={s}
              className={`vcs-chip${s === status ? ' is-active' : ''}`}
              aria-current={s === status ? 'page' : undefined}
              href={href({ status: s === status ? undefined : s, page: undefined })}
            >
              {PROJECT_STATUS_LABEL[s]} <span className="vcs-count vcs-count--blue">{result.counts[s]}</span>
            </Link>
          ))}
        </div>
        {filtered ? (
          <Link className="vcs-toolbar__clear" href="/projects?clear=1">
            Clear
          </Link>
        ) : null}
        <span className="vcs-toolbar__count">
          {result.total} project{result.total === 1 ? '' : 's'}
        </span>
      </div>
      <ListFilters
        placeholder="Search project, PRJ or QUO number, or account…"
        filters={[
          {
            key: 'type',
            label: 'Type',
            anyLabel: 'All types',
            options: PROJECT_TYPES.map((t) => ({ value: t, label: PROJECT_TYPE_LABEL[t] })),
          },
        ]}
      />

      {result.rows.length === 0 ? (
        <section className="vcs-panel">
          <EmptyState icon="folder" title={filtered ? 'No projects match' : 'No projects yet'}>
            {filtered ? 'Try fewer filters, or Everyone.' : 'Start one with New project when a lead comes in.'}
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
                  <th>Project</th>
                  <th className="vcs-col-desk">Account</th>
                  <th className="vcs-col-desk">Type</th>
                  <th>Progress</th>
                  <th>Status</th>
                  {everyone ? <th className="vcs-col-desk">Owner</th> : null}
                  <th style={{ textAlign: 'right' }}>Expected value</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((p) => (
                  <tr key={p.id} className="is-link">
                    <td>
                      <Link className="vcs-table__strong" href={`/projects/${p.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                        {p.name}
                      </Link>
                      <span className="vcs-table__sub vcs-col-desk">{p.projectNo}</span>
                      <span className="vcs-tab-sub">
                        {p.accountName} · {p.projectNo}
                      </span>
                    </td>
                    <td className="vcs-col-desk">
                      <Link className="vcs-link" href={`/accounts/${p.accountId}`}>
                        {p.accountName}
                      </Link>
                    </td>
                    <td className="vcs-col-desk">{PROJECT_TYPE_LABEL[p.type]}</td>
                    <td style={{ minWidth: 120 }}>
                      <Progress value={p.progress} label={progressDefinition(p.progress, p.type).split(' — ')[0]} frozen={p.status === 'lost'} />
                    </td>
                    <td>
                      <Tag tone={STATUS_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Tag>
                    </td>
                    {everyone ? <td className="vcs-col-desk">{p.ownerName}</td> : null}
                    <td className="vcs-num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {p.expectedAmount != null ? formatCurrency(p.expectedAmount, p.currency, { whole: true }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <section className="vcs-panel vcs-only-phone">
            {result.rows.map((p) => (
              <ListRow
                key={p.id}
                title={p.name}
                href={`/projects/${p.id}`}
                context={[
                  p.accountName,
                  p.projectNo,
                  p.expectedAmount != null ? formatCurrency(p.expectedAmount, p.currency, { whole: true }) : null,
                  everyone ? p.ownerName : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              >
                <span style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>{p.progress}%</span>
                <Tag tone={STATUS_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Tag>
              </ListRow>
            ))}
          </section>
        </>
      )}

      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        pageSize={size}
        desktopOnly
        total={result.total}
        hrefFor={(n) => href({ page: n > 1 ? String(n) : undefined })}
      />
      <ShowMore
        href={href({ size: String(Math.min(size + PAGE_SIZE, 200)), page: undefined })}
        shown={(result.page - 1) * size + result.rows.length}
        total={result.total}
      />
    </div>
  )
}
