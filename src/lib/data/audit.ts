// The audit trail (ADR-0053 N10, 02 §3.6). One row per insert, update or
// delete, written in the SAME transaction as the change (07-api §1.1 rule 7).
// Kept lean: an update stores only the columns that changed, as [old, new].
import 'server-only'
import { and, count, desc, eq, type SQL } from 'drizzle-orm'
import { db, type Tx } from '@/lib/db'
import { auditLog, users, type AuditAction } from '@/db/schema'
import { DomainError } from '@/lib/action-result'
import { isManagerRole, type Actor } from '@/lib/permissions'
import { offsetFor, PAGE_SIZE, paged, type Paged } from '@/lib/list'

export type Changes = Record<string, [unknown, unknown]>

function norm(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString()
  if (v === undefined) return null
  if (Array.isArray(v)) return v.map(norm)
  return v
}

/** Columns in `keys` whose value differs between `before` and `after`; null when none do. */
export function diffRow<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
  keys: readonly (keyof T & string)[] = Object.keys(after) as (keyof T & string)[],
): Changes | null {
  const out: Changes = {}
  for (const k of keys) {
    if (!(k in after)) continue
    const a = norm(before[k])
    const b = norm(after[k])
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = [a, b]
  }
  return Object.keys(out).length ? out : null
}

export async function writeAudit(
  tx: Tx,
  entry: {
    table: string
    rowId: string | number
    action: AuditAction
    by: string
    changes?: Changes | Record<string, unknown> | null
  },
): Promise<void> {
  // An update that changed nothing leaves no trace.
  if (entry.action === 'update' && !entry.changes) return
  await tx.insert(auditLog).values({
    tableName: entry.table,
    rowId: String(entry.rowId),
    action: entry.action,
    changes: entry.changes ?? null,
    changedById: entry.by,
  })
}

export interface AuditRowDto {
  id: number
  table: string
  rowId: string
  action: AuditAction
  changes: unknown
  changedBy: string | null
  changedAt: string
}

/** Manager only (07-api §4.8). Newest first, paged. */
export async function getAuditLog(
  actor: Actor,
  f: { table?: string; rowId?: string; userId?: string; page?: number } = {},
): Promise<Paged<AuditRowDto>> {
  if (!isManagerRole(actor.role)) throw new DomainError('FORBIDDEN_ACTION', 'Managers only.')
  const page = f.page ?? 1
  const conditions: SQL[] = []
  if (f.table) conditions.push(eq(auditLog.tableName, f.table))
  if (f.rowId) conditions.push(eq(auditLog.rowId, f.rowId))
  if (f.userId) conditions.push(eq(auditLog.changedById, f.userId))
  const where = conditions.length ? and(...conditions) : undefined
  const rows = await db
    .select({
      id: auditLog.id,
      table: auditLog.tableName,
      rowId: auditLog.rowId,
      action: auditLog.action,
      changes: auditLog.changes,
      changedBy: users.name,
      changedAt: auditLog.changedAt,
    })
    .from(auditLog)
    .leftJoin(users, eq(auditLog.changedById, users.id))
    .where(where)
    .orderBy(desc(auditLog.changedAt), desc(auditLog.id))
    .limit(PAGE_SIZE)
    .offset(offsetFor(page))
  const total = await db.select({ n: count() }).from(auditLog).where(where)
  return paged(
    rows.map((r) => ({ ...r, changedAt: r.changedAt.toISOString() })),
    total[0].n,
    page,
  )
}
