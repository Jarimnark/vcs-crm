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

export interface AccountFilters {
  q?: string
  type?: AccountType
  status?: AccountStatus
  page?: number
  /** Rows per page: 25, or more after "Show 25 more" on phone. */
  size?: number
}

export async function listAccounts(f: AccountFilters = {}): Promise<Paged<AccountDto>> {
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
  const where = conditions.length ? and(...conditions) : undefined

  const rows = await db
    .select()
    .from(accounts)
    .where(where)
    .orderBy(asc(accounts.name))
    .limit(size)
    .offset(offsetFor(page, size))
  const total = await db.select({ n: count() }).from(accounts).where(where)
  return paged(rows.map(toAccountDto), total[0].n, page, size)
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
  defaultPaymentTerm?: string | null
}

const DUPLICATE = () =>
  new DomainError('CONFLICT', 'This account already exists', { name: 'This account already exists' })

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
    defaultPaymentTerm: input.defaultPaymentTerm ?? null,
  }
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
    const next = accountValues(input)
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
    const next = personValues(input)
    const changes = diffRow(before, next)
    if (!changes) return
    await tx
      .update(people)
      .set({ ...next, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(people.id, id))
    await writeAudit(tx, { table: 'person', rowId: id, action: 'update', by: actor.userId, changes })
  })
}

export async function createPerson(actor: Actor, input: PersonInput & { accountId: number }): Promise<number> {
  return db.transaction(async (tx) => {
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
  })
}
