// First sales manager on a fresh database (docs/05-open-items.md M5.8).
// Sign-up is off in production, and every later user is added by a manager
// in Admin → Users, so this is the only way in on day one.
//
//   npx tsx --env-file-if-exists=local.env scripts/create-manager.ts "Name" name@example.com
//   (droplet) sudo crm-admin create-manager "Name" name@example.com
//
// Prints a temporary password once; the user must change it at first sign-in.
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import * as schema from '../src/db/schema'
import { hashPassword, temporaryPassword } from '../src/lib/password'

async function main() {
  const [name, rawEmail] = process.argv.slice(2)
  if (!name || !rawEmail) throw new Error('Usage: create-manager "Full name" email@example.com')
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set.')
  const email = rawEmail.trim().toLowerCase()

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  const db = drizzle(pool, { schema })
  try {
    const [dup] = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`).limit(1)
    if (dup) throw new Error(`${email} already exists. Reset its password in Admin → Users instead.`)

    const password = temporaryPassword()
    const hashed = await hashPassword(password)
    const id = randomUUID()
    await db.transaction(async (tx) => {
      await tx.insert(schema.users).values({ id, name, email, emailVerified: true, role: 'sales_manager', mustChangePassword: true })
      await tx.insert(schema.authAccounts).values({ id: randomUUID(), accountId: id, providerId: 'credential', userId: id, password: hashed })
    })
    console.log(`✓ Sales manager ${email} created.`)
    console.log(`  Temporary password (shown once): ${password}`)
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(`✗ ${err instanceof Error ? err.message : err}`)
  process.exit(1)
})
