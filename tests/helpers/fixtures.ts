// Small fixture builders for DB tests. Everything goes through `db` so the
// production data layer sees it (see helpers/db.ts).
import { eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { accounts, company, picklists, projects, tasks, users } from '@/db/schema'
import type { Actor } from '@/lib/permissions'

export const REP: Actor = { userId: 'u-rep', role: 'sales_engineer' }
export const OTHER: Actor = { userId: 'u-other', role: 'sales_engineer' }
export const MANAGER: Actor = { userId: 'u-boss', role: 'sales_manager' }

export async function seedBasics(): Promise<void> {
  await db.insert(company).values({
    id: 1,
    nameTh: 'บริษัท ทดสอบ',
    nameEn: 'Test Co.',
    addressTh: '-',
    addressEn: '-',
    phone: '-',
    quotationNumberNext: 69055,
  })
  for (const a of [REP, OTHER, MANAGER]) {
    await db.insert(users).values({
      id: a.userId,
      name: a.userId,
      email: `${a.userId}@example.com`,
      role: a.role as 'sales_engineer',
      emailVerified: true,
    })
  }
}

let seq = 0
export async function makeAccount(name?: string): Promise<number> {
  seq += 1
  const [a] = await db
    .insert(accounts)
    .values({ name: name ?? `Account ${seq}`, defaultCurrency: 'THB', ownerUserId: REP.userId })
    .returning({ id: accounts.id })
  return a.id
}

export async function makeProject(
  owner: Actor,
  overrides: Partial<typeof projects.$inferInsert> = {},
): Promise<{ projectId: number; accountId: number }> {
  seq += 1
  const accountId = overrides.accountId ?? (await makeAccount())
  const [p] = await db
    .insert(projects)
    .values({
      projectNo: `PRJ-2569-${String(seq).padStart(4, '0')}`,
      name: `Project ${seq}`,
      accountId,
      type: 'equipment',
      ownerUserId: owner.userId,
      ...overrides,
    })
    .returning({ id: projects.id })
  return { projectId: p.id, accountId }
}

export async function makeTask(
  assignee: Actor,
  creator: Actor,
  overrides: Partial<typeof tasks.$inferInsert> = {},
): Promise<number> {
  const [t] = await db
    .insert(tasks)
    .values({
      title: 'Call back',
      dueDate: '2026-12-08',
      assigneeUserId: assignee.userId,
      createdById: creator.userId,
      updatedById: creator.userId,
      ...overrides,
    })
    .returning({ id: tasks.id })
  return t.id
}

export async function makePicklist(kind: 'task_type' | 'visit_type' | 'document_type', code: string): Promise<number> {
  const [p] = await db.insert(picklists).values({ kind, code, label: code }).returning({ id: picklists.id })
  return p.id
}

export async function auditRows(table: string, rowId: number | string) {
  const r = await db.execute<{ action: string; changes: Record<string, unknown> | null; changed_by_id: string }>(
    sql`SELECT action, changes, changed_by_id FROM audit_log WHERE table_name = ${table} AND row_id = ${String(rowId)} ORDER BY id`,
  )
  return r.rows
}

export async function taskById(id: number) {
  const [t] = await db.select().from(tasks).where(eq(tasks.id, id))
  return t
}
