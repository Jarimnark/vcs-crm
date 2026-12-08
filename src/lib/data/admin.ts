// Data access for the admin screens (docs/03 §7.2): picklists, company
// settings (including the quotation counter, ADR-0047), note snippets,
// users. Managers only (07-api §2); every write is audited.
import 'server-only'
import { and, asc, eq, ne, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  authAccounts,
  company,
  sessions,
  noteSnippets,
  picklists,
  users,
  type PicklistKind,
  type SnippetCategory,
  type UserRole,
} from '@/db/schema'
import { setNextQuotationNumber } from '@/lib/quotations/numbering'
import { DomainError } from '@/lib/action-result'
import { isManagerRole, type Actor } from '@/lib/permissions'
import { hashPassword, temporaryPassword } from '@/lib/password'
import { diffRow, writeAudit } from './audit'

function requireManager(actor: Actor): void {
  if (!isManagerRole(actor.role)) throw new DomainError('FORBIDDEN_ACTION', 'Managers only.')
}

export const PICKLIST_KINDS = [
  'incoterm',
  'unit',
  'country',
  'document_type',
  'task_type',
  'lead_source',
  'visit_type',
] as const satisfies readonly PicklistKind[]

export interface PicklistItemDto {
  id: number
  kind: PicklistKind
  code: string
  label: string
  sortOrder: number
  isActive: boolean
}

export async function listPicklist(kind: PicklistKind): Promise<PicklistItemDto[]> {
  return db
    .select()
    .from(picklists)
    .where(eq(picklists.kind, kind))
    .orderBy(asc(picklists.sortOrder), asc(picklists.label))
}

export async function addPicklistItem(
  actor: Actor,
  kind: PicklistKind,
  code: string,
  label: string,
): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [max] = await tx
      .select({ n: sql<number>`coalesce(max(${picklists.sortOrder}), -1)::int` })
      .from(picklists)
      .where(eq(picklists.kind, kind))
    const rows = await tx
      .insert(picklists)
      .values({ kind, code, label, sortOrder: max.n + 1 })
      .onConflictDoNothing()
      .returning({ id: picklists.id })
    if (!rows[0]) throw new DomainError('CONFLICT', 'This value already exists', { label: 'This value already exists' })
    await writeAudit(tx, { table: 'picklist', rowId: rows[0].id, action: 'insert', by: actor.userId, changes: { kind, code, label } })
  })
}

/** Retire, never delete: old records still render (07-api §4.8). */
export async function setPicklistItemActive(actor: Actor, id: number, isActive: boolean): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(picklists).where(eq(picklists.id, id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    if (before.isActive === isActive) return
    await tx.update(picklists).set({ isActive }).where(eq(picklists.id, id))
    await writeAudit(tx, { table: 'picklist', rowId: id, action: 'update', by: actor.userId, changes: { is_active: [before.isActive, isActive] } })
  })
}

export interface CompanyDto {
  nameTh: string
  nameEn: string
  addressTh: string
  addressEn: string
  phone: string
  taxId: string | null
  quotationFooterTextTh: string | null
  quotationFooterTextEn: string | null
  quotationTermsText: string | null
  defaultVatRate: string
  quotationNumberPrefix: string
  quotationNumberNext: number
  dateFormat: string
  marginWarnPct: string
}

export async function getCompany(): Promise<CompanyDto | null> {
  const rows = await db.select().from(company).limit(1)
  if (!rows[0]) return null
  const r = rows[0]
  return {
    nameTh: r.nameTh,
    nameEn: r.nameEn,
    addressTh: r.addressTh,
    addressEn: r.addressEn,
    phone: r.phone,
    taxId: r.taxId,
    quotationFooterTextTh: r.quotationFooterTextTh,
    quotationFooterTextEn: r.quotationFooterTextEn,
    quotationTermsText: r.quotationTermsText,
    defaultVatRate: r.defaultVatRate,
    quotationNumberPrefix: r.quotationNumberPrefix,
    quotationNumberNext: r.quotationNumberNext,
    dateFormat: r.dateFormat,
    marginWarnPct: r.marginWarnPct,
  }
}

