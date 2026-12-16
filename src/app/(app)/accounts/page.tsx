// Accounts (design 3.1 list page, 07-api §3.4). Title and New account, then
// the toolbar: Mine / Everyone (Accounts opens on Everyone), search, open
// projects, last visit and province. Desktop: a table with the header
// pinned. Tablet: four columns (account, open projects, last visit, owner
// moves under the name). Phone: rows.
import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { listAccounts } from '@/lib/data/accounts'
import { PAGE_SIZE, parsePage, parseSize } from '@/lib/list'
import { restoreListState } from '@/lib/list-state'
import { EmptyState, ListFilters, ListRow, ListStateSaver, Pagination, ScopeSwitch, ShowMore, Tag } from '@/components/vcs'
import { NewAccountLauncher } from './account-dialogs'
import { listFileableTypes } from '@/lib/data/documents'
import { loadUploadOptions } from '@/lib/data/options'
import { UploadLauncher } from '../documents/upload-dialog'

export const dynamic = 'force-dynamic'

type SP = { q?: string; open?: string; lastVisit?: string; province?: string; scope?: string; page?: string; size?: string; clear?: string; new?: string; upload?: string }

const OPEN_LABEL = { yes: 'Has open projects', no: 'No open projects' } as const
const VISIT_LABEL = { '30': 'Not visited in 30 days', '60': 'Not visited in 60 days', '90': 'Not visited in 90 days', never: 'Never visited' } as const

function lastVisitText(days: number | null): string {
  if (days == null) return 'Never'
  if (days === 0) return 'Today'
  return `${days} day${days === 1 ? '' : 's'} ago`
}

export default async function AccountsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  await restoreListState(session.userId, 'accounts', sp, '/accounts')
  const q = sp.q?.trim() ?? ''
  const open = sp.open === 'yes' || sp.open === 'no' ? sp.open : undefined
  const lastVisit = sp.lastVisit && sp.lastVisit in VISIT_LABEL ? (sp.lastVisit as keyof typeof VISIT_LABEL) : undefined
  const province = sp.province?.trim() || undefined
  // Accounts are shared: the list opens on Everyone; Mine = accounts I own.
  const mine = sp.scope === 'me'
  const page = parsePage(sp.page)
  const size = parseSize(sp.size)
  const result = await listAccounts({
    q: q || undefined,
    open,
    lastVisit,
    province,
    ownerId: mine ? session.userId : undefined,
    page,
    size,
  })

  const href = (over: Partial<Record<keyof SP, string | undefined>>) => {
    const v: Partial<Record<keyof SP, string | undefined>> = {
      q: q || undefined,
      open,
      lastVisit,
      province,
      scope: mine ? 'me' : undefined,
      size: size !== PAGE_SIZE ? String(size) : undefined,
      ...over,
    }
    const p = new URLSearchParams()
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x)
    const qs = p.toString()
    return qs ? `/accounts?${qs}` : '/accounts'
  }
  const filtered = Boolean(q || open || lastVisit || province)
  // + New → Document lands here with ?upload=1: pick the account in the dialog.
  const upload = sp.upload === '1' ? await Promise.all([loadUploadOptions(session), listFileableTypes()]) : null

  return (
    <div className="vcs-page">
      <ListStateSaver list="accounts" />
      {upload ? <UploadLauncher hidden openOnLoad target={{ account: null, accounts: upload[0].accounts, projects: upload[0].projects }} types={upload[1]} /> : null}
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Accounts</h1>
        <NewAccountLauncher openOnLoad={sp.new === '1'} />
      </header>

      <div className="vcs-toolbar">
        <ScopeSwitch value={mine ? 'mine' : 'all'} mineHref={href({ scope: 'me', page: undefined })} allHref={href({ scope: 'all', page: undefined })} />
        {filtered ? (
          <Link className="vcs-toolbar__clear" href="/accounts?clear=1">
            Clear
          </Link>
        ) : null}
        <span className="vcs-toolbar__count">
          {result.total} account{result.total === 1 ? '' : 's'}
        </span>
      </div>
      <ListFilters
        placeholder="Search name, tax ID, province or a contact…"
        filters={[
          { key: 'open', label: 'Projects', anyLabel: 'Any projects', options: Object.entries(OPEN_LABEL).map(([value, label]) => ({ value, label })) },
          { key: 'lastVisit', label: 'Last visit', anyLabel: 'Any last visit', options: Object.entries(VISIT_LABEL).map(([value, label]) => ({ value, label })) },
          ...(result.provinceOptions.length
            ? [{ key: 'province', label: 'Province', anyLabel: 'All provinces', options: result.provinceOptions.map((p) => ({ value: p, label: p })) }]
            : []),
        ]}
      />

      {result.rows.length === 0 ? (
        <section className="vcs-panel">
          <EmptyState icon="building" title={filtered || mine ? 'No accounts match' : 'No accounts yet'}>
            {filtered || mine ? 'Try fewer filters, or Everyone.' : 'Add one with New account, or type a new name when starting a project.'}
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
                  <th>Account</th>
                  <th className="vcs-col-desk">Province</th>
                  <th className="vcs-col-desk">Contacts</th>
                  <th>Open projects</th>
                  <th>Last visit</th>
                  <th className="vcs-col-desk">Owner</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((a) => (
                  <tr key={a.id} className="is-link">
                    <td>
                      <Link className="vcs-table__strong" href={`/accounts/${a.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                        {a.name}
                      </Link>
                      {a.status !== 'active' ? (
                        <>
                          {' '}
                          <Tag tone={a.status === 'prospect' ? 'info' : 'grey'}>{a.status === 'prospect' ? 'Prospect' : 'Inactive'}</Tag>
                        </>
                      ) : null}
                      <span className="vcs-tab-sub">{[a.province, a.ownerName].filter(Boolean).join(' · ') || '—'}</span>
                    </td>
                    <td className="vcs-col-desk">{a.province ?? '—'}</td>
                    <td className="vcs-col-desk vcs-num">{a.peopleCount}</td>
                    <td className="vcs-num">{a.openProjects}</td>
                    <td style={{ whiteSpace: 'nowrap', color: a.lastVisitDays == null || a.lastVisitDays > 90 ? 'var(--ink-muted)' : undefined }}>
                      {lastVisitText(a.lastVisitDays)}
                    </td>
                    <td className="vcs-col-desk">{a.ownerName ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <section className="vcs-panel vcs-only-phone">
            {result.rows.map((a) => (
              <ListRow
                key={a.id}
                title={a.name}
                href={`/accounts/${a.id}`}
                context={[a.province, `${a.openProjects} open project${a.openProjects === 1 ? '' : 's'}`, `visited ${lastVisitText(a.lastVisitDays).toLowerCase()}`]
                  .filter(Boolean)
                  .join(' · ')}
              />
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
      <ShowMore href={href({ size: String(Math.min(size + PAGE_SIZE, 200)), page: undefined })} shown={(result.page - 1) * size + result.rows.length} total={result.total} />
    </div>
  )
}
