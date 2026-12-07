// The ONLY allocator of project numbers (docs/02-data-model.md §6.5, v1.3).
//
// PRJ-2569-0001: prefix, Buddhist-era year (ADR-0055), four-digit sequence
// that restarts at 1 each Bangkok year. The counter lives on the company
// singleton; one UPDATE … RETURNING both rolls the year over and allocates,
// so concurrent creates serialise on the row lock and never collide.
import 'server-only'
import { sql } from 'drizzle-orm'
import type { Tx } from '@/lib/db'
import { company } from '@/db/schema'
import { beYear, todayIso } from '@/lib/format/date'

export function formatProjectNumber(prefix: string, ceYear: number, n: number): string {
  return `${prefix}-${beYear(ceYear)}-${String(n).padStart(4, '0')}`
}

/** Call inside the transaction that creates the project. */
export async function allocateProjectNumber(tx: Tx, now: Date = new Date()): Promise<string> {
  const year = Number(todayIso(now).slice(0, 4)) // C.E., Bangkok
  const rows = await tx
    .update(company)
    .set({
      projectNumberNext: sql`CASE WHEN ${company.projectNumberYear} = ${year} THEN ${company.projectNumberNext} + 1 ELSE 2 END`,
      projectNumberYear: year,
    })
    .returning({
      allocated: sql<number>`${company.projectNumberNext} - 1`,
      prefix: company.projectNumberPrefix,
    })
  const row = rows[0]
  if (!row) throw new Error('company row is not seeded. Run scripts/seed.ts.')
  return formatProjectNumber(row.prefix, year, Number(row.allocated))
}
