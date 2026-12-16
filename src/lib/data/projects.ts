// Data access for projects (02 §5). Progress and status are independent
// (ADR-0028) and both are set BY HAND (ADR-0046 B7/B10). Every change writes
// project_history, including backwards moves. Progress freezes on loss.
// Progress displays as plain percentages — no labels (ADR-0046 B8).
import 'server-only'
import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm'
import { db, type Tx } from '@/lib/db'
import {
  accounts,
  people,
  picklists,
  projectHistory,
  projects,
  PROGRESS_STEPS,
  purchaseOrders,
  quotations,
  tasks,
  users,
  type ProjectStatus,
  type ProjectType,
} from '@/db/schema'
import { likePattern, offsetFor, PAGE_SIZE, paged, type Paged } from '@/lib/list'
import { formatDue } from '@/lib/format/date'
import { allocateProjectNumber } from '@/lib/projects/numbering'
import { progressDefinition } from '@/lib/projects/labels'
import { bangkokToday, bangkokWeekBounds, type MyTaskRow } from './tasks'
import { DomainError } from '@/lib/action-result'
import { todayIso } from '@/lib/format/date'
import { canEditProject, canEditTask, editableBy, isManagerRole, type Actor } from '@/lib/permissions'
import { insertAccount } from './accounts'
import { listDocuments, type DocumentRow } from './documents'
import { diffRow, writeAudit } from './audit'
import { scheduleFollowup } from './followups'
import { assertFresh, explainMiss } from './guard'
import { resolveOwner, type OwnerParam } from './scope'

export { PROGRESS_STEPS }

export { progressDefinition }

export interface ProjectDto {
  id: number
  projectNo: string
  accountId: number
  accountName: string
  name: string
  type: ProjectType
  progress: number
  status: ProjectStatus
  lostReason: string | null
  competitor: string | null
  expectedAmount: string | null
  wonAmount: string | null
  quotedValue: string | null
  currency: string
  expectedCloseDate: string | null
  ownerUserId: string
  ownerName: string
  followupIntervalDays: number | null
  followupPaused: boolean
  parentProjectId: number | null
}

const projectSelection = {
  id: projects.id,
  projectNo: projects.projectNo,
  accountId: projects.accountId,
  accountName: accounts.name,
  name: projects.name,
  type: projects.type,
  progress: projects.progress,
  status: projects.status,
  lostReason: projects.lostReason,
  competitor: projects.competitor,
  expectedAmount: projects.expectedAmount,
  wonAmount: projects.wonAmount,
  quotedValue: projects.quotedValue,
  currency: projects.currency,
  expectedCloseDate: projects.expectedCloseDate,
  ownerUserId: projects.ownerUserId,
  ownerName: sql<string>`(SELECT u.name FROM "user" u WHERE u.id = "project"."owner_user_id")`, // outer table named in full (see accounts.ts)
  followupIntervalDays: projects.followupIntervalDays,
  followupPaused: projects.followupPaused,
  parentProjectId: projects.parentProjectId,
}

export interface ProjectFilters {
  q?: string
  status?: ProjectStatus
  type?: ProjectType
  owner?: OwnerParam
  page?: number
  /** Rows per page: 25, or more after "Show 25 more" on phone. */
  size?: number
}

export type ProjectStatusCounts = Record<ProjectStatus | 'all', number>

export async function listProjects(
  actor: Actor,
  f: ProjectFilters = {},
): Promise<Paged<ProjectDto> & { counts: ProjectStatusCounts }> {
  const page = f.page ?? 1
  const size = f.size ?? PAGE_SIZE
  const conditions: SQL[] = []
  const ownerId = resolveOwner(actor, f.owner)
  if (ownerId) conditions.push(eq(projects.ownerUserId, ownerId))
  if (f.q) {
    const p = likePattern(f.q)
    conditions.push(
      or(
        ilike(projects.name, p),
        ilike(projects.projectNo, p),
        ilike(accounts.name, p),
        sql`EXISTS (SELECT 1 FROM quotation q WHERE q.project_id = ${projects.id} AND q.quotation_no ILIKE ${p})`,
      )!,
    )
  }
  if (f.type) conditions.push(eq(projects.type, f.type))
  // Counts per status (phone chips, 3.1) use every filter but status.
  const base = conditions.length ? and(...conditions) : undefined
  if (f.status) conditions.push(eq(projects.status, f.status))
  const where = conditions.length ? and(...conditions) : undefined

  const rows = await db
    .select(projectSelection)
    .from(projects)
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .where(where)
    .orderBy(desc(projects.updatedAt))
    .limit(size)
    .offset(offsetFor(page, size))
  const [c] = await db
    .select({
      open: sql<number>`count(*) FILTER (WHERE ${projects.status} = 'open')::int`,
      won: sql<number>`count(*) FILTER (WHERE ${projects.status} = 'won')::int`,
      lost: sql<number>`count(*) FILTER (WHERE ${projects.status} = 'lost')::int`,
      all: sql<number>`count(*)::int`,
    })
    .from(projects)
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .where(base)
  return { ...paged(rows, f.status ? c[f.status] : c.all, page, size), counts: c }
}

