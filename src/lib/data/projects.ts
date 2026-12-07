// Data access for projects (02 §5). Progress and status are independent
// (ADR-0028) and both are set BY HAND (ADR-0046 B7/B10). Every change writes
// project_history, including backwards moves. Progress freezes on loss.
// Progress displays as plain percentages — no labels (ADR-0046 B8).
import 'server-only'
import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm'
import { db } from '@/lib/db'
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
import type { AppSession } from '@/lib/session'
import { bangkokToday, bangkokWeekBounds, type MyTaskRow } from './tasks'

export { PROGRESS_STEPS }

// The ladder definitions (user-story §2.2) — shown beside the stepper
// (review round 1, supersedes the earlier "no labels" answer). 90/100 differ
// by type (§2.3). 40/60/80 wording is inferred, not client-confirmed (B8).
export function progressDefinition(step: number, type: ProjectType): string {
  switch (step) {
    case 10:
      return 'Lead received'
    case 20:
      return 'Inquiry captured'
    case 30:
      return 'Spec review — supplier request sent'
    case 40:
      return 'Proposal / spec confirmed'
    case 50:
      return 'Quoted — quotation issued to client'
    case 60:
      return 'Client reviewing'
    case 70:
      return 'Negotiation'
    case 80:
      return 'Final terms agreed — PO pending'
    case 90:
      return type === 'consumable' ? 'Won — first order confirmed' : 'PO imminent'
    case 100:
      return type === 'consumable' ? 'Repeat ordering established' : 'PO received'
    default:
      return ''
  }
}

export interface ProjectDto {
  id: number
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
  followupIntervalDays: number | null
  followupPaused: boolean
  parentProjectId: number | null
}

const projectSelection = {
  id: projects.id,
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
  followupIntervalDays: projects.followupIntervalDays,
  followupPaused: projects.followupPaused,
  parentProjectId: projects.parentProjectId,
}

export interface ProjectFilters {
  q?: string
  status?: ProjectStatus
  type?: ProjectType
  page?: number
}

