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
import { randomUUID } from 'node:crypto'
import { diffRow, writeAudit } from './audit'
import { formatProjectNumber } from '@/lib/projects/numbering'
import { todayIso } from '@/lib/format/date'

/** What allocateProjectNumber will hand out next: a new Bangkok year restarts at 1 (BUG-15). */
function nextProjectNumber(prefix: string, counterYear: number | null, next: number): string {
  const year = Number(todayIso().slice(0, 4))
  return formatProjectNumber(prefix, year, counterYear === year ? next : 1)
}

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
    const [dup] = await tx
      .select({ id: picklists.id })
      .from(picklists)
      .where(and(eq(picklists.kind, kind), sql`lower(${picklists.label}) = lower(${label})`))
      .limit(1)
    if (dup) throw new DomainError('CONFLICT', 'This value already exists', { label: 'This value already exists' })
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

/** `code` derived from the label (07-api §4.8): lower-case words joined by _. */
export function picklistCode(label: string): string {
  const c = label
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)
  return c || 'value'
}

export async function renamePicklistItem(actor: Actor, id: number, label: string): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(picklists).where(eq(picklists.id, id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    if (before.label === label) return
    const [dup] = await tx
      .select({ id: picklists.id })
      .from(picklists)
      .where(and(eq(picklists.kind, before.kind), sql`lower(${picklists.label}) = lower(${label})`, ne(picklists.id, id)))
      .limit(1)
    if (dup) throw new DomainError('CONFLICT', 'This value already exists', { label: 'This value already exists' })
    // The code stays: records and code paths refer to it.
    await tx.update(picklists).set({ label }).where(eq(picklists.id, id))
    await writeAudit(tx, { table: 'picklist', rowId: id, action: 'update', by: actor.userId, changes: { label: [before.label, label] } })
  })
}

/** Move one value up or down within its kind. */
export async function movePicklistItem(actor: Actor, id: number, direction: 'up' | 'down'): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [item] = await tx.select().from(picklists).where(eq(picklists.id, id)).for('update')
    if (!item) throw new DomainError('NOT_FOUND')
    const list = await tx
      .select({ id: picklists.id })
      .from(picklists)
      .where(eq(picklists.kind, item.kind))
      .orderBy(asc(picklists.sortOrder), asc(picklists.label))
      .for('update')
    const i = list.findIndex((r) => r.id === id)
    const j = direction === 'up' ? i - 1 : i + 1
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    // Renumber the whole kind 0..n so ties never come back.
    for (const [n, r] of list.entries()) {
      await tx.update(picklists).set({ sortOrder: n }).where(eq(picklists.id, r.id))
    }
    await writeAudit(tx, { table: 'picklist', rowId: id, action: 'update', by: actor.userId, changes: { sort_order: [i, j] } })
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
  /** Read-only here (07-api §4.8): the next project number, e.g. PRJ-2569-0017. */
  projectNumberNext: string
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
    projectNumberNext: nextProjectNumber(r.projectNumberPrefix, r.projectNumberYear, r.projectNumberNext),
  }
}

export async function updateCompany(
  actor: Actor,
  input: Omit<CompanyDto, 'quotationNumberNext' | 'quotationNumberPrefix' | 'marginWarnPct' | 'projectNumberNext'> & {
    marginWarnPct?: string
  },
): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(company).where(eq(company.id, 1)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    // numeric(5,2) reads back as "7.00"; the form sends "7". Same scale both
    // sides, or every save audits a change that isn't one (BUG-16).
    const scaled = (v: string | undefined) => (v != null && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v).toFixed(2) : v)
    input = { ...input, defaultVatRate: scaled(input.defaultVatRate)!, marginWarnPct: scaled(input.marginWarnPct) }
    if (input.marginWarnPct === undefined) delete input.marginWarnPct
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

