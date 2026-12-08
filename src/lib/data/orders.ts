// Data access for purchase orders (02 §7). One record per PO. Logging an
// order is deliberately small — it also resets the follow-up clock, which
// is what the engineer actually wants, so the incentive aligns (Flow E).
import 'server-only'
import { and, desc, eq, sql } from 'drizzle-orm'
import { db, type Tx } from '@/lib/db'
import { projectHistory, projects, purchaseOrders, quotations, type OrderStatus } from '@/db/schema'
import { DomainError } from '@/lib/action-result'
import { todayIso } from '@/lib/format/date'
import { editableBy, type Actor } from '@/lib/permissions'
import { writeAudit } from './audit'
import { scheduleFollowup } from './followups'
import { explainMiss } from './guard'

export interface OrderDto {
  id: number
  projectId: number
  poNumber: string
  poDate: string
  sourceQuotationId: number | null
  amount: string
  currency: string
  status: OrderStatus
  isVoid: boolean
}

function toDto(row: typeof purchaseOrders.$inferSelect): OrderDto {
  return {
    id: row.id,
    projectId: row.projectId,
    poNumber: row.poNumber,
    poDate: row.poDate,
    sourceQuotationId: row.sourceQuotationId,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    isVoid: row.isVoid,
  }
}

export async function listOrdersForProject(projectId: number): Promise<OrderDto[]> {
  const rows = await db
    .select()
    .from(purchaseOrders)
    .where(eq(purchaseOrders.projectId, projectId))
    .orderBy(desc(purchaseOrders.poDate), desc(purchaseOrders.id))
  return rows.map(toDto)
}

/** Actual revenue = SUM(amount) WHERE NOT is_void. Never stored (02 §5.1). */
export async function projectActualRevenue(projectId: number): Promise<string> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${purchaseOrders.amount}), 0)::numeric(15,2)` })
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.projectId, projectId), eq(purchaseOrders.isVoid, false)))
  return rows[0]?.total ?? '0.00'
}

/** Lock the project for a PO write: its owner or a manager. */
async function lockProjectForOrder(tx: Tx, actor: Actor, projectId: number) {
  const [p] = await tx
    .select({ id: projects.id, currency: projects.currency })
    .from(projects)
    .where(and(eq(projects.id, projectId), editableBy(actor, projects.ownerUserId)))
    .for('update')
  return p ?? explainMiss(tx, projects, projects.id, projectId, 'Only the project owner or a manager can log a PO.')
}

/** The anchor for the follow-up after the PO set changed: latest PO, else the Won date, else today. */
async function followupAnchor(tx: Tx, projectId: number): Promise<string> {
  const [last] = await tx
    .select({ d: sql<string | null>`max(${purchaseOrders.poDate})::text` })
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.projectId, projectId), eq(purchaseOrders.isVoid, false)))
  if (last?.d) return last.d
  const [won] = await tx
    .select({ d: sql<string | null>`(max(${projectHistory.changedAt}) AT TIME ZONE 'Asia/Bangkok')::date::text` })
    .from(projectHistory)
    .where(and(eq(projectHistory.projectId, projectId), eq(projectHistory.field, 'status'), eq(projectHistory.toValue, 'won')))
  return won?.d ?? todayIso()
}

/**
 * Log a PO (07-api §4.4): project owner or manager. Currency is the
 * project's. On a won consumable, the follow-up moves to poDate + interval.
 */
export async function createOrder(
  actor: Actor,
  input: {
    projectId: number
    poNumber: string
    poDate: string
    amount: string
    sourceQuotationId?: number | null
  },
): Promise<{ id: number; followup?: { id: number; dueDate: string } }> {
  if (!(Number(input.amount) > 0)) {
    throw new DomainError('VALIDATION', undefined, { amount: 'Enter an amount above zero' })
  }
  return db.transaction(async (tx) => {
    const project = await lockProjectForOrder(tx, actor, input.projectId)
    if (input.sourceQuotationId != null) {
      const [q] = await tx
        .select({ id: quotations.id })
        .from(quotations)
        .where(
          and(
            eq(quotations.id, input.sourceQuotationId),
            eq(quotations.projectId, input.projectId),
            sql`${quotations.status} IN ('issued', 'superseded')`,
          ),
        )
        .limit(1)
      if (!q) throw new DomainError('VALIDATION', undefined, { sourceQuotationId: 'Choose an issued quotation of this project' })
    }
    const [row] = await tx
      .insert(purchaseOrders)
      .values({
        projectId: input.projectId,
        poNumber: input.poNumber,
        poDate: input.poDate,
        amount: input.amount,
        currency: project.currency,
        sourceQuotationId: input.sourceQuotationId ?? null,
        createdById: actor.userId,
        updatedById: actor.userId,
      })
      .returning({ id: purchaseOrders.id })
    await writeAudit(tx, {
      table: 'purchase_order',
      rowId: row.id,
      action: 'insert',
      by: actor.userId,
      changes: { project_id: input.projectId, po_number: input.poNumber, amount: input.amount, po_date: input.poDate },
    })
    const followup = await scheduleFollowup(tx, input.projectId, await followupAnchor(tx, input.projectId), actor.userId)
    return followup ? { id: row.id, followup } : { id: row.id }
  })
}

/** Lock a PO the actor may change: project owner, the person who logged it, or a manager. */
async function lockOrder(tx: Tx, actor: Actor, orderId: number) {
  const [o] = await tx
    .select({ id: purchaseOrders.id, projectId: purchaseOrders.projectId, isVoid: purchaseOrders.isVoid, status: purchaseOrders.status })
    .from(purchaseOrders)
    .innerJoin(projects, eq(purchaseOrders.projectId, projects.id))
    .where(and(eq(purchaseOrders.id, orderId), editableBy(actor, projects.ownerUserId, purchaseOrders.createdById)))
    .for('update', { of: purchaseOrders })
  return o ?? explainMiss(tx, purchaseOrders, purchaseOrders.id, orderId, 'Only the project owner, the person who logged it or a manager can change this PO.')
}

/** POs get cancelled — void with a reason, never delete (02 §7). */
export async function voidOrder(actor: Actor, orderId: number, reason: string): Promise<void> {
  if (!reason.trim()) throw new DomainError('VALIDATION', undefined, { reason: 'Say why the PO is void' })
  await db.transaction(async (tx) => {
    const o = await lockOrder(tx, actor, orderId)
    if (o.isVoid) return
    await tx
      .update(purchaseOrders)
      .set({ isVoid: true, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(purchaseOrders.id, orderId))
    await writeAudit(tx, {
      table: 'purchase_order',
      rowId: orderId,
      action: 'update',
      by: actor.userId,
      changes: { is_void: [false, true], reason: reason.trim() },
    })
    await scheduleFollowup(tx, o.projectId, await followupAnchor(tx, o.projectId), actor.userId)
  })
}

export async function setOrderStatus(actor: Actor, orderId: number, status: OrderStatus): Promise<void> {
  await db.transaction(async (tx) => {
    const o = await lockOrder(tx, actor, orderId)
    if (o.isVoid) throw new DomainError('PRECONDITION', 'A void PO cannot change status.')
    if (o.status === status) return
    await tx
      .update(purchaseOrders)
      .set({ status, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(purchaseOrders.id, orderId))
    await writeAudit(tx, { table: 'purchase_order', rowId: orderId, action: 'update', by: actor.userId, changes: { status: [o.status, status] } })
  })
}
