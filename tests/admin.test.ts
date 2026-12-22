// Phase 10 admin (07-api §4.8): add and edit users with a first password
// shown once, the forced change after it, picklist add / rename / reorder /
// retire, snippets, company settings with the margin warning, and the next
// numbers read-only.
import { beforeAll, beforeEach, expect, it } from 'vitest'
import { and, asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { authAccounts, company, noteSnippets, picklists, users } from '@/db/schema'
import {
  addPicklistItem,
  changeOwnPassword,
  createUser,
  getCompany,
  listPicklist,
  movePicklistItem,
  picklistCode,
  renamePicklistItem,
  saveNoteSnippet,
  setNoteSnippetActive,
  setPicklistItemActive,
  updateCompany,
  updateUser,
} from '@/lib/data/admin'
import { verifyPassword } from '@/lib/password'
import { todayIso } from '@/lib/format/date'
import { assertDbReachable, cleanDb } from './helpers/db'
import { MANAGER, REP, auditRows, seedBasics } from './helpers/fixtures'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
  await seedBasics()
})

const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code ?? String(e))

it('adds a user with a password sign-in, a first password shown once and a forced change', async () => {
  expect(await code(createUser(REP, { name: 'New', email: 'new@example.com', role: 'sales_engineer' }))).toBe('FORBIDDEN_ACTION')
  const { id, temporaryPassword } = await createUser(MANAGER, { name: 'K.New', email: ' New@Example.com ', role: 'sales_engineer', phoneMobile: '081' })
  expect(temporaryPassword).toMatch(/^[A-Za-z2-9]{12}$/)
  const [u] = await db.select().from(users).where(eq(users.id, id))
  expect(u).toMatchObject({ name: 'K.New', email: 'new@example.com', role: 'sales_engineer', phoneMobile: '081', mustChangePassword: true, active: true })
  const [acc] = await db.select().from(authAccounts).where(and(eq(authAccounts.userId, id), eq(authAccounts.providerId, 'credential')))
  expect(acc.accountId).toBe(id)
  expect(acc.password).not.toContain(temporaryPassword) // hashed, never in clear
  expect(await verifyPassword(acc.password!, temporaryPassword)).toBe(true)
  expect(JSON.stringify(await auditRows('user', id))).not.toContain(temporaryPassword)
  expect(await code(createUser(MANAGER, { name: 'Dup', email: 'NEW@example.com', role: 'ceo' }))).toBe('CONFLICT')

  await changeOwnPassword({ userId: id, role: 'sales_engineer' }, 'my-own-password')
  const [after] = await db.select().from(users).where(eq(users.id, id))
  expect(after.mustChangePassword).toBe(false)
  const [acc2] = await db.select().from(authAccounts).where(eq(authAccounts.userId, id))
  expect(await verifyPassword(acc2.password!, 'my-own-password')).toBe(true)
})

it('edits a user but never takes away your own manager role', async () => {
  await updateUser(MANAGER, REP.userId, { name: 'Rep Renamed', email: 'rep@example.com', role: 'sales_manager', phoneMobile: null })
  const [u] = await db.select().from(users).where(eq(users.id, REP.userId))
  expect(u).toMatchObject({ name: 'Rep Renamed', email: 'rep@example.com', role: 'sales_manager' })
  expect(await code(updateUser(MANAGER, MANAGER.userId, { name: 'Boss', email: `${MANAGER.userId}@example.com`, role: 'sales_engineer' }))).toBe('PRECONDITION')
  expect(await code(updateUser(MANAGER, REP.userId, { name: 'X', email: `${MANAGER.userId}@example.com`, role: 'sales_engineer' }))).toBe('CONFLICT')
})

it('adds, renames, reorders and retires picklist values; the code stays', async () => {
  expect(picklistCode('Site visit (half day)')).toBe('site_visit_half_day')
  await addPicklistItem(MANAGER, 'visit_type', 'site_visit', 'Site visit')
  await addPicklistItem(MANAGER, 'visit_type', 'online', 'Online')
  await addPicklistItem(MANAGER, 'visit_type', 'phone', 'Phone call')
  expect(await code(addPicklistItem(MANAGER, 'visit_type', 'x', 'online'))).toBe('CONFLICT')

  const [online] = await db.select().from(picklists).where(and(eq(picklists.kind, 'visit_type'), eq(picklists.code, 'online')))
  await renamePicklistItem(MANAGER, online.id, 'Video call')
  expect(await code(renamePicklistItem(MANAGER, online.id, 'phone call'))).toBe('CONFLICT')
  await movePicklistItem(MANAGER, online.id, 'up')
  expect((await listPicklist('visit_type')).map((p) => `${p.code}:${p.label}`)).toEqual(['online:Video call', 'site_visit:Site visit', 'phone:Phone call'])
  await movePicklistItem(MANAGER, online.id, 'up') // already first: no change
  expect((await listPicklist('visit_type'))[0].id).toBe(online.id)

  await setPicklistItemActive(MANAGER, online.id, false)
  expect((await listPicklist('visit_type')).find((p) => p.id === online.id)!.isActive).toBe(false)
  expect(await code(renamePicklistItem(REP, online.id, 'Nope'))).toBe('FORBIDDEN_ACTION')
})

it('saves and retires note snippets', async () => {
  const id = await saveNoteSnippet(MANAGER, { title: 'Lead time', category: 'lead_time', body: '8–10 weeks' })
  await saveNoteSnippet(MANAGER, { id, title: 'Lead time, imported', category: 'lead_time', body: '10–12 weeks' })
  await setNoteSnippetActive(MANAGER, id, false)
  const [s] = await db.select().from(noteSnippets).orderBy(asc(noteSnippets.id))
  expect(s).toMatchObject({ title: 'Lead time, imported', body: '10–12 weeks', isActive: false })
  expect(await auditRows('note_snippet', id)).toHaveLength(3)
  expect(await code(saveNoteSnippet(REP, { title: 'x', category: 'other', body: 'y' }))).toBe('FORBIDDEN_ACTION')
})

it('saves the margin warning and shows the next numbers read-only', async () => {
  const year = Number(todayIso().slice(0, 4))
  await db.update(company).set({ projectNumberYear: year - 1, projectNumberNext: 40 }).where(eq(company.id, 1))
  expect((await getCompany())!.projectNumberNext).toBe(`PRJ-${year + 543}-0001`) // a new year restarts
  await db.update(company).set({ projectNumberYear: year, projectNumberNext: 17 }).where(eq(company.id, 1))
  const before = (await getCompany())!
  expect(before.projectNumberNext).toBe(`PRJ-${year + 543}-0017`) // B.E. on screen (BUG-15)
  const { quotationNumberNext, quotationNumberPrefix, projectNumberNext, ...rest } = before
  void quotationNumberNext
  void quotationNumberPrefix
  void projectNumberNext
  await updateCompany(MANAGER, { ...rest, marginWarnPct: '18.50' })
  const after = (await getCompany())!
  expect(after.marginWarnPct).toBe('18.50')
  expect(after.quotationNumberNext).toBe(69055)

  // Saving again with "7" for 7.00 writes no audit row (BUG-16).
  const audits = (await auditRows('company', 1)).length
  await updateCompany(MANAGER, { ...rest, marginWarnPct: '18.5', defaultVatRate: '7' })
  expect(await auditRows('company', 1)).toHaveLength(audits)
})