export async function listProjects(f: ProjectFilters = {}): Promise<Paged<ProjectDto>> {
  const page = f.page ?? 1
  const conditions: SQL[] = []
  if (f.q) {
    const p = likePattern(f.q)
    conditions.push(or(ilike(projects.name, p), ilike(accounts.name, p))!)
  }
  if (f.status) conditions.push(eq(projects.status, f.status))
  if (f.type) conditions.push(eq(projects.type, f.type))
  const where = conditions.length ? and(...conditions) : undefined

  const rows = await db
    .select(projectSelection)
    .from(projects)
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .where(where)
    .orderBy(desc(projects.updatedAt))
    .limit(PAGE_SIZE)
    .offset(offsetFor(page))
  const total = await db
    .select({ n: count() })
    .from(projects)
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .where(where)
  return paged(rows, total[0].n, page)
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

export async function createProject(
  session: AppSession,
  input: {
    accountId: number
    name: string
    type: ProjectType
    primaryPersonId?: number | null
    expectedAmount?: string | null
    currency?: string
    expectedCloseDate?: string | null
    parentProjectId?: number | null
  },
): Promise<number> {
  const rows = await db
    .insert(projects)
    .values({
      accountId: input.accountId,
      name: input.name,
      type: input.type,
      primaryPersonId: input.primaryPersonId ?? null,
      expectedAmount: input.expectedAmount ?? null,
      currency: input.currency ?? 'THB',
      expectedCloseDate: input.expectedCloseDate ?? null,
      parentProjectId: input.type === 'part' ? (input.parentProjectId ?? null) : null,
      ownerUserId: session.userId,
      createdById: session.userId,
      updatedById: session.userId,
    })
    .returning({ id: projects.id })
  return rows[0].id
}

export async function updateProject(
  session: AppSession,
  projectId: number,
  input: {
    name: string
    primaryPersonId?: number | null
    expectedAmount?: string | null
    currency?: string
    expectedCloseDate?: string | null
  },
): Promise<boolean> {
  const rows = await db
    .update(projects)
    .set({
      name: input.name,
      primaryPersonId: input.primaryPersonId ?? null,
      expectedAmount: input.expectedAmount ?? null,
      currency: input.currency ?? 'THB',
      expectedCloseDate: input.expectedCloseDate ?? null,
      updatedById: session.userId,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId))
    .returning({ id: projects.id })
  return rows.length > 0
}

/** Set progress, writing history. Rejected when the project is lost. */
export async function setProgress(
  session: AppSession,
  projectId: number,
  progress: number,
): Promise<void> {
  if (!(PROGRESS_STEPS as readonly number[]).includes(progress)) {
    throw new Error(`Invalid progress step: ${progress}`)
  }
  await db.transaction(async (tx) => {
    const current = await tx
      .select({ progress: projects.progress, status: projects.status })
      .from(projects)
      .where(eq(projects.id, projectId))
      .for('update')
      .limit(1)
    if (!current[0]) throw new Error('Project not found')
    // Progress freezes on loss — the frozen value IS the lost-at-stage data.
    if (current[0].status === 'lost') throw new Error('Progress is frozen on a lost project')
    if (current[0].progress === progress) return
    await tx
      .update(projects)
      .set({ progress, updatedById: session.userId, updatedAt: new Date() })
      .where(eq(projects.id, projectId))
    await tx.insert(projectHistory).values({
      projectId,
      field: 'progress',
      fromValue: String(current[0].progress),
      toValue: String(progress),
      changedById: session.userId,
    })
  })
}

/**
 * Set status by hand (ADR-0046 B7), writing history. Lost requires a
 * free-text reason (ADR-0046 B9) and may record the competitor.
 */
export async function setStatus(
  session: AppSession,
  projectId: number,
  status: ProjectStatus,
  opts?: {
    lostReason?: string | null
    lostNote?: string | null
    competitor?: string | null
    wonAmount?: string | null
  },
): Promise<void> {
  if (status === 'lost' && !opts?.lostReason?.trim()) {
    throw new Error('A lost project needs a lost reason')
  }
  if (status === 'won' && !opts?.wonAmount) {
    throw new Error('Won needs the real amount')
  }
  await db.transaction(async (tx) => {
    const current = await tx
      .select({ status: projects.status })
      .from(projects)
      .where(eq(projects.id, projectId))
      .for('update')
      .limit(1)
    if (!current[0]) throw new Error('Project not found')
    if (current[0].status === status) return
    await tx
      .update(projects)
      .set({
        status,
        wonAmount: status === 'won' ? (opts?.wonAmount ?? null) : null,
        lostReason: status === 'lost' ? (opts?.lostReason?.trim() ?? null) : null,
        lostNote: status === 'lost' ? (opts?.lostNote ?? null) : null,
        competitor: status === 'lost' ? (opts?.competitor ?? null) : null,
        updatedById: session.userId,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId))
    await tx.insert(projectHistory).values({
      projectId,
      field: 'status',
      fromValue: current[0].status,
      toValue: status,
      changedById: session.userId,
    })
  })
}

/**
 * The reorder-loop controls (ADR-0029, K3): interval set by the engineer —
 * prompted at Won for consumables — and pause as a first-class state.
 */
export async function setFollowup(
  session: AppSession,
  projectId: number,
  input: { intervalDays: number | null; paused: boolean },
): Promise<void> {
  if (input.intervalDays != null && (input.intervalDays < 1 || input.intervalDays > 999)) {
    throw new Error('Interval must be between 1 and 999 days')
  }
  const rows = await db
    .update(projects)
    .set({
      followupIntervalDays: input.intervalDays,
      followupPaused: input.paused,
      updatedById: session.userId,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId))
    .returning({ type: projects.type })
  if (!rows.length) throw new Error('Project not found')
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
  name: string
  description: string | null
  type: ProjectType
  progress: number
  progressLabel: string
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
}

export async function getProjectDetail(id: number): Promise<ProjectDetailDto | null> {
  const projRows = await db
    .select({
      id: projects.id,
      name: projects.name,
      description: sql<string | null>`null`,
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
    })
    .from(tasks)
    .leftJoin(picklists, eq(tasks.typeId, picklists.id))
    .where(
      and(
        eq(tasks.projectId, id),
        sql`${tasks.status} IN ('open', 'in_progress')`,
        sql`${tasks.dueDate} IS NOT NULL`,
        sql`NOT (${tasks.isAutoGenerated} AND ${p.followupPaused})`,
      ),
    )
    .orderBy(sql`${tasks.dueDate} asc`, asc(tasks.id))

  const taskGroups = { late: [] as MyTaskRow[], today: [] as MyTaskRow[], week: [] as MyTaskRow[] }
  for (const t of taskRows) {
    const d = t.dueDate!
    const row: MyTaskRow = {
      id: t.id,
      title: t.title,
      context: [p.accountName, p.name, t.typeLabel].filter(Boolean).join(' · '),
      dueDate: d,
      dueLabel: formatDueBasic(d, today),
      status: t.status,
      isReorder: t.isAutoGenerated,
    }
    if (d < today) taskGroups.late.push(row)
    else if (d === today) taskGroups.today.push(row)
    else if (d <= sunday) taskGroups.week.push(row)
  }

  return {
    id: p.id,
    name: p.name,
    description: null,
    type: p.type,
    progress: p.progress,
    progressLabel: progressDefinition(p.progress, p.type),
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
            nextDue: null,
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
      openCount: taskGroups.late.length + taskGroups.today.length + taskGroups.week.length,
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
  }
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

function formatDueBasic(due: string, today: string): string {
  if (due === today) return 'Today'
  const [y1, m1, d1] = due.split('-').map(Number)
  const [y2, m2, d2] = today.split('-').map(Number)
  const diff = Math.round(
    (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000,
  )
  if (diff > 0) return diff === 1 ? 'Yesterday' : `${diff} days late`
  if (diff === -1) return 'Tomorrow'
  const dt = new Date(Date.UTC(y1, m1 - 1, d1))
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()]
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][dt.getUTCMonth()]
  return `${dow} ${dt.getUTCDate()} ${mon}`
}

function weighted(amount: string, progress: number): string {
  const n = Number(amount) * (progress / 100)
  return n.toFixed(2)
}
