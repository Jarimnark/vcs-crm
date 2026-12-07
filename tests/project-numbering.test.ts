// Project numbers (02 §6.5, v1.3): PRJ-<B.E. year>-NNNN, a yearly sequence on
// the company row. Allocation must never hand out the same number twice.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { company } from '@/db/schema'
import { allocateProjectNumber, formatProjectNumber } from '@/lib/projects/numbering'
import { assertDbReachable, cleanDb } from './helpers/db'

beforeAll(async () => {
  await assertDbReachable()
})

beforeEach(async () => {
  await cleanDb()
  await db.insert(company).values({
    id: 1,
    nameTh: 'บริษัท ทดสอบ',
    nameEn: 'Test Co.',
    addressTh: '-',
    addressEn: '-',
    phone: '-',
    quotationNumberNext: 69055,
  })
})

const DEC_2026 = new Date('2026-12-08T03:00:00Z')
const JAN_2027 = new Date('2026-12-31T17:30:00Z') // 1 Jan 2027, 00:30 in Bangkok

describe('project numbering', () => {
  it('formats prefix, Buddhist-era year and four digits', () => {
    expect(formatProjectNumber('PRJ', 2026, 1)).toBe('PRJ-2569-0001')
    expect(formatProjectNumber('PRJ', 2026, 12345)).toBe('PRJ-2569-12345')
  })

  it('starts at 1 and counts up within a year', async () => {
    expect(await allocateProjectNumber(db, DEC_2026)).toBe('PRJ-2569-0001')
    expect(await allocateProjectNumber(db, DEC_2026)).toBe('PRJ-2569-0002')
  })

  it('restarts at 1 when the Bangkok year changes', async () => {
    await allocateProjectNumber(db, DEC_2026)
    await allocateProjectNumber(db, DEC_2026)
    expect(await allocateProjectNumber(db, JAN_2027)).toBe('PRJ-2570-0001')
    const [c] = await db.select().from(company).where(eq(company.id, 1))
    expect(c.projectNumberYear).toBe(2027)
    expect(c.projectNumberNext).toBe(2)
  })

  it('never hands out the same number twice under concurrency', async () => {
    const numbers = await Promise.all(
      Array.from({ length: 12 }, () => db.transaction((tx) => allocateProjectNumber(tx, DEC_2026))),
    )
    expect(new Set(numbers).size).toBe(12)
    expect([...numbers].sort()).toEqual(
      Array.from({ length: 12 }, (_, i) => `PRJ-2569-${String(i + 1).padStart(4, '0')}`),
    )
  })
})
