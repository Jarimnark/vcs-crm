// Phase 8 project reads and writes: list counts and owner names (3.1),
// the Margin figure's who-sees-it rule (R1, 3.2), New project with a first
// contact, Edit project's lead source and type, Mark as won / lost / reopen,
// and the Meetings tab's project filter.
import { beforeAll, beforeEach, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { meetingProjects, meetings, people, picklists, projects, quotations, tasks } from '@/db/schema'
import {
  createProject,
  getProjectDetail,
  getProjectMargin,
  listProjects,
  setStatus,
  updateProject,
} from '@/lib/data/projects'
import { listMeetings } from '@/lib/data/meetings'
import { assertDbReachable, cleanDb } from './helpers/db'
import { MANAGER, OTHER, REP, makeAccount, makeProject, seedBasics } from './helpers/fixtures'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
  await seedBasics()
})

it('counts each status over the other filters and names the owner', async () => {
  await makeProject(REP, { name: 'Alpha', status: 'open' })
  await makeProject(REP, { name: 'Beta', status: 'won', wonAmount: '10.00' })
  await makeProject(REP, { name: 'Gamma', status: 'lost', lostReason: 'Price' })
  await makeProject(OTHER, { name: 'Delta', status: 'open' })

  const mine = await listProjects(REP)
  expect(mine.counts).toEqual({ open: 1, won: 1, lost: 1, all: 3 })
  expect(mine.total).toBe(3)
  expect(mine.rows.every((r) => r.ownerName === REP.userId)).toBe(true)

  const everyoneOpen = await listProjects(REP, { owner: 'all', status: 'open' })
  expect(everyoneOpen.total).toBe(2)
  expect(everyoneOpen.counts).toEqual({ open: 2, won: 1, lost: 1, all: 4 })
  expect(everyoneOpen.rows.map((r) => r.ownerName).sort()).toEqual([OTHER.userId, REP.userId])
})

it('shows Margin to the owner and a manager only, amber below the warning', async () => {
  const { projectId } = await makeProject(REP)
  expect(await getProjectMargin(projectId, REP)).toBeNull() // nothing issued yet
  await db.insert(quotations).values({
    projectId,
    quotationNo: 'QUO69001',
    status: 'issued',
    issuedAt: new Date(),
    quotationDate: '2026-12-01',
    currency: 'THB',
    subtotal: '1000.00',
    vatAmount: '70.00',
    grandTotal: '1070.00',
    totalCost: '900.00',
    totalMargin: '100.00',
    salespersonUserId: REP.userId,
    billToName: 'Test customer',
    billToAddress: '1 Test Road',
    createdById: REP.userId,
    updatedById: REP.userId,
  })
  const own = await getProjectMargin(projectId, REP)
  expect(own).toMatchObject({ pct: '10.0', warn: true, warnPct: '15', quotation: 'QUO69001' })
  expect(await getProjectMargin(projectId, MANAGER)).not.toBeNull()
  expect(await getProjectMargin(projectId, OTHER)).toBeNull()
  // The detail DTO never carries it (07-api §2).
  const detail = await getProjectDetail(projectId, REP)
  expect(JSON.stringify(detail)).not.toMatch(/margin|cost/i)
})

it('creates a project with a new account and a first contact as main contact', async () => {
  const r = await createProject(REP, {
    newAccountName: 'Siam Rubber Works',
    name: 'Gear pump',
    type: 'equipment',
    contact: { name: 'K.Somchai', phone: '081 234 5678' },
  })
  const [p] = await db.select().from(projects).where(eq(projects.id, r.id))
  const [person] = await db.select().from(people).where(eq(people.accountId, r.accountId))
  expect(person).toMatchObject({ name: 'K.Somchai', phone: '081 234 5678' })
  expect(p.primaryPersonId).toBe(person.id)
  expect(r.projectNo).toMatch(/^PRJ-\d{4}-\d{4}$/)
})

it('edits type and lead source; won, lost and reopen keep the rules', async () => {
  const accountId = await makeAccount()
  const { projectId } = await makeProject(REP, { accountId, type: 'equipment', progress: 50 })
  const [lead] = await db.insert(picklists).values({ kind: 'lead_source', code: 'phone', label: 'Phone call' }).returning({ id: picklists.id })
  const before = await getProjectDetail(projectId, REP)
  await updateProject(REP, projectId, {
    name: 'Renamed',
    type: 'consumable',
    leadSourceId: lead.id,
    currency: 'THB',
    expectedUpdatedAt: before!.updatedAt,
  })
  const edited = await getProjectDetail(projectId, REP)
  expect(edited).toMatchObject({ name: 'Renamed', type: 'consumable', leadSource: 'Phone call', edit: { leadSourceId: lead.id } })

  // Won consumable: progress 100 by default, interval kept, first follow-up made.
  const won = await setStatus(REP, projectId, 'won', { wonAmount: '5000.00', followupIntervalDays: 90 })
  expect(won.firstFollowup?.dueDate).toBeTruthy()
  const w = await getProjectDetail(projectId, REP)
  expect(w).toMatchObject({ status: 'won', progress: 100, followup: { intervalDays: 90, paused: false } })
  expect(w!.followup!.nextDue).toBe(won.firstFollowup!.dueDate)

  // Reopen, then lost: progress stays where it was.
  await setStatus(REP, projectId, 'open')
  await setStatus(REP, projectId, 'lost', { lostReason: 'Price', competitor: 'Acme' })
  const l = await getProjectDetail(projectId, REP)
  expect(l).toMatchObject({ status: 'lost', progress: 100, lost: { reason: 'Price', competitor: 'Acme', atProgress: 100 } })
  // Not the owner: refused.
  await expect(setStatus(OTHER, projectId, 'open')).rejects.toMatchObject({ code: 'FORBIDDEN_ACTION' })
  expect((await db.select().from(tasks).where(eq(tasks.projectId, projectId))).length).toBeGreaterThan(0)
})

it('lists only the meetings linked to the project', async () => {
  const { projectId } = await makeProject(REP)
  const { projectId: other } = await makeProject(REP)
  const [a] = await db.insert(meetings).values({ title: 'On it', meetingDate: '2026-12-01', status: 'completed', ownerUserId: OTHER.userId }).returning({ id: meetings.id })
  const [b] = await db.insert(meetings).values({ title: 'Elsewhere', meetingDate: '2026-12-02', status: 'completed', ownerUserId: REP.userId }).returning({ id: meetings.id })
  await db.insert(meetingProjects).values([
    { meetingId: a.id, projectId },
    { meetingId: b.id, projectId: other },
  ])
  const r = await listMeetings(REP, { projectId, when: 'all', scope: 'all' })
  expect(r.rows.map((m) => m.title)).toEqual(['On it'])
  expect(r.total).toBe(1)
})