/** Unpaged list for reports. */
export async function listAllProjects(): Promise<ProjectDto[]> {
  return db
    .select(projectSelection)
    .from(projects)
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .orderBy(desc(projects.updatedAt))
}

export async function getProject(id: number): Promise<ProjectDto | null> {
  const rows = await db
    .select(projectSelection)
    .from(projects)
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .where(eq(projects.id, id))
    .limit(1)
  return rows[0] ?? null
}

export interface NewProjectInput {
  /** Either an existing account or the name of a new one (Flow B). */
  accountId?: number | null
  newAccountName?: string | null
  name: string
  type: ProjectType
  description?: string | null
  primaryPersonId?: number | null
  expectedAmount?: string | null
  currency?: string
  expectedCloseDate?: string | null
  parentProjectId?: number | null
  /** A first contact typed in the New project dialog (design 3.3): added to the account and made the main contact. */
  contact?: { name: string; phone?: string | null } | null
}

/**
 * Create a project (07-api §4.3): optionally the account too, in the same
 * transaction; allocates project_no; progress 10; history null → 10.
 */
export async function createProject(
  actor: Actor,
  input: NewProjectInput,
): Promise<{ id: number; projectNo: string; accountId: number }> {
  return db.transaction(async (tx) => {
    let accountId = input.accountId ?? null
    if (accountId == null) {
      if (!input.newAccountName?.trim()) {
        throw new DomainError('VALIDATION', undefined, { accountId: 'Choose an account or type a new account name' })
      }
      accountId = await insertAccount(tx, actor, { name: input.newAccountName.trim() })
    }
    const [account] = await tx
      .select({ defaultCurrency: accounts.defaultCurrency })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .limit(1)
    if (!account) throw new DomainError('VALIDATION', undefined, { accountId: 'Choose an account' })

    let primaryPersonId = input.primaryPersonId ?? null
    if (input.contact?.name.trim()) {
      const [person] = await tx
        .insert(people)
        .values({
          accountId,
          name: input.contact.name.trim(),
          phone: input.contact.phone?.trim() || null,
          createdById: actor.userId,
          updatedById: actor.userId,
        })
        .returning({ id: people.id })
      await writeAudit(tx, {
        table: 'person',
        rowId: person.id,
        action: 'insert',
        by: actor.userId,
        changes: { name: input.contact.name.trim(), account_id: accountId },
      })
      primaryPersonId = person.id
    }

    const projectNo = await allocateProjectNumber(tx)
    const [row] = await tx
      .insert(projects)
      .values({
        projectNo,
        accountId,
        name: input.name,
        type: input.type,
        description: input.description ?? null,
        primaryPersonId,
        expectedAmount: input.expectedAmount ?? null,
        currency: input.currency ?? account.defaultCurrency,
        expectedCloseDate: input.expectedCloseDate ?? null,
        parentProjectId: input.type === 'part' ? (input.parentProjectId ?? null) : null,
        ownerUserId: actor.userId,
        createdById: actor.userId,
        updatedById: actor.userId,
      })
      .returning({ id: projects.id, progress: projects.progress })
    await tx.insert(projectHistory).values({
      projectId: row.id,
      field: 'progress',
      fromValue: null,
      toValue: String(row.progress),
      changedById: actor.userId,
    })
    await writeAudit(tx, {
      table: 'project',
      rowId: row.id,
      action: 'insert',
      by: actor.userId,
      changes: { project_no: projectNo, name: input.name, account_id: accountId },
    })
    return { id: row.id, projectNo, accountId }
  })
}

type ProjectRow = typeof projects.$inferSelect

/** Lock a project the actor may change (owner or manager), or explain why not. */
async function lockProject(tx: Tx, actor: Actor, projectId: number): Promise<ProjectRow> {
  const [row] = await tx
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), editableBy(actor, projects.ownerUserId)))
    .for('update')
  return row ?? explainMiss(tx, projects, projects.id, projectId, 'Only the project owner or a manager can change this project.')
}

