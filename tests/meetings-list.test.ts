// Meetings list (07-api §3.6): Upcoming (planned, today or later, soonest
// first) is the default; Past is everything else, newest first; counts for
// all three; "stale" = Not updated (planned, date passed).
import { beforeAll, beforeEach, expect, it } from 'vitest'
import { db } from '@/lib/db'
import { meetingAttendees, meetings, people } from '@/db/schema'
import { listMeetings } from '@/lib/data/meetings'
import { addDays, todayIso } from '@/lib/format/date'
import { assertDbReachable, cleanDb } from './helpers/db'
import { REP, makeAccount, seedBasics } from './helpers/fixtures'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
  await seedBasics()
})

it('splits upcoming and past, orders each, counts all three, finds stale and attendees', async () => {
  const t = todayIso()
  const add = (title: string, d: string, status: 'planned' | 'completed') =>
    db.insert(meetings).values({ title, meetingDate: d, status, ownerUserId: REP.userId }).returning({ id: meetings.id })
  await add('next week', addDays(t, 7), 'planned')
  await add('today', t, 'planned')
  await add('done yesterday', addDays(t, -1), 'completed')
  const [stale] = await add('forgot to update', addDays(t, -3), 'planned')

  const up = await listMeetings(REP)
  expect(up.rows.map((m) => m.title)).toEqual(['today', 'next week'])
  expect(up.counts).toEqual({ upcoming: 2, past: 2, all: 4 })
  const past = await listMeetings(REP, { when: 'past' })
  expect(past.rows.map((m) => m.title)).toEqual(['done yesterday', 'forgot to update'])
  const all = await listMeetings(REP, { when: 'all' })
  expect(all.rows.map((m) => m.title)).toEqual(['today', 'next week', 'done yesterday', 'forgot to update'])
  expect((await listMeetings(REP, { when: 'all', status: 'stale' })).rows.map((m) => m.title)).toEqual(['forgot to update'])

  const accountId = await makeAccount()
  const [p] = await db.insert(people).values({ accountId, name: 'Khun Somchai' }).returning({ id: people.id })
  await db.insert(meetingAttendees).values({ meetingId: stale.id, personId: p.id })
  expect((await listMeetings(REP, { when: 'all', q: 'somchai' })).rows.map((m) => m.title)).toEqual(['forgot to update'])
})
