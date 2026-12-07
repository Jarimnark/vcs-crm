// DB test harness.
//
// Why TRUNCATE instead of transaction-rollback:
//   Production DAL functions use the module-level `db` singleton from
//   @/lib/db. Wrapping test fixtures in a drizzle `transaction()` opens a new
//   pooled connection whose writes are invisible to any other `db.execute()`
//   call issued by the production code under test. Rather than refactor
//   every DAL function to accept an injected tx, each test clears the
//   relevant tables first and uses the same `db` as production.
//
// Fast enough for the slice: ~10 ms per TRUNCATE on an empty-ish DB.

import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'

/** All app + auth tables. Order doesn't matter — one CASCADE handles FKs. */
const TABLES = [
  'meeting_project',
  'meeting_attendee',
  'meeting',
  'task',
  'purchase_order',
  'quotation_cc',
  'quotation_component',
  'quotation_line',
  'quotation',
  'document',
  'project_history',
  'project',
  'person',
  'account',
  'note_snippet',
  'picklist',
  'company',
  'user_setting',
  'audit_log',
  'session',
  'auth_account',
  'verification',
  '"user"',
]

/**
 * Empty every table and reset serial sequences. Call in a `beforeEach`.
 * Safe to run against vcs_crm_test only — guarded by DB name.
 */
export async function cleanDb(): Promise<void> {
  const name = new URL(process.env.DATABASE_URL ?? '').pathname.slice(1)
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to TRUNCATE a non-test database: ${name}`)
  }
  // Compute the real list of app tables in dependency order from pg_class so
  // we don't have to maintain TABLES by hand. Simpler: one CASCADE truncate.
  const tableList = TABLES.join(', ')
  await db.execute(sql.raw(`TRUNCATE ${tableList} RESTART IDENTITY CASCADE`))
}

/**
 * Throw early if Postgres isn't reachable so the whole suite bails out with
 * a readable message instead of every test timing out.
 */
export async function assertDbReachable(): Promise<void> {
  try {
    await db.execute(sql`SELECT 1`)
  } catch (err) {
    throw new Error(
      'DB-backed tests require Postgres. Start docker-compose and run:\n' +
        '  npm run db:migrate:test\n' +
        'Underlying error: ' +
        (err instanceof Error ? err.message : String(err)),
    )
  }
}