async function history(
  tx: Tx,
  projectId: number,
  field: 'progress' | 'status' | 'followup' | 'details',
  from: string | null,
  to: string,
  by: string,
): Promise<void> {
  await tx.insert(projectHistory).values({ projectId, field, fromValue: from, toValue: to, changedById: by })
}

const DETAIL_FIELDS = [
  'name',
  'type',
  'description',
  'primaryPersonId',
  'leadSourceId',
  'expectedAmount',
  'currency',
  'expectedCloseDate',
] as const

/** Edit details (owner or manager). Never progress or status (07-api §4.3). */
export async function updateProject(
  actor: Actor,
  projectId: number,
  input: {
    name: string
    type?: ProjectType
    description?: string | null
    primaryPersonId?: number | null
    leadSourceId?: number | null
    expectedAmount?: string | null
    currency?: string
    expectedCloseDate?: string | null
    expectedUpdatedAt?: string | null
  },
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await lockProject(tx, actor, projectId)
    assertFresh(before.updatedAt, input.expectedUpdatedAt)
    const next = {
      name: input.name,
      type: input.type ?? before.type,
      description: input.description === undefined ? before.description : input.description,
      primaryPersonId: input.primaryPersonId ?? null,
      leadSourceId: input.leadSourceId === undefined ? before.leadSourceId : input.leadSourceId,
      expectedAmount: input.expectedAmount ?? null,
      currency: input.currency ?? before.currency,
      expectedCloseDate: input.expectedCloseDate ?? null,
    }
    const changes = diffRow(before, next, DETAIL_FIELDS)
    if (!changes) return
    await tx
      .update(projects)
      .set({ ...next, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(projects.id, projectId))
    await history(tx, projectId, 'details', null, 'edited', actor.userId)
    await writeAudit(tx, { table: 'project', rowId: projectId, action: 'update', by: actor.userId, changes })
  })
}

