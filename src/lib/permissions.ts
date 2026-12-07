// Edit rights (ADR-0053, docs/07-api.md §2). Everyone reads everything; who
// may change a record depends on its kind. Managers may change anything.
//
// Two forms of every rule, kept side by side so they cannot drift:
// - `canEdit*` predicates for read DTOs (`canEdit`, which hides controls);
// - `editableBy(actor, …columns)` for the update's WHERE clause, which is the
//   actual boundary (§2: "never a prior read").
import { eq, or, sql, type AnyColumn, type SQL } from 'drizzle-orm'

export type Actor = { userId: string; role: string }

const MANAGER_ROLES = new Set(['sales_manager', 'ceo'])

export function isManagerRole(role: string): boolean {
  return MANAGER_ROLES.has(role)
}

type Id = string | null | undefined

function anyIs(actor: Actor, ...ids: Id[]): boolean {
  return isManagerRole(actor.role) || ids.some((id) => id != null && id === actor.userId)
}

/** Account and person: anyone (every change is audited). */
export function canEditAccount(): boolean {
  return true
}

/** Project: its owner. */
export function canEditProject(actor: Actor, p: { ownerUserId: Id }): boolean {
  return anyIs(actor, p.ownerUserId)
}

/** Task: assignee or creator — includes tick and reopen. */
export function canEditTask(actor: Actor, t: { assigneeUserId: Id; createdById: Id }): boolean {
  return anyIs(actor, t.assigneeUserId, t.createdById)
}

/** Meeting: its owner (the person who logged it). */
export function canEditMeeting(actor: Actor, m: { ownerUserId: Id }): boolean {
  return anyIs(actor, m.ownerUserId)
}

/** Quotation: the project owner or the quotation's salesperson. */
export function canEditQuotation(actor: Actor, q: { projectOwnerUserId: Id; salespersonUserId: Id }): boolean {
  return anyIs(actor, q.projectOwnerUserId, q.salespersonUserId)
}

/** Order (PO): the project owner or the person who logged it. */
export function canEditOrder(actor: Actor, o: { projectOwnerUserId: Id; createdById: Id }): boolean {
  return anyIs(actor, o.projectOwnerUserId, o.createdById)
}

/**
 * Document: on a project, the project owner or the uploader; on an account
 * only (ADR-0056), the uploader. Anyone may file to an account.
 */
export function canEditDocument(
  actor: Actor,
  d: { projectId: number | null | undefined; projectOwnerUserId: Id; createdById: Id },
): boolean {
  return d.projectId != null ? anyIs(actor, d.projectOwnerUserId, d.createdById) : anyIs(actor, d.createdById)
}

/**
 * WHERE fragment: true for a manager, else one of `columns` equals the actor.
 * Use inside the update: `.where(and(eq(t.id, id), editableBy(actor, t.ownerUserId)))`.
 */
export function editableBy(actor: Actor, ...columns: (AnyColumn | SQL)[]): SQL {
  if (isManagerRole(actor.role)) return sql`true`
  if (columns.length === 0) return sql`false`
  const parts = columns.map((c) => eq(c as AnyColumn, actor.userId))
  return (parts.length === 1 ? parts[0] : or(...parts)) as SQL
}
