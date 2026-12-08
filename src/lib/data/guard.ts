// Helpers for the edit-rights boundary (07-api §2). The check lives in the
// WHERE clause of a row-locking SELECT inside the write's transaction, so
// there is no window between "may I?" and the change. When that SELECT finds
// nothing, `explainMiss` says why: the row is gone (NOT_FOUND) or the caller
// may read it but not change it (FORBIDDEN_ACTION).
import 'server-only'
import { eq, sql, type AnyColumn } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { Tx } from '@/lib/db'
import { DomainError } from '@/lib/action-result'

export async function explainMiss(
  tx: Tx,
  table: PgTable,
  idColumn: AnyColumn,
  id: number | string,
  forbiddenMessage?: string,
): Promise<never> {
  const found = await tx.select({ one: sql<number>`1` }).from(table).where(eq(idColumn, id)).limit(1)
  if (found.length) throw new DomainError('FORBIDDEN_ACTION', forbiddenMessage)
  throw new DomainError('NOT_FOUND')
}

/**
 * Stale-write guard (07-api §1.2): when the form sent the `updatedAt` it
 * read, a row changed since then is a CONFLICT. Omitted = not checked.
 */
export function assertFresh(current: Date, expected: string | Date | null | undefined): void {
  if (expected == null) return
  if (new Date(expected).getTime() !== current.getTime()) throw new DomainError('CONFLICT')
}

/** Postgres unique violation on a named constraint/index. */
export function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = (e as { cause?: unknown })?.cause ?? e
  const pg = err as { code?: string; constraint?: string }
  return pg?.code === '23505' && (constraint == null || pg.constraint === constraint)
}