/** Set progress (owner or manager), writing history. Frozen on a lost project. */
export async function setProgress(actor: Actor, projectId: number, progress: number): Promise<void> {
  if (!(PROGRESS_STEPS as readonly number[]).includes(progress)) {
    throw new DomainError('VALIDATION', undefined, { progress: 'Choose a step' })
  }
  await db.transaction(async (tx) => {
    const before = await lockProject(tx, actor, projectId)
    // Progress freezes on loss — the frozen value IS the lost-at-stage data.
    if (before.status === 'lost') throw new DomainError('PRECONDITION', 'Progress is frozen on a lost project.')
    if (before.progress === progress) return
    await tx
      .update(projects)
      .set({ progress, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(projects.id, projectId))
    await history(tx, projectId, 'progress', String(before.progress), String(progress), actor.userId)
    await writeAudit(tx, { table: 'project', rowId: projectId, action: 'update', by: actor.userId, changes: { progress: [before.progress, progress] } })
  })
}

/**
 * Move the project to open / won / lost (owner or manager; ADR-0046 B7).
 * Won takes the real amount and moves progress to 100 unless another step is
 * given; a won consumable takes its reorder interval and gets its first
 * follow-up. Lost needs a free-text reason and leaves progress where it was
 * (lost-at-stage).
 */
export async function setStatus(
  actor: Actor,
  projectId: number,
  status: ProjectStatus,
  opts: {
    lostReason?: string | null
    lostNote?: string | null
    competitor?: string | null
    wonAmount?: string | null
    progress?: number | null
    followupIntervalDays?: number | null
  } = {},
): Promise<{ firstFollowup?: { id: number; dueDate: string } }> {
  if (status === 'lost' && !opts.lostReason?.trim()) {
    throw new DomainError('VALIDATION', undefined, { lostReason: 'Choose why it was lost' })
  }
  if (status === 'won' && !opts.wonAmount) {
    throw new DomainError('VALIDATION', undefined, { wonAmount: 'Enter the won amount' })
  }
  const interval = opts.followupIntervalDays
  if (interval != null && (interval < 5 || interval > 365)) {
    throw new DomainError('VALIDATION', undefined, { followupIntervalDays: 'Between 5 and 365 days' })
  }
  return db.transaction(async (tx) => {
    const before = await lockProject(tx, actor, projectId)
    if (before.status === status) return {}
    const progress =
      status === 'won'
        ? (opts.progress ?? 100)
        : status === 'open'
          ? (opts.progress ?? before.progress)
          : before.progress
    if (!(PROGRESS_STEPS as readonly number[]).includes(progress)) {
      throw new DomainError('VALIDATION', undefined, { progress: 'Choose a step' })
    }
    const consumableWon = status === 'won' && before.type === 'consumable'
    const next = {
      status,
      progress,
      wonAmount: status === 'won' ? (opts.wonAmount ?? null) : null,
      lostReason: status === 'lost' ? (opts.lostReason?.trim() ?? null) : null,
      lostNote: status === 'lost' ? (opts.lostNote ?? null) : null,
      competitor: status === 'lost' ? (opts.competitor ?? null) : null,
      followupIntervalDays: consumableWon ? (interval ?? before.followupIntervalDays) : before.followupIntervalDays,
    }
    await tx
      .update(projects)
      .set({ ...next, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(projects.id, projectId))
    await history(tx, projectId, 'status', before.status, status, actor.userId)
    if (progress !== before.progress) {
      await history(tx, projectId, 'progress', String(before.progress), String(progress), actor.userId)
    }
    await writeAudit(tx, {
      table: 'project',
      rowId: projectId,
      action: 'update',
      by: actor.userId,
      changes: diffRow(before, next),
    })
    if (!consumableWon) return {}
    const first = await scheduleFollowup(tx, projectId, todayIso(), actor.userId)
    return first ? { firstFollowup: first } : {}
  })
}

/**
 * The reorder-loop controls (ADR-0029, K3): interval and pause (owner or
 * manager). Pause hides the follow-up; resume puts it back on the clock.
 */
export async function setFollowup(
  actor: Actor,
  projectId: number,
  input: { intervalDays: number | null; paused: boolean },
): Promise<void> {
  if (input.intervalDays != null && (input.intervalDays < 1 || input.intervalDays > 365)) {
    throw new DomainError('VALIDATION', undefined, { intervalDays: 'Between 1 and 365 days' })
  }
  await db.transaction(async (tx) => {
    const before = await lockProject(tx, actor, projectId)
    const changes = diffRow(before, { followupIntervalDays: input.intervalDays, followupPaused: input.paused })
    if (!changes) return
    await tx
      .update(projects)
      .set({
        followupIntervalDays: input.intervalDays,
        followupPaused: input.paused,
        updatedById: actor.userId,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId))
    if (before.followupPaused !== input.paused) {
      await history(tx, projectId, 'followup', before.followupPaused ? 'paused' : 'running', input.paused ? 'paused' : 'running', actor.userId)
    }
    if (before.followupIntervalDays !== input.intervalDays && input.intervalDays != null) {
      await history(tx, projectId, 'followup', before.followupIntervalDays == null ? null : `${before.followupIntervalDays}d`, `${input.intervalDays}d`, actor.userId)
    }
    await writeAudit(tx, { table: 'project', rowId: projectId, action: 'update', by: actor.userId, changes })
    if (!input.paused && input.intervalDays != null) {
      // Re-anchor on the latest PO, else today.
      const [last] = await tx
        .select({ d: sql<string | null>`max(${purchaseOrders.poDate})::text` })
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.projectId, projectId), eq(purchaseOrders.isVoid, false)))
      await scheduleFollowup(tx, projectId, last?.d ?? todayIso(), actor.userId)
    }
  })
}

/**
 * Hand a project to another salesperson (07-api §4.3). Managers only. The
 * open auto follow-up moves with it.
 */
