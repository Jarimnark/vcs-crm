// Global search — docs/07-api.md §3.7. Phase 1 covers account, project,
// person; quotations / items / documents come later. Case-insensitive,
// trigram-backed, minimum 2 characters, trimmed.

import 'server-only'
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { accounts, people, projects } from '@/db/schema'
import { likePattern } from '@/lib/list'

export type SearchKind = 'all' | 'account' | 'project' | 'person'

export interface SearchHit {
  kind: Exclude<SearchKind, 'all'>
  id: number
  title: string
  subtitle?: string
  href: string
}

export interface SearchResult {
  q: string
  counts: Record<Exclude<SearchKind, 'all'>, number>
  groups: { kind: Exclude<SearchKind, 'all'>; label: string; rows: SearchHit[] }[]
}

const KIND_LABEL: Record<Exclude<SearchKind, 'all'>, string> = {
  account: 'Accounts',
  project: 'Projects',
  person: 'People',
}

export async function globalSearch({
  q,
  kind = 'all',
}: {
  q: string
  kind?: SearchKind
}): Promise<SearchResult> {
  const trimmed = q.trim()
  if (trimmed.length < 2) {
    return {
      q: trimmed,
      counts: { account: 0, project: 0, person: 0 },
      groups: [],
    }
  }
  const pattern = likePattern(trimmed)

  const wantAccount = kind === 'all' || kind === 'account'
  const wantProject = kind === 'all' || kind === 'project'
  const wantPerson = kind === 'all' || kind === 'person'

  const [accRows, projRows, personRows] = await Promise.all([
    wantAccount
      ? db
          .select({ id: accounts.id, name: accounts.name, taxId: accounts.taxId })
          .from(accounts)
          .where(or(ilike(accounts.name, pattern), ilike(accounts.taxId, pattern)))
          .orderBy(asc(accounts.name))
          .limit(kind === 'all' ? 5 : 50)
      : Promise.resolve([] as { id: number; name: string; taxId: string | null }[]),
    wantProject
      ? db
          .select({
            id: projects.id,
            name: projects.name,
            accountId: projects.accountId,
            accountName: accounts.name,
          })
          .from(projects)
          .innerJoin(accounts, eq(projects.accountId, accounts.id))
          .where(ilike(projects.name, pattern))
          .orderBy(asc(projects.name))
          .limit(kind === 'all' ? 5 : 50)
      : Promise.resolve([] as { id: number; name: string; accountId: number; accountName: string }[]),
    wantPerson
      ? db
          .select({
            id: people.id,
            name: people.name,
            accountId: people.accountId,
            accountName: accounts.name,
            phone: people.phone,
          })
          .from(people)
          .innerJoin(accounts, eq(people.accountId, accounts.id))
          .where(
            or(
              ilike(people.name, pattern),
              and(sql`${people.phone} IS NOT NULL`, ilike(people.phone, pattern)),
              and(sql`${people.mobile} IS NOT NULL`, ilike(people.mobile, pattern)),
            ),
          )
          .orderBy(asc(people.name))
          .limit(kind === 'all' ? 5 : 50)
      : Promise.resolve([] as {
          id: number
          name: string
          accountId: number
          accountName: string
          phone: string | null
        }[]),
  ])

  const groups: SearchResult['groups'] = []

  if (wantAccount) {
    groups.push({
      kind: 'account',
      label: KIND_LABEL.account,
      rows: accRows.map((r) => ({
        kind: 'account',
        id: r.id,
        title: r.name,
        subtitle: r.taxId ?? undefined,
        href: `/accounts/${r.id}`,
      })),
    })
  }
  if (wantProject) {
    groups.push({
      kind: 'project',
      label: KIND_LABEL.project,
      rows: projRows.map((r) => ({
        kind: 'project',
        id: r.id,
        title: r.name,
        subtitle: r.accountName,
        href: `/projects/${r.id}`,
      })),
    })
  }
  if (wantPerson) {
    groups.push({
      kind: 'person',
      label: KIND_LABEL.person,
      rows: personRows.map((r) => ({
        kind: 'person',
        id: r.id,
        title: r.name,
        subtitle: `${r.accountName}${r.phone ? ' · ' + r.phone : ''}`,
        href: `/accounts/${r.accountId}`,
      })),
    })
  }

  return {
    q: trimmed,
    counts: {
      account: accRows.length,
      project: projRows.length,
      person: personRows.length,
    },
    groups: groups.filter((g) => g.rows.length > 0 || kind !== 'all'),
  }
}
