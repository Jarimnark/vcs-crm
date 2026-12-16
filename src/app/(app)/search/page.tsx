// Search (07-api §3.7). Phone reaches it from the header; desktop and tablet
// use the dialog over the page and come here for "See all". Kind chips with
// counts, then results grouped by kind (five each under All, a page of 25
// for one kind).
import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { EmptyState, ListFilters, ListRow, Pagination, SectionPanel } from '@/components/vcs'
import { PAGE_SIZE, parsePage } from '@/lib/list'
import { globalSearch, SEARCH_KIND_LABEL, SEARCH_KINDS, type SearchKind } from '@/lib/data/search'

export const dynamic = 'force-dynamic'

function kindFromSearch(raw: string | undefined): SearchKind {
  const v = (raw ?? 'all') as SearchKind
  return v === 'all' || SEARCH_KINDS.includes(v as never) ? v : 'all'
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; page?: string }> }) {
  await requireSessionOrRedirect()
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const kind = kindFromSearch(sp.kind)
  const page = parsePage(sp.page)
  // Counts per kind come from the All query; one kind adds its own page.
  const [all, one] = await Promise.all([globalSearch({ q }), kind === 'all' ? null : globalSearch({ q, kind, page })])
  const result = one ?? all
  const kindHref = (k: SearchKind) => `/search?q=${encodeURIComponent(q)}${k === 'all' ? '' : `&kind=${k}`}`
  const total = SEARCH_KINDS.reduce((n, k) => n + all.counts[k], 0)

  return (
    <div className="vcs-page">
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Search</h1>
      </header>

      <ListFilters placeholder="QUO or PRJ number, account, person, item, file name…" filters={[]} />

      {q.length >= 2 ? (
        <div className="vcs-toolbar">
          <div className="vcs-chips" role="group" aria-label="Kind">
            <Link className={`vcs-chip${kind === 'all' ? ' is-active' : ''}`} href={kindHref('all')}>
              All <span className="vcs-count vcs-count--blue">{total}</span>
            </Link>
            {SEARCH_KINDS.filter((k) => all.counts[k] > 0 || k === kind).map((k) => (
              <Link key={k} className={`vcs-chip${kind === k ? ' is-active' : ''}`} href={kindHref(k)}>
                {SEARCH_KIND_LABEL[k]} <span className="vcs-count vcs-count--blue">{all.counts[k]}</span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {q.length < 2 ? (
        <section className="vcs-panel">
          <EmptyState icon="search" title="Search everything">
            Quotation and project numbers (in part: “QUO6905”, “PRJ-2569-00”), accounts, people, items and file names. Two characters or more.
          </EmptyState>
        </section>
      ) : result.groups.every((g) => g.rows.length === 0) ? (
        <section className="vcs-panel">
          <EmptyState icon="search" title={`Nothing matches “${q}”`}>
            Check the spelling, or try part of a number.
          </EmptyState>
        </section>
      ) : (
        result.groups.map((g) =>
          g.rows.length === 0 ? null : (
            <SectionPanel
              key={g.kind}
              title={g.label}
              count={all.counts[g.kind]}
              id={`s-${g.kind}`}
              aside={
                kind === 'all' && all.counts[g.kind] > g.rows.length ? (
                  <Link className="vcs-link" href={kindHref(g.kind)}>
                    See all
                  </Link>
                ) : undefined
              }
            >
              {g.rows.map((r) => (
                <ListRow key={r.kind + '-' + r.id} title={r.title} context={r.subtitle} href={r.href} />
              ))}
            </SectionPanel>
          ),
        )
      )}

      {kind !== 'all' && result.pageCount && result.pageCount > 1 ? (
        <Pagination
          page={result.page ?? 1}
          pageCount={result.pageCount}
          pageSize={PAGE_SIZE}
          total={all.counts[kind]}
          hrefFor={(p) => `${kindHref(kind)}${p > 1 ? `&page=${p}` : ''}`}
        />
      ) : null}
    </div>
  )
}