export async function reassignProject(actor: Actor, projectId: number, ownerUserId: string): Promise<void> {
  if (!isManagerRole(actor.role)) {
    throw new DomainError('FORBIDDEN_ACTION', 'Only a manager can reassign a project.')
  }
  await db.transaction(async (tx) => {
    const before = await lockProject(tx, actor, projectId)
    if (before.ownerUserId === ownerUserId) return
    const [u] = await tx.select({ active: users.active }).from(users).where(eq(users.id, ownerUserId)).limit(1)
    if (!u?.active) throw new DomainError('VALIDATION', undefined, { ownerUserId: 'Choose an active user' })
    await tx
      .update(projects)
      .set({ ownerUserId, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(projects.id, projectId))
    await tx
      .update(tasks)
      .set({ assigneeUserId: ownerUserId, updatedById: actor.userId, updatedAt: new Date() })
      .where(
        and(
          eq(tasks.projectId, projectId),
          eq(tasks.isAutoGenerated, true),
          sql`${tasks.status} IN ('open', 'in_progress')`,
        ),
      )
    await history(tx, projectId, 'details', null, 'owner', actor.userId)
    await writeAudit(tx, {
      table: 'project',
      rowId: projectId,
      action: 'update',
      by: actor.userId,
      changes: { owner_user_id: [before.ownerUserId, ownerUserId] },
    })
  })
}

// ---------------------------------------------------------------------------
// getProjectDetail — the Project detail page (docs/07-api.md §3.3)
//
// Returns a client-safe DTO: header + money + tasks (sections) + people +
// quotations + orders. Activity is in a separate call (`getProjectActivity`)
// because it pages. §6.2: this DTO must NEVER carry cost, margin, FX rate or
// any internal pricing field — that's enforced by what we select here and by
// the leak test in tests/project-detail.leak.test.ts.
// ---------------------------------------------------------------------------

export interface ProjectDetailDto {
  id: number
  projectNo: string
  name: string
  updatedAt: string // send back as expectedUpdatedAt
  canEdit: boolean // 07-api §2 — the UI hides edit controls when false
  description: string | null
  type: ProjectType
  progress: number
  progressLabel: string
  /** Raw values for the Edit project and Mark as won dialogs. */
  edit: {
    primaryPersonId: number | null
    leadSourceId: number | null
    expectedAmount: string | null
    wonAmount: string | null
  }
  status: ProjectStatus
  account: { id: number; name: string; short: string }
  owner: { id: string; name: string }
  leadSource: string | null
  expectedCloseDate: string | null
  currency: string
  lost?: { reason: string; competitor: string | null; note: string | null; atProgress: number }
  followup?: { intervalDays: number | null; paused: boolean; nextDue: string | null }
  money: {
    quoted: { amount: string; basis: string } | null
    expected: { amount: string; weighted: string } | null
    ordered: { amount: string; poCount: number }
  }
  tasks: {
    late: MyTaskRow[]
    today: MyTaskRow[]
    week: MyTaskRow[]
    later: MyTaskRow[]
    openCount: number
    lateCount: number
  }
  people: { id: number; name: string; role: string | null; phone: string | null; email: string | null; isMain: boolean }[]
  quotations: {
    id: number
    label: string
    status: string
    issuedAt: string | null
    validityText: string | null
    net: string
    currency: string
    waitingDays: number | null
    canRevise: boolean
    hasDraft: boolean
  }[]
  orders: {
    id: number
    poNumber: string
    poDate: string
    amount: string
    currency: string
    sourceQuotation: string | null
    isVoid: boolean
  }[]
  documents: DocumentRow[] // not paged (07-api §3.3)
}

export async function getProjectDetail(id: number, actor: Actor): Promise<ProjectDetailDto | null> {
  const projRows = await db
    .select({
      id: projects.id,
      name: projects.name,
      projectNo: projects.projectNo,
      description: projects.description,
      updatedAt: projects.updatedAt,
      type: projects.type,
      progress: projects.progress,
      status: projects.status,
      lostReason: projects.lostReason,
      lostNote: projects.lostNote,
      competitor: projects.competitor,
      expectedAmount: projects.expectedAmount,
      wonAmount: projects.wonAmount,
      quotedValue: projects.quotedValue,
      currency: projects.currency,
      expectedCloseDate: projects.expectedCloseDate,
      ownerUserId: projects.ownerUserId,
      ownerName: users.name,
      accountId: projects.accountId,
      accountName: accounts.name,
      followupIntervalDays: projects.followupIntervalDays,
      followupPaused: projects.followupPaused,
      primaryPersonId: projects.primaryPersonId,
      leadSourceId: projects.leadSourceId,
      leadSourceLabel: picklists.label,
    })
    .from(projects)
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .innerJoin(users, eq(projects.ownerUserId, users.id))
    .leftJoin(picklists, eq(projects.leadSourceId, picklists.id))
    .where(eq(projects.id, id))
    .limit(1)
  const p = projRows[0]
  if (!p) return null

  // Latest issued quotation for the "Quoted" basis line + canRevise flag.
  const latestIssued = await db
    .select({
      quotationNo: quotations.quotationNo,
      revision: quotations.revision,
      issuedAt: quotations.issuedAt,
      grandTotal: quotations.grandTotal,
      currency: quotations.currency,
    })
    .from(quotations)
    .where(and(eq(quotations.projectId, id), eq(quotations.status, 'issued')))
    .orderBy(desc(quotations.issuedAt))
    .limit(1)
  const latest = latestIssued[0]

  // Ordered total = sum(non-void PO amounts).
  const orderAgg = await db
    .select({
      total: sql<string>`COALESCE(SUM(${purchaseOrders.amount}), '0')::text`,
      poCount: sql<number>`COUNT(*)::int`,
    })
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.projectId, id), eq(purchaseOrders.isVoid, false)))
  const ord = orderAgg[0]!

  // Quotations list — client-safe fields only (no cost/margin).
  const quos = await db
    .select({
      id: quotations.id,
      quotationNo: quotations.quotationNo,
      revision: quotations.revision,
      status: quotations.status,
      quotationDate: quotations.quotationDate,
      issuedAt: quotations.issuedAt,
      validityText: quotations.validityText,
      grandTotal: quotations.grandTotal,
      currency: quotations.currency,
    })
    .from(quotations)
    .where(eq(quotations.projectId, id))
    .orderBy(desc(quotations.quotationDate), desc(quotations.id))

  const draftByNo = new Set(
    quos.filter((q) => q.status === 'draft').map((q) => q.quotationNo ?? '__draft__'),
  )
  const today = bangkokToday()
  const quotationsOut: ProjectDetailDto['quotations'] = quos.map((q) => {
    const label = q.quotationNo
      ? q.revision > 1
        ? `${q.quotationNo}-R${q.revision}`
        : q.quotationNo
      : 'Draft quotation'
    const waitingDays =
      q.status === 'issued' && q.issuedAt
        ? Math.max(0, daysBetweenDates(q.issuedAt, today))
        : null
    const canRevise = q.status === 'issued' && !draftByNo.has(q.quotationNo ?? '')
    const hasDraft = q.status === 'draft'
    return {
      id: q.id,
      label,
      status: q.status,
      issuedAt: q.issuedAt ? q.issuedAt.toISOString() : null,
      validityText: q.validityText,
      net: q.grandTotal,
      currency: q.currency,
      waitingDays,
      canRevise,
      hasDraft,
    }
  })

  // Orders list.
  const ordersOut = await db
    .select({
      id: purchaseOrders.id,
      poNumber: purchaseOrders.poNumber,
      poDate: purchaseOrders.poDate,
      amount: purchaseOrders.amount,
      currency: purchaseOrders.currency,
      sourceQuotationNo: quotations.quotationNo,
      isVoid: purchaseOrders.isVoid,
    })
    .from(purchaseOrders)
    .leftJoin(quotations, eq(purchaseOrders.sourceQuotationId, quotations.id))
    .where(eq(purchaseOrders.projectId, id))
    .orderBy(desc(purchaseOrders.poDate), desc(purchaseOrders.id))

  // People on this account, main first.
  const peopleOut = await db
    .select({
      id: people.id,
      name: people.name,
      role: people.position,
      phone: people.phone,
      email: people.email,
      isMain: people.isPrimary,
    })
    .from(people)
    .where(eq(people.accountId, p.accountId))
    .orderBy(desc(people.isPrimary), asc(people.name))

  // Open tasks grouped by section. We reuse the section logic from My Tasks:
  // excludes paused reorder follow-ups, uses Asia/Bangkok date boundaries.
  const { sunday } = bangkokWeekBounds(today)
  const taskRows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      status: tasks.status,
      typeLabel: picklists.label,
      dueDate: tasks.dueDate,
      isAutoGenerated: tasks.isAutoGenerated,
      assigneeUserId: tasks.assigneeUserId,
      assigneeName: users.name,
      createdById: tasks.createdById,
    })
    .from(tasks)
    .leftJoin(picklists, eq(tasks.typeId, picklists.id))
    .leftJoin(users, eq(tasks.assigneeUserId, users.id))
    .where(
      and(
        eq(tasks.projectId, id),
        sql`${tasks.status} IN ('open', 'in_progress')`,
        sql`${tasks.dueDate} IS NOT NULL`,
        sql`NOT (${tasks.isAutoGenerated} AND ${p.followupPaused})`,
      ),
    )
    .orderBy(sql`${tasks.dueDate} asc`, asc(tasks.id))

  const taskGroups = {
    late: [] as MyTaskRow[],
    today: [] as MyTaskRow[],
    week: [] as MyTaskRow[],
    later: [] as MyTaskRow[],
  }
  for (const t of taskRows) {
    const d = t.dueDate!
    const row: MyTaskRow = {
      id: t.id,
      title: t.title,
      ...(t.typeLabel ? { type: t.typeLabel } : {}),
      context: [t.status === 'in_progress' ? 'In progress' : null, t.assigneeName].filter(Boolean).join(' · '),
      dueDate: d,
      dueLabel: formatDue(d, today),
      status: t.status,
      isReorder: t.isAutoGenerated,
      canTick: canEditTask(actor, { assigneeUserId: t.assigneeUserId, createdById: t.createdById }),
    }
    if (d < today) taskGroups.late.push(row)
    else if (d === today) taskGroups.today.push(row)
    else if (d <= sunday) taskGroups.week.push(row)
    else taskGroups.later.push(row) // open tasks after this week still count (07-api §3.3)
  }

  return {
    id: p.id,
    projectNo: p.projectNo,
    name: p.name,
    description: p.description,
    updatedAt: p.updatedAt.toISOString(),
    canEdit: canEditProject(actor, { ownerUserId: p.ownerUserId }),
    type: p.type,
    progress: p.progress,
    progressLabel: progressDefinition(p.progress, p.type),
    edit: {
      primaryPersonId: p.primaryPersonId,
      leadSourceId: p.leadSourceId,
      expectedAmount: p.expectedAmount,
      wonAmount: p.wonAmount,
    },
    status: p.status,
    account: { id: p.accountId, name: p.accountName, short: p.accountName },
    owner: { id: p.ownerUserId, name: p.ownerName },
    leadSource: p.leadSourceLabel ?? null,
    expectedCloseDate: p.expectedCloseDate,
    currency: p.currency,
    lost:
      p.status === 'lost'
        ? {
            reason: p.lostReason ?? '',
            competitor: p.competitor,
            note: p.lostNote,
            atProgress: p.progress,
          }
        : undefined,
    followup:
      p.type === 'consumable'
        ? {
            intervalDays: p.followupIntervalDays,
            paused: p.followupPaused,
            nextDue: taskRows.find((t) => t.isAutoGenerated)?.dueDate ?? null,
          }
        : undefined,
    money: {
      quoted: p.quotedValue
        ? {
            amount: p.quotedValue,
            basis: latest
              ? `${latest.quotationNo}${latest.revision > 1 ? `-R${latest.revision}` : ''} · net`
              : '',
          }
        : null,
      expected: p.expectedAmount
        ? {
            amount: p.expectedAmount,
            weighted: weighted(p.expectedAmount, p.progress),
          }
        : null,
      ordered: { amount: ord.total, poCount: ord.poCount },
    },
    tasks: {
      ...taskGroups,
      openCount: taskGroups.late.length + taskGroups.today.length + taskGroups.week.length + taskGroups.later.length,
      lateCount: taskGroups.late.length,
    },
    people: peopleOut,
    quotations: quotationsOut,
    orders: ordersOut.map((o) => ({
      id: o.id,
      poNumber: o.poNumber,
      poDate: o.poDate,
      amount: o.amount,
      currency: o.currency,
      sourceQuotation: o.sourceQuotationNo,
      isVoid: o.isVoid,
    })),
    documents: await listDocuments(actor, { projectId: id }),
  }
}

