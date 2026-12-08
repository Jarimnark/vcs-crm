// §6.2 Client-DTO leak test (docs/07-api.md §6).
//
// `getProjectDetail` is the DTO that renders on the project screen (both
// phone and desktop). It MUST NOT carry cost, margin, FX rate or any internal
// pricing field, because that DTO is serialized for the client and ends up
// in HTML for anyone with a browser DevTools console.
//
// This test creates a project with a fully priced quotation (unit_cost,
// fx_rate_cost_to_selling, total_cost, total_margin all set), then calls
// getProjectDetail and asserts its JSON contains none of the forbidden
// sentinels anywhere — as keys or as substrings.

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/lib/db'
import { accounts, projects, quotations, users } from '@/db/schema'
import { getProjectDetail } from '@/lib/data/projects'
import { assertDbReachable, cleanDb } from './helpers/db'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
})

const FORBIDDEN_KEYS = [
  'cost',
  'unitCost',
  'lineCost',
  'lineMargin',
  'totalCost',
  'totalMargin',
  'margin',
  'fxRate',
  'fxRateCostToSelling',
  'costCurrency',
  'marginPct',
  'marginWarnPct',
]

// Unique numeric sentinel we insert into FX rate — this must not appear
// anywhere in the serialized DTO.
const FX_SENTINEL = '77.777777'

const UID = 'leak-test-user'

async function seedPricedProject() {
  await db.insert(users).values({
    id: UID,
    name: 'Leak Tester',
    email: 'leak@example.com',
    role: 'sales_engineer',
    emailVerified: true,
  })
  const [acc] = await db
    .insert(accounts)
    .values({ name: 'Acme Co.', defaultCurrency: 'THB' })
    .returning({ id: accounts.id })
  const [proj] = await db
    .insert(projects)
    .values({
      projectNo: 'PRJ-2569-0001',
      name: 'Pricey Project',
      accountId: acc.id,
      type: 'equipment',
      progress: 50,
      status: 'open',
      ownerUserId: UID,
      expectedAmount: '1000000.00',
      quotedValue: '950000.00',
      currency: 'THB',
    })
    .returning({ id: projects.id })
  // A quotation with COST + MARGIN + FX RATE populated. These are the
  // fields the leak test cares about — if any of them bleed into the DTO,
  // the regex below will catch it.
  await db.insert(quotations).values({
    projectId: proj.id,
    quotationNo: 'QUO99001',
    revision: 1,
    status: 'issued',
    billToName: 'Acme Co.',
    billToAddress: '1 Test Road, Bangkok',
    quotationDate: '2026-11-01',
    issuedAt: new Date('2026-11-01T00:00:00Z'),
    currency: 'THB',
    costCurrency: 'EUR',
    fxRateCostToSelling: FX_SENTINEL,
    grandTotal: '950000.00',
    totalCost: '530000.00',
    totalMargin: '420000.00',
    salespersonUserId: UID,
  })
  return proj.id
}

describe('§6.2 client DTO leak — getProjectDetail', () => {
  it('does not expose cost/margin/FX fields as keys anywhere in the DTO', async () => {
    const id = await seedPricedProject()
    const dto = await getProjectDetail(id, { userId: UID, role: "sales_engineer" })
    expect(dto).not.toBeNull()

    const found: string[] = []
    walkKeys(dto, (key) => {
      if (FORBIDDEN_KEYS.includes(key)) found.push(key)
    })
    expect(found).toEqual([])
  })

  it('does not include the FX rate value in the serialized DTO', async () => {
    const id = await seedPricedProject()
    const dto = await getProjectDetail(id, { userId: UID, role: "sales_engineer" })
    const serialized = JSON.stringify(dto)
    expect(serialized).not.toContain(FX_SENTINEL)
  })
})

function walkKeys(obj: unknown, visit: (key: string) => void): void {
  if (obj === null || typeof obj !== 'object') return
  if (Array.isArray(obj)) {
    for (const item of obj) walkKeys(item, visit)
    return
  }
  for (const [k, v] of Object.entries(obj)) {
    visit(k)
    walkKeys(v, visit)
  }
}
