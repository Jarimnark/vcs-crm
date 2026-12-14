// Global search results. docs/07-api.md §3.7.

import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { ListFilters, ListRow, Pagination, SectionPanel } from '@/components/vcs'
import { PAGE_SIZE, parsePage } from '@/lib/list'
import { globalSearch, SEARCH_KIND_LABEL, SEARCH_KINDS, type SearchKind } from '@/lib/data/search'

export const dynamic = 'force-dynamic'

const KINDS: { value: SearchKind; label: string }[] = [
  { value: 'all', label: 'All' },
  ...SEARCH_KINDS.map((k) => ({ value: k, label: SEARCH_KIND_LABEL[k] })),
]

function kindFromSearch(raw: string | undefined): SearchKind {
  const v = (raw ?? 'all') as SearchKind
  return KINDS.some((k) => k.value === v) ? v : 'all'
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kind?: string; page?: string }>
}) {
  await requireSessionOrRedirect()
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const kind = kindFromSearch(sp.kind)
  const page = parsePage(sp.page)
  const result = await globalSearch({ q, kind, page })
  const hrefFor = (p: number) =>
    `/search?q=${encodeURIComponent(q)}&kind=${kind}${p > 1 ? `&page=${p}` : ''}`

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1000 }}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)' }}>Search</h1>
        <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
          Quotation and project numbers, accounts, people, items and documents. Two characters or more.
        </div>
      </header>

      <ListFilters
        placeholder="QUO or PRJ number, account, person, item, file name…"
        filters={[
          {
            key: 'kind',
            label: 'Kind',
            defaultValue: 'all',
            anyLabel: 'All',
            options: KINDS.filter((k) => k.value !== 'all').map((k) => ({
              value: k.value,
              label: k.label,
            })),
          },
        ]}
      />

      {q.length < 2 ? (
        <div
          style={{
            padding: 16,
            background: 'var(--surface-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            color: 'var(--ink-muted)',
          }}
        >
          Type at least two characters to search.
        </div>
      ) : result.groups.every((g) => g.rows.length === 0) ? (
        <div
          style={{
            padding: 16,
            background: 'var(--surface-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            color: 'var(--ink-muted)',
          }}
        >
          Nothing matches &ldquo;{q}&rdquo;.
        </div>
      ) : (
        result.groups.map((g) =>
          g.rows.length === 0 ? null : (
            <SectionPanel key={g.kind} title={g.label} count={result.counts[g.kind]} id={`s-${g.kind}`}>
              {g.rows.map((r) => (
                <ListRow key={r.kind + '-' + r.id} title={r.title} context={r.subtitle} href={r.href} />
              ))}
              {kind === 'all' && result.counts[g.kind] > g.rows.length ? (
                <Link
                  href={`/search?q=${encodeURIComponent(q)}&kind=${g.kind}`}
                  style={{ display: 'block', padding: '8px 16px', color: 'var(--brand-blue)' }}
                >
                  Show all {result.counts[g.kind]} {g.label.toLowerCase()}
                </Link>
              ) : null}
            </SectionPanel>
          ),
        )
      )}

      {kind !== 'all' && result.pageCount && result.pageCount > 1 ? (
        <Pagination
          page={result.page ?? 1}
          pageCount={result.pageCount}
          pageSize={PAGE_SIZE}
          total={result.counts[kind]}
          hrefFor={hrefFor}
        />
      ) : null}

      {q.length >= 2 ? (
        <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
          Also try:{' '}
          <Link href={`/projects?q=${encodeURIComponent(q)}`} style={{ color: 'var(--brand-blue)' }}>
            projects
          </Link>
          {', '}
          <Link href={`/accounts?q=${encodeURIComponent(q)}`} style={{ color: 'var(--brand-blue)' }}>
            accounts
          </Link>
          {', '}
          <Link href={`/meetings?q=${encodeURIComponent(q)}`} style={{ color: 'var(--brand-blue)' }}>
            meetings
          </Link>
          .
        </div>
      ) : null}
    </div>
  )
}
