// BUG-14 (CRM-006): a deactivated user is refused at sign-in with its own
// code, and no session row is written.
import { beforeAll, beforeEach, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { sessions } from '@/db/schema'
import { auth } from '@/lib/auth'
import { createUser, setUserActive } from '@/lib/data/admin'
import { assertDbReachable, cleanDb } from './helpers/db'
import { MANAGER, seedBasics } from './helpers/fixtures'

beforeAll(assertDbReachable)
beforeEach(async () => {
  await cleanDb()
  await seedBasics()
})

async function signIn(email: string, password: string) {
  const res = await auth.api.signInEmail({ body: { email, password }, asResponse: true })
  return { status: res.status, body: (await res.json()) as { code?: string } }
}

it('signs in an active user and refuses a deactivated one without a session', async () => {
  const { id, temporaryPassword } = await createUser(MANAGER, { name: 'K.Off', email: 'off@example.com', role: 'sales_engineer' })

  expect((await signIn('off@example.com', temporaryPassword)).status).toBe(200)
  await db.delete(sessions).where(eq(sessions.userId, id))

  await setUserActive(MANAGER, id, false)
  const refused = await signIn('off@example.com', temporaryPassword)
  expect(refused.status).toBe(403)
  expect(refused.body.code).toBe('USER_DEACTIVATED')
  expect(await db.select().from(sessions).where(eq(sessions.userId, id))).toHaveLength(0)
})
