// The account record page read (07-api §3.5): header, stats, people,
// projects, documents (the account's own and its projects', ADR-0056).
// Open tasks and meetings already have their own reads.
import 'server-only'
import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { projects, users } from '@/db/schema'
import { canEditAccount, type Actor } from '@/lib/permissions'
import { getAccount, listPeople, type AccountDto, type PersonDto } from './accounts'
import { listDocuments, type DocumentRow } from './documents'

export interface AccountProjectRow {
  id: number
  projectNo: string
  name: string
  type: string
  progress: number
  status: string
  expectedAmount: string | null
  currency: string
  ownerName: string
}

export interface AccountOverview {
  account: AccountDto & { ownerName: string | null }
  canEdit: boolean
  stats: {
    openProjects: number
    /** Per currency, never summed across currencies. */
    weightedPipeline: { currency: string; amount: string }[]
    /** Days since the last completed meeting; null = never. */
    lastVisitDays: number | null
  }
  people: PersonDto[]
  projects: AccountProjectRow[]
  documents: DocumentRow[]
}

export async function getAccountOverview(id: number, actor: Actor): Promise<AccountOverview | null> {
  const account = await getAccount(id)
  if (!account) return null
  const [owner] = account.ownerUserId
    ? await db.select({ name: users.name }).from(users).where(eq(users.id, account.ownerUserId))
    : []

  const [people, projectRows, documents, pipeline, lastVisit] = await Promise.all([
    listPeople(id),
    db
      .select({
        id: projects.id,
        projectNo: projects.projectNo,
        name: projects.name,
        type: projects.type,
        progress: projects.progress,
        status: projects.status,
        expectedAmount: projects.expectedAmount,
        currency: projects.currency,
        ownerName: users.name,
      })
      .from(projects)
      .innerJoin(users, eq(projects.ownerUserId, users.id))
      .where(eq(projects.accountId, id))
      .orderBy(sql`${projects.status} = 'open' DESC`, desc(projects.updatedAt)),
    listDocuments(actor, { accountId: id }),
    db
      .select({
        currency: projects.currency,
        amount: sql<string>`sum(coalesce(${projects.quotedValue}, ${projects.expectedAmount}, 0) * ${projects.progress} / 100)::numeric(15,2)::text`,
      })
      .from(projects)
      .where(and(eq(projects.accountId, id), eq(projects.status, 'open')))
      .groupBy(projects.currency),
    db.execute<{ days: number | null }>(sql`
      SELECT (CURRENT_DATE - max(meeting_date))::int AS days
      FROM meeting WHERE account_id = ${id} AND status = 'completed'`),
  ])

  return {
    account: { ...account, ownerName: owner?.name ?? null },
    canEdit: canEditAccount(),
    stats: {
      openProjects: projectRows.filter((p) => p.status === 'open').length,
      weightedPipeline: pipeline.filter((p) => Number(p.amount) > 0),
      lastVisitDays: lastVisit.rows[0]?.days ?? null,
    },
    people,
    projects: projectRows,
    documents,
  }
}