/**
 * The Margin figure on the project page (design 3.2): the current issued
 * quotation's margin %, net of VAT. Kept OUT of ProjectDetailDto (the leak
 * test guards it): only the project owner or a manager gets a value (R1),
 * and the page shows it from 600 px only, never on a phone (principle 4).
 */
export async function getProjectMargin(
  projectId: number,
  actor: Actor,
): Promise<{ pct: string; warn: boolean; warnPct: string; quotation: string } | null> {
  const r = await db.execute<{ pct: string | null; warn: boolean; warn_pct: string; quotation: string; owner: string }>(sql`
    SELECT CASE WHEN q.grand_total - q.vat_amount > 0 AND q.total_margin IS NOT NULL
                THEN round(q.total_margin * 100 / (q.grand_total - q.vat_amount), 1)::text END AS pct,
           coalesce(q.total_margin * 100 / nullif(q.grand_total - q.vat_amount, 0) < c.margin_warn_pct, false) AS warn,
           round(c.margin_warn_pct, 0)::text AS warn_pct,
           q.quotation_no || CASE WHEN q.revision > 1 THEN '-R' || q.revision ELSE '' END AS quotation,
           pr.owner_user_id AS owner
    FROM quotation q
    JOIN project pr ON pr.id = q.project_id
    CROSS JOIN company c
    WHERE q.project_id = ${projectId} AND q.status = 'issued'
    ORDER BY q.issued_at DESC
    LIMIT 1`)
  const row = r.rows[0]
  if (!row?.pct || !canEditProject(actor, { ownerUserId: row.owner })) return null
  return { pct: row.pct, warn: row.warn, warnPct: row.warn_pct, quotation: row.quotation }
}

