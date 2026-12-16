// Data access for accounts and people (02 §4). DTOs only (G2).
import 'server-only'
import { and, asc, count, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm'
import { db, type Tx } from '@/lib/db'
import {
  accounts,
  people,
  type AccountStatus,
  type AccountType,
  type DecisionRole,
} from '@/db/schema'
import { likePattern, offsetFor, PAGE_SIZE, paged, type Paged } from '@/lib/list'
import { DomainError } from '@/lib/action-result'
import type { Actor } from '@/lib/permissions'
import { diffRow, writeAudit } from './audit'
import { assertFresh, isUniqueViolation } from './guard'

export interface AccountDto {
  id: number
  name: string
  types: AccountType[]
  status: AccountStatus
  phone: string | null
  address: string | null
  province: string | null
  mapUrl: string | null
  industry: string | null
  taxId: string | null
  taxBranch: string | null
  defaultCurrency: string
  defaultPaymentTerm: string | null
  ownerUserId: string | null
  updatedAt: string // send back as expectedUpdatedAt
}

export interface PersonDto {
  id: number
  accountId: number
  name: string
  position: string | null
  department: string | null
  email: string | null
  phone: string | null
  mobile: string | null
  lineId: string | null
  isPrimary: boolean
  decisionRole: DecisionRole | null
}

function toAccountDto(row: typeof accounts.$inferSelect): AccountDto {
  return {
    id: row.id,
    name: row.name,
    types: row.types,
    status: row.status,
    phone: row.phone,
    address: row.address,
    province: row.province,
    mapUrl: row.mapUrl,
    industry: row.industry,
    taxId: row.taxId,
    taxBranch: row.taxBranch,
    defaultCurrency: row.defaultCurrency,
    defaultPaymentTerm: row.defaultPaymentTerm,
    ownerUserId: row.ownerUserId,
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPersonDto(row: typeof people.$inferSelect): PersonDto {
  return {
    id: row.id,
    accountId: row.accountId,
    name: row.name,
    position: row.position,
    department: row.department,
    email: row.email,
    phone: row.phone,
    mobile: row.mobile,
    lineId: row.lineId,
    isPrimary: row.isPrimary,
    decisionRole: row.decisionRole,
  }
}

/** One row of the Accounts list (07-api §3.4). */
export interface AccountRow {
  id: number
  name: string
  types: AccountType[]
  status: AccountStatus
  province: string | null
  ownerName: string | null
  peopleCount: number
  openProjects: number
  /** Days since the last completed meeting; null = never visited. */
  lastVisitDays: number | null
}

export interface AccountFilters {
  q?: string
  type?: AccountType
  status?: AccountStatus
  /** Has open projects (yes) or none (no). */
  open?: 'yes' | 'no'
  province?: string
  /** No completed meeting in this many days (includes never), or never. */
  lastVisit?: '30' | '60' | '90' | 'never'
  /** Owner user id; undefined = everyone (Accounts opens on Everyone). */
  ownerId?: string
  page?: number
  /** Rows per page: 25, or more after "Show 25 more" on phone. */
  size?: number
}

// Correlated subqueries name the outer table in full: drizzle prints a bare
// column ("id") in a select list, which the subquery would bind to its own table.
const OPEN_PROJECTS = sql<number>`(SELECT count(*)::int FROM project pr WHERE pr.account_id = "account"."id" AND pr.status = 'open')`
const LAST_VISIT = sql<number | null>`(SELECT (CURRENT_DATE - max(m.meeting_date))::int FROM meeting m WHERE m.account_id = "account"."id" AND m.status = 'completed')`

export async function listAccounts(f: AccountFilters = {}): Promise<Paged<AccountRow> & { provinceOptions: string[] }> {
  const page = f.page ?? 1
  const size = f.size ?? PAGE_SIZE
  const conditions: SQL[] = []
  if (f.q) {
    const p = likePattern(f.q)
    // 07-api §3.4: name, tax ID, province, or a person's name or phone there.
    conditions.push(
      or(
        ilike(accounts.name, p),
        ilike(accounts.taxId, p),
        ilike(accounts.province, p),
        sql`EXISTS (SELECT 1 FROM person pe WHERE pe.account_id = ${accounts.id}
              AND (pe.name ILIKE ${p} OR pe.phone ILIKE ${p} OR pe.mobile ILIKE ${p}))`,
      )!,
    )
  }
  if (f.type) conditions.push(sql`${accounts.types} @> ARRAY[${f.type}]::text[]`)
  if (f.status) conditions.push(eq(accounts.status, f.status))
  if (f.open === 'yes') conditions.push(sql`${OPEN_PROJECTS} > 0`)
  if (f.open === 'no') conditions.push(sql`${OPEN_PROJECTS} = 0`)
  if (f.province) conditions.push(eq(accounts.province, f.province))
  if (f.lastVisit === 'never') conditions.push(sql`${LAST_VISIT} IS NULL`)
  else if (f.lastVisit) conditions.push(sql`coalesce(${LAST_VISIT} > ${Number(f.lastVisit)}, true)`)
  if (f.ownerId) conditions.push(eq(accounts.ownerUserId, f.ownerId))
  const where = conditions.length ? and(...conditions) : undefined

  const [rows, total, provinces] = await Promise.all([
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        types: accounts.types,
        status: accounts.status,
        province: accounts.province,
        ownerName: sql<string | null>`(SELECT u.name FROM "user" u WHERE u.id = "account"."owner_user_id")`,
        peopleCount: sql<number>`(SELECT count(*)::int FROM person pe WHERE pe.account_id = "account"."id")`,
        openProjects: OPEN_PROJECTS,
        lastVisitDays: LAST_VISIT,
      })
      .from(accounts)
      .where(where)
      .orderBy(asc(accounts.name))
      .limit(size)
      .offset(offsetFor(page, size)),
    db.select({ n: count() }).from(accounts).where(where),
    db
      .selectDistinct({ p: accounts.province })
      .from(accounts)
      .where(sql`${accounts.province} IS NOT NULL AND ${accounts.province} <> ''`)
      .orderBy(asc(accounts.province)),
  ])
  return {
    ...paged(rows as AccountRow[], total[0].n, page, size),
    provinceOptions: provinces.map((r) => r.p as string),
  }
}

export async function getAccount(id: number): Promise<AccountDto | null> {
  const rows = await db.select().from(accounts).where(eq(accounts.id, id)).limit(1)
  return rows[0] ? toAccountDto(rows[0]) : null
}

export async function listPeople(accountId: number): Promise<PersonDto[]> {
  const rows = await db
    .select()
    .from(people)
    .where(eq(people.accountId, accountId))
    .orderBy(asc(people.name))
  return rows.map(toPersonDto)
}

export interface AccountInput {
  name: string
  types?: AccountType[]
  status?: AccountStatus
  phone?: string | null
  address?: string | null
  province?: string | null
  mapUrl?: string | null
  industry?: string | null
  taxId?: string | null
  taxBranch?: string | null
  defaultCurrency?: string
  defaultPaymentTerm?: string | null
  /** createAccount only: the first contact, made the main one (07-api §4.2). */
  firstContact?: { name: string; position?: string | null; phone?: string | null } | null
}

const DUPLICATE = () =>
  new DomainError('CONFLICT', 'This account already exists', { name: 'This account already exists' })

/** Columns for an insert: everything, with the 07-api defaults. */
function accountValues(input: AccountInput) {
  return {
    name: input.name,
    types: input.types?.length ? input.types : (['client'] as AccountType[]),
    status: input.status ?? 'active',
    phone: input.phone ?? null,
    address: input.address ?? null,
    province: input.province ?? null,
    mapUrl: input.mapUrl ?? null,
    industry: input.industry ?? null,
    taxId: input.taxId ?? null,
    taxBranch: input.taxBranch ?? null,
    defaultCurrency: input.defaultCurrency ?? 'THB',
    defaultPaymentTerm: input.defaultPaymentTerm ?? null,
  }
}

/** Columns for an update: only what the form sent, so Edit never resets types or status. */
function accountChanges(input: AccountInput) {
  const all = accountValues(input)
  return Object.fromEntries(
    (Object.keys(all) as (keyof typeof all)[])
      .filter((k) => input[k] !== undefined)
      .map((k) => [k, all[k]]),
  ) as Partial<typeof all>
}

/** Insert inside a caller's transaction (also used by inline create in Flow B). */
export async function insertAccount(tx: Tx, actor: Actor, input: AccountInput): Promise<number> {
  const [dup] = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(sql`lower(${accounts.name}) = lower(${input.name})`)
    .limit(1)
  if (dup) throw DUPLICATE()
  try {
    const [row] = await tx
      .insert(accounts)
      .values({
        ...accountValues(input),
        ownerUserId: actor.userId,
        createdById: actor.userId,
        updatedById: actor.userId,
      })
      .returning({ id: accounts.id })
    await writeAudit(tx, { table: 'account', rowId: row.id, action: 'insert', by: actor.userId, changes: { name: input.name } })
    if (input.firstContact?.name) {
      await insertPerson(tx, actor, { accountId: row.id, ...input.firstContact, isPrimary: true })
    }
    return row.id
  } catch (e) {
    if (isUniqueViolation(e, 'account_name_ci')) throw DUPLICATE()
    throw e
  }
}

/** Anyone may create an account (07-api §2). */
export async function createAccount(actor: Actor, input: AccountInput): Promise<number> {
  return db.transaction((tx) => insertAccount(tx, actor, input))
}

/** Anyone may edit an account; every change is audited. */
export async function updateAccount(
  actor: Actor,
  id: number,
  input: AccountInput & { expectedUpdatedAt?: string | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(accounts).where(eq(accounts.id, id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    assertFresh(before.updatedAt, input.expectedUpdatedAt)
    const [dup] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(sql`lower(${accounts.name}) = lower(${input.name})`, ne(accounts.id, id)))
      .limit(1)
    if (dup) throw DUPLICATE()
    const next = accountChanges(input)
    const changes = diffRow(before, next)
    if (!changes) return
    await tx
      .update(accounts)
      .set({ ...next, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(accounts.id, id))
    await writeAudit(tx, { table: 'account', rowId: id, action: 'update', by: actor.userId, changes })
  })
}

export async function getPerson(id: number): Promise<PersonDto | null> {
  const rows = await db.select().from(people).where(eq(people.id, id)).limit(1)
  return rows[0] ? toPersonDto(rows[0]) : null
}

export interface PersonInput {
  name: string
  position?: string | null
  department?: string | null
  email?: string | null
  phone?: string | null
  mobile?: string | null
  lineId?: string | null
  isPrimary?: boolean
  decisionRole?: DecisionRole | null
}

function personValues(input: PersonInput) {
  return {
    name: input.name,
    position: input.position ?? null,
    department: input.department ?? null,
    email: input.email ?? null,
    phone: input.phone ?? null,
    mobile: input.mobile ?? null,
    lineId: input.lineId ?? null,
    isPrimary: input.isPrimary ?? false,
    decisionRole: input.decisionRole ?? null,
  }
}

/** Anyone may edit a contact; audited. */
export async function updatePerson(actor: Actor, id: number, input: PersonInput): Promise<void> {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(people).where(eq(people.id, id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    // Only what the form sent: the dialog asks for name, position, phone and
    // email, so department, mobile and Line ID are kept as they are.
    const all = personValues(input)
    const next = Object.fromEntries(
      (Object.keys(all) as (keyof typeof all)[]).filter((k) => input[k] !== undefined).map((k) => [k, all[k]]),
    ) as Partial<typeof all>
    const changes = diffRow(before, next)
    if (!changes) return
    if (next.isPrimary) await clearPrimary(tx, before.accountId, id)
    await tx
      .update(people)
      .set({ ...next, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(people.id, id))
    await writeAudit(tx, { table: 'person', rowId: id, action: 'update', by: actor.userId, changes })
  })
}

/** One main contact per account: making someone main unsets the others. */
async function clearPrimary(tx: Tx, accountId: number, exceptId?: number) {
  await tx
    .update(people)
    .set({ isPrimary: false })
    .where(and(eq(people.accountId, accountId), eq(people.isPrimary, true), exceptId ? ne(people.id, exceptId) : undefined))
}

/** Insert a contact inside a caller's transaction; audited. */
export async function insertPerson(tx: Tx, actor: Actor, input: PersonInput & { accountId: number }): Promise<number> {
  if (input.isPrimary) await clearPrimary(tx, input.accountId)
  const [row] = await tx
    .insert(people)
    .values({
      accountId: input.accountId,
      ...personValues(input),
      createdById: actor.userId,
      updatedById: actor.userId,
    })
    .returning({ id: people.id })
  await writeAudit(tx, {
    table: 'person',
    rowId: row.id,
    action: 'insert',
    by: actor.userId,
    changes: { name: input.name, account_id: input.accountId },
  })
  return row.id
}

/** Anyone may add a contact to an account (07-api §4.2). */
export async function createPerson(actor: Actor, input: PersonInput & { accountId: number }): Promise<number> {
  return db.transaction(async (tx) => {
    const [acc] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, input.accountId)).limit(1)
    if (!acc) throw new DomainError('NOT_FOUND')
    return insertPerson(tx, actor, input)
  })
}