export async function updateCompany(
  actor: Actor,
  input: Omit<CompanyDto, 'quotationNumberNext' | 'quotationNumberPrefix' | 'marginWarnPct'> & {
    marginWarnPct?: string
  },
): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(company).where(eq(company.id, 1)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    const changes = diffRow(before, input)
    if (!changes) return
    await tx
      .update(company)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(company.id, 1))
    await writeAudit(tx, { table: 'company', rowId: 1, action: 'update', by: actor.userId, changes })
  })
}

/**
 * ADR-0047: the "next quotation number" admin control — forward-only. The
 * "700XX next year" case is one edit here each January.
 */
export async function updateNextQuotationNumber(actor: Actor, next: number): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [before] = await tx.select({ n: company.quotationNumberNext }).from(company).where(eq(company.id, 1))
    await setNextQuotationNumber(tx, next)
    await writeAudit(tx, {
      table: 'company',
      rowId: 1,
      action: 'update',
      by: actor.userId,
      changes: { quotation_number_next: [before?.n ?? null, next] },
    })
  })
}

export interface NoteSnippetDto {
  id: number
  title: string
  category: SnippetCategory
  body: string
  isActive: boolean
}

export async function listNoteSnippets(): Promise<NoteSnippetDto[]> {
  const rows = await db.select().from(noteSnippets).orderBy(asc(noteSnippets.title))
  return rows.map(({ id, title, category, body, isActive }) => ({
    id,
    title,
    category,
    body,
    isActive,
  }))
}

export async function addNoteSnippet(
  actor: Actor,
  title: string,
  category: SnippetCategory,
  body: string,
): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(noteSnippets).values({ title, category, body }).returning({ id: noteSnippets.id })
    await writeAudit(tx, { table: 'note_snippet', rowId: row.id, action: 'insert', by: actor.userId, changes: { title, category } })
  })
}

export interface UserDto {
  id: string
  name: string
  email: string
  role: UserRole
  phoneMobile: string | null
  active: boolean
}

export async function listUsers(): Promise<UserDto[]> {
  const rows = await db.select().from(users).orderBy(asc(users.name))
  return rows.map(({ id, name, email, role, phoneMobile, active }) => ({
    id,
    name,
    email,
    role,
    phoneMobile,
    active,
  }))
}

async function updateUserField(
  actor: Actor,
  id: string,
  next: { active?: boolean; role?: UserRole },
): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(users).where(eq(users.id, id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    const changes = diffRow(before, next)
    if (!changes) return
    if (next.active === false) {
      // Deactivated users are signed out everywhere.
      await tx.delete(sessions).where(eq(sessions.userId, id))
    }
    await tx.update(users).set({ ...next, updatedAt: new Date() }).where(eq(users.id, id))
    await writeAudit(tx, { table: 'user', rowId: id, action: 'update', by: actor.userId, changes })
  })
}

export async function setUserActive(actor: Actor, id: string, active: boolean): Promise<void> {
  if (id === actor.userId && !active) {
    throw new DomainError('PRECONDITION', 'You cannot deactivate yourself.')
  }
  await updateUserField(actor, id, { active })
}

export async function setUserRole(actor: Actor, id: string, role: UserRole): Promise<void> {
  await updateUserField(actor, id, { role })
}

/**
 * Manager-only password reset (07-api §4.8, replaces email reset N5). Sets a
 * temporary password, signs the user out everywhere and flags the account so
 * the user picks a new password at next sign-in. The password is returned
 * once and never stored in clear or logged.
 */
export async function resetUserPassword(actor: Actor, userId: string): Promise<{ temporaryPassword: string }> {
  requireManager(actor)
  const password = temporaryPassword()
  const hashed = await hashPassword(password)
  await db.transaction(async (tx) => {
    const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
    if (!u) throw new DomainError('NOT_FOUND')
    const updated = await tx
      .update(authAccounts)
      .set({ password: hashed, updatedAt: new Date() })
      .where(and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, 'credential')))
      .returning({ id: authAccounts.id })
    if (!updated.length) throw new DomainError('PRECONDITION', 'This user has no password sign-in.')
    await tx.update(users).set({ mustChangePassword: true, updatedAt: new Date() }).where(eq(users.id, userId))
    await tx.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.userId, actor.userId)))
    await writeAudit(tx, { table: 'user', rowId: userId, action: 'update', by: actor.userId, changes: { password: 'reset' } })
  })
  return { temporaryPassword: password }
}
