// Phase 9 account reads and writes: the Accounts list row and its filters
// (07-api §3.4), New account with a first contact, Edit account keeping what
// the form does not send, one main contact per account, the account page's
// open tasks, and the report columns behind the totals row.
import { beforeAll, beforeEach, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { accounts, meetings, people } from '@/db/schema'
import { createAccount, createPerson, listAccounts, updateAccount, updatePerson } from '@/lib/data/accounts'
import { getAccountOverview } from '@/lib/data/account-overview'
import { runReport } from '@/lib/data/reports'
import { globalSearch } from '@/lib/data/search'
import { assertDbReachable, cleanDb } from './helpers/db'
import { OTHER, REP, auditRows, makeAccount, makeProject, makeTask, seedBasics } from './helpers/fixtures'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
  await seedBasics()
})

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)

it('lists accounts with contacts, open projects and last visit, and filters on them', async () => {
  const visited = await makeAccount('Visited Co')
  const quiet = await makeAccount('Quiet Co')
  await db.update(accounts).set({ province: 'Rayong' }).where(eq(accounts.id, visited))
  await db.update(accounts).set({ ownerUserId: OTHER.userId }).where(eq(accounts.id, quiet))
  await makeProject(REP, { accountId: visited, status: 'open' })
  await makeProject(REP, { accountId: visited, status: 'won', wonAmount: '1.00' })
  await db.insert(people).values({ accountId: visited, name: 'K.Somchai' })
  await db.insert(meetings).values({ title: 'Visit', accountId: visited, status: 'completed', meetingDate: daysAgo(10), ownerUserId: REP.userId, createdById: REP.userId })

  const all = await listAccounts()
  const row = all.rows.find((r) => r.id === visited)!
  expect(row).toMatchObject({ province: 'Rayong', peopleCount: 1, openProjects: 1, lastVisitDays: 10, ownerName: REP.userId })
  expect(all.rows.find((r) => r.id === quiet)).toMatchObject({ openProjects: 0, lastVisitDays: null })
  expect(all.provinceOptions).toEqual(['Rayong'])

  const ids = async (f: Parameters<typeof listAccounts>[0]) => (await listAccounts(f)).rows.map((r) => r.id)
  expect(await ids({ open: 'yes' })).toEqual([visited])
  expect(await ids({ open: 'no' })).toEqual([quiet])
  expect(await ids({ lastVisit: '30' })).toEqual([quiet]) // never counts as not visited
  expect(await ids({ lastVisit: 'never' })).toEqual([quiet])
  expect(await ids({ province: 'Rayong' })).toEqual([visited])
  expect(await ids({ ownerId: OTHER.userId })).toEqual([quiet])
  expect(await ids({ q: 'somchai' })).toEqual([visited])
})

it('creates an account with its first contact as the main one', async () => {
  const id = await createAccount(REP, { name: 'New Co', province: 'Chonburi', firstContact: { name: 'K.Nida', position: 'Buyer', phone: '081' } })
  const [a] = await db.select().from(accounts).where(eq(accounts.id, id))
  expect(a).toMatchObject({ name: 'New Co', province: 'Chonburi', types: ['client'], defaultCurrency: 'THB', ownerUserId: REP.userId })
  const [p] = await db.select().from(people).where(eq(people.accountId, id))
  expect(p).toMatchObject({ name: 'K.Nida', position: 'Buyer', phone: '081', isPrimary: true })
  expect(await auditRows('person', p.id)).toHaveLength(1)
  await expect(createAccount(OTHER, { name: 'new co' })).rejects.toMatchObject({ code: 'CONFLICT' })
})

it('edits an account without resetting what the form does not send', async () => {
  const id = await makeAccount('Edit Co')
  await db.update(accounts).set({ types: ['client', 'supplier'], status: 'prospect', industry: 'Plastics' }).where(eq(accounts.id, id))
  const [before] = await db.select().from(accounts).where(eq(accounts.id, id))
  await updateAccount(OTHER, id, { name: 'Edit Co Ltd', defaultCurrency: 'USD', mapUrl: 'https://maps.example/x', expectedUpdatedAt: before.updatedAt.toISOString() })
  const [after] = await db.select().from(accounts).where(eq(accounts.id, id))
  expect(after).toMatchObject({ name: 'Edit Co Ltd', defaultCurrency: 'USD', types: ['client', 'supplier'], status: 'prospect', industry: 'Plastics' })
  // A stale form is refused, not overwritten.
  await expect(updateAccount(REP, id, { name: 'Again', expectedUpdatedAt: before.updatedAt.toISOString() })).rejects.toMatchObject({ code: 'CONFLICT' })
})

it('keeps one main contact per account and leaves unsent contact fields alone', async () => {
  const accountId = await makeAccount()
  const first = await createPerson(REP, { accountId, name: 'A', isPrimary: true, mobile: '089', lineId: 'a-line' })
  const second = await createPerson(REP, { accountId, name: 'B', isPrimary: true })
  const rows = await db.select().from(people).where(eq(people.accountId, accountId))
  expect(rows.find((r) => r.id === first)!.isPrimary).toBe(false)
  expect(rows.find((r) => r.id === second)!.isPrimary).toBe(true)

  await updatePerson(OTHER, first, { name: 'A2', position: 'QA', phone: null, email: null, isPrimary: true })
  const after = await db.select().from(people).where(eq(people.accountId, accountId))
  expect(after.find((r) => r.id === first)).toMatchObject({ name: 'A2', position: 'QA', isPrimary: true, mobile: '089', lineId: 'a-line' })
  expect(after.find((r) => r.id === second)!.isPrimary).toBe(false)
  await expect(createPerson(REP, { accountId: 999999, name: 'Nobody' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
})

it('shows the open tasks of the account and its projects, and who may file to each project', async () => {
  const { projectId, accountId } = await makeProject(REP)
  await makeProject(OTHER, { accountId })
  await makeTask(REP, REP, { projectId, accountId, title: 'On the project' })
  await makeTask(REP, REP, { accountId, title: 'On the account' })
  const o = await getAccountOverview(accountId, REP)
  expect(o!.openTasks.map((t) => t.title).sort()).toEqual(['On the account', 'On the project'])
  expect(o!.projects.map((p) => p.canEdit).sort()).toEqual([false, true])
})

it('links a quotation hit to the Quotations tab and marks report totals', async () => {
  const { projectId } = await makeProject(REP)
  await db.execute(
    `INSERT INTO quotation (project_id, quotation_no, status, quotation_date, currency, salesperson_user_id)
     VALUES (${projectId}, 'QUO69077', 'draft', '2026-12-01', 'THB', '${REP.userId}')` as never,
  )
  const hit = (await globalSearch({ q: 'QUO6907' })).groups.find((g) => g.kind === 'quotation')!.rows[0]
  expect(hit.href).toBe(`/projects/${projectId}?tab=quotations`)

  const pipeline = await runReport(REP, 'pipeline')
  expect(pipeline.columns.filter((c) => c.sum).map((c) => c.key)).toEqual(['projects', 'value', 'weighted'])
  const margin = await runReport(REP, 'margin')
  expect(margin.columns.some((c) => c.sum)).toBe(false) // never summed across currencies
})