// ---------------------------------------------------------------------------
// getProjectActivity — paged timeline (docs/07-api.md §3.3)
// ---------------------------------------------------------------------------

export interface ActivityItem {
  date: string // YYYY-MM-DD
  who: string | null
  icon: 'calendar' | 'quote' | 'doc' | 'flag' | 'check' | 'info'
  title: string
  detail: string | null
  tone: 'alert' | 'warn' | 'success' | null
}

export interface ActivityParams {
  kind?: 'all' | 'meetings' | 'quotations' | 'status' | 'po' | 'tasks'
  page?: number
}

const ACTIVITY_PAGE_SIZE = 10

export async function getProjectActivity(
  projectId: number,
  params: ActivityParams = {},
): Promise<Paged<ActivityItem>> {
  const page = Math.max(1, params.page ?? 1)
  const kind = params.kind ?? 'all'

  const parts: string[] = []
  if (kind === 'all' || kind === 'meetings') {
    parts.push(`
      SELECT m.meeting_date::text AS d, u.name AS who, 'calendar'::text AS icon,
             m.title AS title, m.outcome_notes AS detail, NULL::text AS tone
      FROM meeting m
      JOIN meeting_project mp ON mp.meeting_id = m.id
      LEFT JOIN "user" u ON u.id = m.created_by_id
      WHERE mp.project_id = ${projectId}
    `)
  }
  if (kind === 'all' || kind === 'quotations') {
    parts.push(`
      SELECT q.issued_at::date::text AS d, u.name AS who, 'quote'::text AS icon,
             ('Issued ' || COALESCE(q.quotation_no, 'Draft') ||
              CASE WHEN q.revision > 1 THEN ' Rev ' || q.revision::text ELSE '' END) AS title,
             NULL AS detail, NULL::text AS tone
      FROM quotation q
      LEFT JOIN "user" u ON u.id = q.created_by_id
      WHERE q.project_id = ${projectId} AND q.status = 'issued' AND q.issued_at IS NOT NULL
    `)
  }
  if (kind === 'all' || kind === 'status') {
    parts.push(`
      SELECT ph.changed_at::date::text AS d, u.name AS who, 'flag'::text AS icon,
             ('Progress ' || ph.from_value || ' → ' || ph.to_value) AS title,
             NULL AS detail, 'success'::text AS tone
      FROM project_history ph
      LEFT JOIN "user" u ON u.id = ph.changed_by_id
      WHERE ph.project_id = ${projectId}
    `)
  }
  if (kind === 'all' || kind === 'po') {
    parts.push(`
      SELECT po.po_date::text AS d, u.name AS who, 'doc'::text AS icon,
             ('PO ' || po.po_number || ' logged') AS title,
             NULL AS detail,
             CASE WHEN po.is_void THEN 'warn' ELSE NULL END AS tone
      FROM purchase_order po
      LEFT JOIN "user" u ON u.id = po.created_by_id
      WHERE po.project_id = ${projectId}
    `)
  }
  if (kind === 'all' || kind === 'tasks') {
    parts.push(`
      SELECT t.completed_date::text AS d, u.name AS who, 'check'::text AS icon,
             ('Task done: ' || t.title) AS title,
             NULL AS detail, 'success'::text AS tone
      FROM task t
      LEFT JOIN "user" u ON u.id = t.updated_by_id
      WHERE t.project_id = ${projectId} AND t.status = 'done' AND t.completed_date IS NOT NULL
    `)
  }

  if (parts.length === 0) {
    return { rows: [], total: 0, page, pageCount: 1 }
  }

  const union = parts.join(' UNION ALL ')
  const offset = (page - 1) * ACTIVITY_PAGE_SIZE
  const rowsResult = await db.execute<{
    d: string
    who: string | null
    icon: ActivityItem['icon']
    title: string
    detail: string | null
    tone: ActivityItem['tone']
  }>(sql.raw(`
    SELECT * FROM (${union}) a
    ORDER BY d DESC NULLS LAST
    LIMIT ${ACTIVITY_PAGE_SIZE} OFFSET ${offset}
  `))

  const totalResult = await db.execute<{ n: number }>(
    sql.raw(`SELECT COUNT(*)::int AS n FROM (${union}) a`),
  )
  const total = totalResult.rows[0]?.n ?? 0

  const items: ActivityItem[] = rowsResult.rows.map((r) => ({
    date: r.d,
    who: r.who,
    icon: r.icon,
    title: r.title,
    detail: r.detail,
    tone: r.tone,
  }))
  return { rows: items, total, page, pageCount: Math.max(1, Math.ceil(total / ACTIVITY_PAGE_SIZE)) }
}

// ---------- helpers ----------

function daysBetweenDates(issued: Date, today: string): number {
  const d1 = new Date(issued).toISOString().slice(0, 10)
  const [y1, m1, d1n] = d1.split('-').map(Number)
  const [y2, m2, d2n] = today.split('-').map(Number)
  const a = Date.UTC(y1, m1 - 1, d1n)
  const b = Date.UTC(y2, m2 - 1, d2n)
  return Math.round((b - a) / 86_400_000)
}

function weighted(amount: string, progress: number): string {
  const n = Number(amount) * (progress / 100)
  return n.toFixed(2)
}
