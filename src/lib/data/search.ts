// Global search — docs/07-api.md §3.7. Case-insensitive, trigram-backed,
// minimum 2 characters, trimmed. `all` returns real counts per kind and up
// to 5 rows each; a single kind returns a page. Item search reads only the
// line code and name, never a price or a cost.
import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/lib/db'
import { likePattern, offsetFor, PAGE_SIZE } from '@/lib/list'

export const SEARCH_KINDS = ['quotation', 'account', 'project', 'person', 'item', 'document'] as const
export type SearchHitKind = (typeof SEARCH_KINDS)[number]
export type SearchKind = 'all' | SearchHitKind

export interface SearchHit {
  kind: SearchHitKind
  id: number
  title: string
  subtitle?: string
  href: string
}

export interface SearchResult {
  q: string
  counts: Record<SearchHitKind, number>
  groups: { kind: SearchHitKind; label: string; rows: SearchHit[] }[]
  /** Set for a single kind: paging over that kind. */
  page?: number
  pageCount?: number
}

export const SEARCH_KIND_LABEL: Record<SearchHitKind, string> = {
  quotation: 'Quotations',
  account: 'Accounts',
  project: 'Projects',
  person: 'People',
  item: 'Items',
  document: 'Documents',
}

type Row = { id: number; title: string; subtitle: string | null; href: string }

/** One query per kind: the FROM/WHERE part, and the SELECT producing Row columns. */
function kindQuery(kind: SearchHitKind, p: string): { from: SQL; select: SQL; order: SQL } {
  switch (kind) {
    case 'quotation':
      return {
        from: sql`FROM quotation q JOIN project pr ON pr.id = q.project_id JOIN account a ON a.id = pr.account_id
                  WHERE q.quotation_no IS NOT NULL AND q.quotation_no ILIKE ${p}`,
        select: sql`q.id, q.quotation_no || CASE WHEN q.revision > 1 THEN '-R' || q.revision ELSE '' END AS title,
                    a.name || ' · ' || pr.name || ' · ' || initcap(q.status) AS subtitle,
                    '/projects/' || pr.id || '?tab=quotations' AS href`,
        order: sql`q.quotation_no DESC, q.revision DESC`,
      }
    case 'account':
      return {
        from: sql`FROM account a WHERE a.name ILIKE ${p} OR a.tax_id ILIKE ${p}`,
        select: sql`a.id, a.name AS title, concat_ws(' · ', a.province, a.tax_id) AS subtitle, '/accounts/' || a.id AS href`,
        order: sql`a.name`,
      }
    case 'project':
      return {
        from: sql`FROM project pr JOIN account a ON a.id = pr.account_id WHERE pr.name ILIKE ${p} OR pr.project_no ILIKE ${p}`,
        select: sql`pr.id, pr.name AS title, pr.project_no || ' · ' || a.name AS subtitle, '/projects/' || pr.id AS href`,
        order: sql`pr.name`,
      }
    case 'person':
      return {
        from: sql`FROM person pe JOIN account a ON a.id = pe.account_id
                  WHERE pe.name ILIKE ${p} OR pe.phone ILIKE ${p} OR pe.mobile ILIKE ${p}`,
        select: sql`pe.id, pe.name AS title, concat_ws(' · ', a.name, coalesce(pe.mobile, pe.phone)) AS subtitle,
                    '/accounts/' || a.id AS href`,
        order: sql`pe.name`,
      }
    case 'item':
      // One row per item, listing the QUO numbers it appears on; opening it
      // narrows the search to those quotations.
      return {
        from: sql`FROM (
                    SELECT min(l.id) AS id,
                           coalesce(l.item_code || ' · ', '') || l.item_name AS title,
                           string_agg(DISTINCT q.quotation_no, ', ' ORDER BY q.quotation_no) AS subtitle,
                           min(q.quotation_no) AS first_no
                    FROM quotation_line l JOIN quotation q ON q.id = l.quotation_id
                    WHERE q.quotation_no IS NOT NULL AND (l.item_code ILIKE ${p} OR l.item_name ILIKE ${p})
                    GROUP BY l.item_code, l.item_name
                  ) it`,
        select: sql`it.id, it.title, it.subtitle, '/search?kind=quotation&q=' || it.first_no AS href`,
        order: sql`it.title`,
      }
    case 'document':
      return {
        from: sql`FROM document d JOIN account a ON a.id = d.account_id LEFT JOIN project pr ON pr.id = d.project_id
                  WHERE d.original_filename ILIKE ${p}`,
        select: sql`d.id, d.original_filename AS title, concat_ws(' · ', a.name, pr.name) AS subtitle,
                    CASE WHEN d.project_id IS NOT NULL THEN '/projects/' || d.project_id || '?tab=documents'
                         ELSE '/accounts/' || d.account_id || '?tab=documents' END AS href`,
        order: sql`d.created_at DESC`,
      }
  }
}

async function runKind(kind: SearchHitKind, p: string, limit: number, offset: number) {
  const q = kindQuery(kind, p)
  const [rows, total] = await Promise.all([
    db.execute<Row>(sql`SELECT ${q.select} ${q.from} ORDER BY ${q.order} LIMIT ${limit} OFFSET ${offset}`),
    db.execute<{ n: number }>(sql`SELECT count(*)::int AS n ${q.from}`),
  ])
  return {
    rows: rows.rows.map((r) => ({ kind, id: Number(r.id), title: r.title, subtitle: r.subtitle ?? undefined, href: r.href })),
    total: total.rows[0]?.n ?? 0,
  }
}

const zeroCounts = (): Record<SearchHitKind, number> =>
  Object.fromEntries(SEARCH_KINDS.map((k) => [k, 0])) as Record<SearchHitKind, number>

export async function globalSearch({
  q,
  kind = 'all',
  page = 1,
}: {
  q: string
  kind?: SearchKind
  page?: number
}): Promise<SearchResult> {
  const trimmed = q.trim()
  if (trimmed.length < 2) return { q: trimmed, counts: zeroCounts(), groups: [] }
  const p = likePattern(trimmed)

  if (kind !== 'all') {
    const r = await runKind(kind, p, PAGE_SIZE, offsetFor(page))
    return {
      q: trimmed,
      counts: { ...zeroCounts(), [kind]: r.total },
      groups: [{ kind, label: SEARCH_KIND_LABEL[kind], rows: r.rows }],
      page,
      pageCount: Math.max(1, Math.ceil(r.total / PAGE_SIZE)),
    }
  }
  const results = await Promise.all(SEARCH_KINDS.map((k) => runKind(k, p, 5, 0)))
  const counts = zeroCounts()
  const groups: SearchResult['groups'] = []
  SEARCH_KINDS.forEach((k, i) => {
    counts[k] = results[i].total
    if (results[i].rows.length) groups.push({ kind: k, label: SEARCH_KIND_LABEL[k], rows: results[i].rows })
  })
  return { q: trimmed, counts, groups }
}