/** Add (no id) or edit a note snippet (07-api §4.8 saveSnippet). */
export async function saveNoteSnippet(
  actor: Actor,
  input: { id?: number | null; title: string; category: SnippetCategory; body: string },
): Promise<number> {
  requireManager(actor)
  return db.transaction(async (tx) => {
    if (input.id == null) {
      const [row] = await tx
        .insert(noteSnippets)
        .values({ title: input.title, category: input.category, body: input.body })
        .returning({ id: noteSnippets.id })
      await writeAudit(tx, { table: 'note_snippet', rowId: row.id, action: 'insert', by: actor.userId, changes: { title: input.title, category: input.category } })
      return row.id
    }
    const [before] = await tx.select().from(noteSnippets).where(eq(noteSnippets.id, input.id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    const next = { title: input.title, category: input.category, body: input.body }
    const changes = diffRow(before, next)
    if (changes) {
      await tx.update(noteSnippets).set({ ...next, updatedAt: new Date() }).where(eq(noteSnippets.id, input.id))
      await writeAudit(tx, { table: 'note_snippet', rowId: input.id, action: 'update', by: actor.userId, changes })
    }
    return input.id
  })
}

export async function addNoteSnippet(actor: Actor, title: string, category: SnippetCategory, body: string): Promise<void> {
  await saveNoteSnippet(actor, { title, category, body })
}

/** Retire (or bring back) a snippet; never deleted. */
export async function setNoteSnippetActive(actor: Actor, id: number, isActive: boolean): Promise<void> {
  requireManager(actor)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(noteSnippets).where(eq(noteSnippets.id, id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    if (before.isActive === isActive) return
    await tx.update(noteSnippets).set({ isActive, updatedAt: new Date() }).where(eq(noteSnippets.id, id))
    await writeAudit(tx, { table: 'note_snippet', rowId: id, action: 'update', by: actor.userId, changes: { is_active: [before.isActive, isActive] } })
  })
}

export interface UserDto {
  id: string
  name: string
  email: string
  role: UserRole
  phoneMobile: string | null
  active: boolean
  /** Signed in with a temporary password and not changed it yet. */
  mustChangePassword: boolean
}

export async function listUsers(): Promise<UserDto[]> {
  const rows = await db.select().from(users).orderBy(asc(users.name))
  return rows.map(({ id, name, email, role, phoneMobile, active, mustChangePassword }) => ({
    id,
    name,
    email,
    role,
    phoneMobile,
    active,
    mustChangePassword,
  }))
}

export interface UserInput {
  name: string
  email: string
  role: UserRole
  phoneMobile?: string | null
}

const EMAIL_TAKEN = () => new DomainError('CONFLICT', 'This email already has a user', { email: 'This email already has a user' })

/**
 * Add a user (07-api §4.8 inviteUser). No email in Phase 1: the first
 * password is returned once for the manager to share, and the user must
 * change it at first sign-in. Never stored in clear or logged.
 */
export async function createUser(actor: Actor, input: UserInput): Promise<{ id: string; temporaryPassword: string }> {
  requireManager(actor)
  const email = input.email.trim().toLowerCase()
  const password = temporaryPassword()
  const hashed = await hashPassword(password)
  const id = randomUUID()
  await db.transaction(async (tx) => {
    const [dup] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1)
    if (dup) throw EMAIL_TAKEN()
    await tx.insert(users).values({
      id,
      name: input.name,
      email,
      emailVerified: true,
      role: input.role,
      phoneMobile: input.phoneMobile ?? null,
      mustChangePassword: true,
    })
    await tx.insert(authAccounts).values({ id: randomUUID(), accountId: id, providerId: 'credential', userId: id, password: hashed })
    await writeAudit(tx, { table: 'user', rowId: id, action: 'insert', by: actor.userId, changes: { name: input.name, email, role: input.role } })
  })
  return { id, temporaryPassword: password }
}

/** Edit a user's name, email, role and mobile (07-api §4.8 updateUser). */
export async function updateUser(actor: Actor, id: string, input: UserInput): Promise<void> {
  requireManager(actor)
  const email = input.email.trim().toLowerCase()
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(users).where(eq(users.id, id)).for('update')
    if (!before) throw new DomainError('NOT_FOUND')
    const [dup] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(sql`lower(${users.email}) = ${email}`, ne(users.id, id)))
      .limit(1)
    if (dup) throw EMAIL_TAKEN()
    if (id === actor.userId && !isManagerRole(input.role)) {
      throw new DomainError('PRECONDITION', 'You cannot take away your own manager role.', { role: 'Ask another manager to change your role' })
    }
    const next = { name: input.name, email, role: input.role, phoneMobile: input.phoneMobile ?? null }
    const changes = diffRow(before, next)
    if (!changes) return
    await tx.update(users).set({ ...next, updatedAt: new Date() }).where(eq(users.id, id))
    await writeAudit(tx, { table: 'user', rowId: id, action: 'update', by: actor.userId, changes })
  })
}

/**
 * The signed-in user picks a new password (forced after a reset). Clears the
 * flag. Other sessions of this user are signed out.
 */
export async function changeOwnPassword(actor: Actor, password: string, keepSessionToken?: string | null): Promise<void> {
  const hashed = await hashPassword(password)
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(authAccounts)
      .set({ password: hashed, updatedAt: new Date() })
      .where(and(eq(authAccounts.userId, actor.userId), eq(authAccounts.providerId, 'credential')))
      .returning({ id: authAccounts.id })
    if (!updated.length) throw new DomainError('PRECONDITION', 'This user has no password sign-in.')
    await tx.update(users).set({ mustChangePassword: false, updatedAt: new Date() }).where(eq(users.id, actor.userId))
    if (keepSessionToken) {
      await tx.delete(sessions).where(and(eq(sessions.userId, actor.userId), ne(sessions.token, keepSessionToken)))
    }
    await writeAudit(tx, { table: 'user', rowId: actor.userId, action: 'update', by: actor.userId, changes: { password: 'changed' } })
  })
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
