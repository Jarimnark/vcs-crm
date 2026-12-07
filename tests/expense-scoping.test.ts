// §6.3 expense visibility (docs/07-api.md §6 + ADR-0017 / ADR-0039).
//
// Rule: a row is visible to its incurred_by and to managers (sales_manager
// or ceo). Everyone else gets NOT_FOUND, never FORBIDDEN — the DAL never
// confirms the row exists.
//
// This test seeds two users (a salesperson and a manager), each logs an
// expense, then asserts:
//   - listExpenses as salesperson returns only their own
//   - listExpenses as manager returns both
//   - getExpense as salesperson on the manager's row returns null

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/lib/db'
import { expenses, users, type UserRole } from '@/db/schema'
import { getExpense, listExpenses } from '@/lib/data/expenses'
import { assertDbReachable, cleanDb } from './helpers/db'
import type { AppSession } from '@/lib/session'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
})

const SALES_UID = 'u-sales'
const PEER_UID = 'u-peer'
const MGR_UID = 'u-mgr'

function session(uid: string, role: string): AppSession {
  return {
    userId: uid,
    name: `User ${uid}`,
    email: `${uid}@example.com`,
    role,
    phoneMobile: null,
  }
}

async function seedUser(id: string, role: UserRole) {
  await db.insert(users).values({
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    role,
    emailVerified: true,
  })
}

async function seedExpense(uid: string, amount: string, note: string): Promise<number> {
  const [row] = await db
    .insert(expenses)
    .values({
      expenseDate: '2026-11-20',
      category: 'travel',
      amount,
      currency: 'THB',
      note,
      incurredByUserId: uid,
    })
    .returning({ id: expenses.id })
  return row.id
}

describe('§6.3 expense scoping', () => {
  it('a salesperson sees only their own expenses', async () => {
    await seedUser(SALES_UID, 'sales_engineer')
    await seedUser(PEER_UID, 'sales_engineer')
    await seedExpense(SALES_UID, '350.00', 'mine')
    await seedExpense(PEER_UID, '920.00', 'peer')

    const result = await listExpenses(session(SALES_UID, 'sales_engineer'))
    expect(result.total).toBe(1)
    expect(result.rows[0]!.note).toBe('mine')
  })

  it("a manager sees everyone's expenses", async () => {
    await seedUser(SALES_UID, 'sales_engineer')
    await seedUser(PEER_UID, 'sales_engineer')
    await seedUser(MGR_UID, 'sales_manager')
    await seedExpense(SALES_UID, '350.00', 'sales row')
    await seedExpense(PEER_UID, '920.00', 'peer row')

    const result = await listExpenses(session(MGR_UID, 'sales_manager'))
    expect(result.total).toBe(2)
    const notes = result.rows.map((r) => r.note).sort()
    expect(notes).toEqual(['peer row', 'sales row'])
  })

  it('getExpense on another salesperson\'s row returns null (not forbidden)', async () => {
    await seedUser(SALES_UID, 'sales_engineer')
    await seedUser(PEER_UID, 'sales_engineer')
    const peerExpenseId = await seedExpense(PEER_UID, '920.00', 'peer only')

    const row = await getExpense(session(SALES_UID, 'sales_engineer'), peerExpenseId)
    expect(row).toBeNull()
  })
})
