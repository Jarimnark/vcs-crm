// Data access for meetings (02 §8.2–8.4). A meeting belongs to an account
// (or none), may cover several projects or none, and lists internal AND
// external attendees. Hours are reported per ACCOUNT and per user, never
// per project.
import 'server-only'
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm'
import { db, type Tx } from '@/lib/db'
import {
  accounts,
  meetingAttendees,
  meetingProjects,
  meetings,
  people,
  picklists,
  projects,
  users,
  type MeetingStatus,
} from '@/db/schema'
import { likePattern, offsetFor, PAGE_SIZE, paged, type Paged } from '@/lib/list'
import { DomainError } from '@/lib/action-result'
import { todayIso } from '@/lib/format/date'
import { canEditMeeting, editableBy, type Actor } from '@/lib/permissions'
import { diffRow, writeAudit } from './audit'
import { assertFresh, explainMiss, isUniqueViolation } from './guard'
import { resolveOwner, type OwnerParam } from './scope'

export interface MeetingDto {
  id: number
  title: string
  accountId: number | null
  accountName: string | null
  status: MeetingStatus
  meetingDate: string
  startTime: string | null
  durationHours: string | null
  visitTypeId: number | null
  visitType: string | null // picklist label
  ownerUserId: string
  location: string | null
  agenda: string | null
  outcomeNotes: string | null
  createdByName: string | null
  projects: { id: number; name: string }[]
  attendees: { kind: 'user' | 'person'; name: string }[]
}

const baseSelect = {
  id: meetings.id,
  title: meetings.title,
  accountId: meetings.accountId,
  accountName: accounts.name,
  status: meetings.status,
  meetingDate: meetings.meetingDate,
  startTime: meetings.startTime,
  durationHours: meetings.durationHours,
  visitTypeId: meetings.visitTypeId,
  visitType: picklists.label,
  ownerUserId: meetings.ownerUserId,
  location: meetings.location,
  agenda: meetings.agenda,
  outcomeNotes: meetings.outcomeNotes,
  createdByName: users.name,
}

type BaseRow = Omit<MeetingDto, 'projects' | 'attendees'>

async function attachRelations(rows: BaseRow[]): Promise<MeetingDto[]> {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)

  const links = await db
    .select({
      meetingId: meetingProjects.meetingId,
      projectId: projects.id,
      projectName: projects.name,
    })
    .from(meetingProjects)
    .innerJoin(projects, eq(meetingProjects.projectId, projects.id))
    .where(inArray(meetingProjects.meetingId, ids))

  const attendeeRows = await db
    .select({
      meetingId: meetingAttendees.meetingId,
      personName: people.name,
      userName: users.name,
    })
    .from(meetingAttendees)
    .leftJoin(people, eq(meetingAttendees.personId, people.id))
    .leftJoin(users, eq(meetingAttendees.userId, users.id))
    .where(inArray(meetingAttendees.meetingId, ids))

  const projectsBy = new Map<number, { id: number; name: string }[]>()
  for (const l of links) {
    const list = projectsBy.get(l.meetingId) ?? []
    list.push({ id: l.projectId, name: l.projectName })
    projectsBy.set(l.meetingId, list)
  }
  const attendeesBy = new Map<number, { kind: 'user' | 'person'; name: string }[]>()
  for (const a of attendeeRows) {
    const list = attendeesBy.get(a.meetingId) ?? []
    if (a.userName) list.push({ kind: 'user', name: a.userName })
    else if (a.personName) list.push({ kind: 'person', name: a.personName })
    attendeesBy.set(a.meetingId, list)
  }

  return rows.map((r) => ({
    ...r,
    projects: projectsBy.get(r.id) ?? [],
    attendees: attendeesBy.get(r.id) ?? [],
  }))
}

export type MeetingWhen = 'upcoming' | 'past' | 'all'

export interface MeetingFilters {
  q?: string
  /** upcoming (default: planned, today or later, soonest first) · past · all (07-api §3.6). */
  when?: MeetingWhen
  /** A status, or `stale` = Not updated (planned, date passed). */
  status?: MeetingStatus | 'stale'
  accountId?: number
  /** Meetings linked to this project (the project page's Meetings tab). */
  projectId?: number
  /** me (salesperson default) · all (manager default) · a user id (07-api §3.6). */
  scope?: OwnerParam
  page?: number
  /** Rows per page: 25, or more after "Show 25 more" on phone. */
  size?: number
}

export async function listMeetings(
  actor: Actor,
  f: MeetingFilters = {},
): Promise<Paged<MeetingDto> & { counts: Record<MeetingWhen, number> }> {
  const page = f.page ?? 1
  const size = f.size ?? PAGE_SIZE
  const when = f.when ?? 'upcoming'
  const today = todayIso()
  const conditions: SQL[] = []
  const ownerId = resolveOwner(actor, f.scope)
  if (ownerId) conditions.push(eq(meetings.ownerUserId, ownerId))
  if (f.q) {
    const p = likePattern(f.q)
    conditions.push(
      or(
        ilike(meetings.title, p),
        ilike(accounts.name, p),
        sql`EXISTS (SELECT 1 FROM meeting_attendee ma LEFT JOIN person pe ON pe.id = ma.person_id
              LEFT JOIN "user" u ON u.id = ma.user_id
              WHERE ma.meeting_id = ${meetings.id} AND (pe.name ILIKE ${p} OR u.name ILIKE ${p}))`,
      )!,
    )
  }
  if (f.status === 'stale') conditions.push(sql`${meetings.status} = 'planned' AND ${meetings.meetingDate} < ${today}`)
  else if (f.status) conditions.push(eq(meetings.status, f.status))
  if (f.accountId) conditions.push(eq(meetings.accountId, f.accountId))
  if (f.projectId) {
    conditions.push(sql`EXISTS (SELECT 1 FROM meeting_project mp WHERE mp.meeting_id = ${meetings.id} AND mp.project_id = ${f.projectId})`)
  }
  const upcoming = sql`(${meetings.status} = 'planned' AND ${meetings.meetingDate} >= ${today})`
  const base = conditions.length ? and(...conditions) : undefined
  const where = when === 'all' ? base : and(base, when === 'upcoming' ? upcoming : sql`NOT ${upcoming}`)
  const order =
    when === 'upcoming'
      ? [asc(meetings.meetingDate), asc(meetings.startTime), asc(meetings.id)]
      : when === 'past'
        ? [desc(meetings.meetingDate), desc(meetings.id)]
        : [sql`${upcoming} DESC`, sql`CASE WHEN ${upcoming} THEN ${meetings.meetingDate} END ASC`, desc(meetings.meetingDate), desc(meetings.id)]

  const rows = await db
    .select(baseSelect)
    .from(meetings)
    .leftJoin(accounts, eq(meetings.accountId, accounts.id))
    .leftJoin(users, eq(meetings.ownerUserId, users.id))
    .leftJoin(picklists, eq(meetings.visitTypeId, picklists.id))
    .where(where)
    .orderBy(...order)
    .limit(size)
    .offset(offsetFor(page, size))
  const [c] = await db
    .select({
      upcoming: sql<number>`count(*) FILTER (WHERE ${upcoming})::int`,
      past: sql<number>`count(*) FILTER (WHERE NOT ${upcoming})::int`,
      all: sql<number>`count(*)::int`,
    })
    .from(meetings)
    .leftJoin(accounts, eq(meetings.accountId, accounts.id))
    .where(base)
  const withRelations = await attachRelations(rows)
  return { ...paged(withRelations, c[when], page, size), counts: { upcoming: c.upcoming, past: c.past, all: c.all } }
}

export interface MeetingDetailDto extends MeetingDto {
  projectIds: number[]
  attendeePersonIds: number[]
  /** Our team besides the owner. */
  attendeeUserIds: string[]
  updatedAt: string // send back as expectedUpdatedAt
  canEdit: boolean
}

export async function getMeeting(id: number, actor: Actor): Promise<MeetingDetailDto | null> {
  const rows = await db
    .select(baseSelect)
    .from(meetings)
    .leftJoin(accounts, eq(meetings.accountId, accounts.id))
    .leftJoin(users, eq(meetings.ownerUserId, users.id))
    .leftJoin(picklists, eq(meetings.visitTypeId, picklists.id))
    .where(eq(meetings.id, id))
    .limit(1)
  if (!rows[0]) return null
  const [withRelations] = await attachRelations(rows)
  const projectIds = (
    await db
      .select({ id: meetingProjects.projectId })
      .from(meetingProjects)
      .where(eq(meetingProjects.meetingId, id))
  ).map((r) => r.id)
  const attendeePersonIds = (
    await db
      .select({ id: meetingAttendees.personId })
      .from(meetingAttendees)
      .where(and(eq(meetingAttendees.meetingId, id), sql`${meetingAttendees.personId} IS NOT NULL`))
  ).map((r) => r.id!)
  const attendeeUserIds = (
    await db
      .select({ id: meetingAttendees.userId })
      .from(meetingAttendees)
      .where(and(eq(meetingAttendees.meetingId, id), sql`${meetingAttendees.userId} IS NOT NULL`))
  )
    .map((r) => r.id!)
    .filter((u) => u !== withRelations.ownerUserId)
  const [{ updatedAt }] = await db
    .select({ updatedAt: meetings.updatedAt })
    .from(meetings)
    .where(eq(meetings.id, id))
  return {
    ...withRelations,
    projectIds,
    attendeePersonIds,
    attendeeUserIds,
    updatedAt: updatedAt.toISOString(),
    canEdit: canEditMeeting(actor, { ownerUserId: withRelations.ownerUserId }),
  }
}

export async function listMeetingsForAccount(accountId: number): Promise<MeetingDto[]> {
  const rows = await db
    .select(baseSelect)
    .from(meetings)
    .leftJoin(accounts, eq(meetings.accountId, accounts.id))
    .leftJoin(users, eq(meetings.ownerUserId, users.id))
    .leftJoin(picklists, eq(meetings.visitTypeId, picklists.id))
    .where(eq(meetings.accountId, accountId))
    .orderBy(desc(meetings.meetingDate), desc(meetings.id))
  return attachRelations(rows)
}

/** Total logged hours for an account — N3: account level, never per project. */
export async function accountMeetingHours(accountId: number): Promise<string> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${meetings.durationHours}), 0)::numeric(8,2)` })
    .from(meetings)
    .where(and(eq(meetings.accountId, accountId), eq(meetings.status, 'completed')))
  return rows[0]?.total ?? '0.00'
}

export interface MeetingInput {
  title: string
  accountId?: number | null
  status?: MeetingStatus
  meetingDate: string
  startTime?: string | null
  durationHours?: string | null
  visitTypeId?: number | null
  location?: string | null
  agenda?: string | null
  outcomeNotes?: string | null
  projectIds?: number[]
  attendeePersonIds?: number[]
  attendeeUserIds?: string[]
}


async function writeRelations(tx: Tx, meetingId: number, input: MeetingInput): Promise<void> {
  const projectIds = [...new Set(input.projectIds ?? [])]
  if (projectIds.length > 0) {
    if (input.accountId == null) {
      throw new DomainError('VALIDATION', undefined, { projectIds: 'Choose the account first' })
    }
    // A linked project must belong to the meeting's account — a well-formed
    // id pointing elsewhere is rejected (G1).
    const valid = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(inArray(projects.id, projectIds), eq(projects.accountId, input.accountId)))
    if (valid.length !== projectIds.length) {
      throw new DomainError('VALIDATION', undefined, { projectIds: 'A linked project does not belong to this account' })
    }
    await tx.insert(meetingProjects).values(projectIds.map((projectId) => ({ meetingId, projectId })))
  }
  const personIds = [...new Set(input.attendeePersonIds ?? [])]
  if (personIds.length > 0) {
    await tx.insert(meetingAttendees).values(personIds.map((personId) => ({ meetingId, personId })))
  }
  const userIds = [...new Set(input.attendeeUserIds ?? [])]
  if (userIds.length > 0) {
    const known = await tx.select({ id: users.id }).from(users).where(inArray(users.id, userIds))
    if (known.length !== userIds.length) {
      throw new DomainError('VALIDATION', undefined, { team: 'Someone in Our team is not a user' })
    }
    await tx.insert(meetingAttendees).values(userIds.map((userId) => ({ meetingId, userId })))
  }
}

export async function createMeeting(
  actor: Actor,
  input: MeetingInput & { clientRequestId?: string | null },
): Promise<number> {
  // Idempotent by clientRequestId (07-api §4.6): a phone retry after a
  // dropped connection gets the meeting the first attempt created.
  const existing = async () => {
    if (!input.clientRequestId) return null
    const [m] = await db
      .select({ id: meetings.id })
      .from(meetings)
      .where(and(eq(meetings.ownerUserId, actor.userId), eq(meetings.clientRequestId, input.clientRequestId)))
      .limit(1)
    return m?.id ?? null
  }
  const already = await existing()
  if (already != null) return already
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(meetings)
        .values({
          title: input.title,
          accountId: input.accountId ?? null,
          status: input.status ?? 'planned',
          meetingDate: input.meetingDate,
          startTime: input.startTime ?? null,
          durationHours: input.durationHours ?? null,
          visitTypeId: input.visitTypeId ?? null,
          location: input.location ?? null,
          agenda: input.agenda ?? null,
          outcomeNotes: input.outcomeNotes ?? null,
          ownerUserId: actor.userId,
          clientRequestId: input.clientRequestId ?? null,
          createdById: actor.userId,
          updatedById: actor.userId,
        })
        .returning({ id: meetings.id })
      // The owner is an internal attendee (07-api §4.6).
      const userIds = [...new Set([actor.userId, ...(input.attendeeUserIds ?? [])])]
      await writeRelations(tx, row.id, { ...input, attendeeUserIds: userIds })
      await writeAudit(tx, {
        table: 'meeting',
        rowId: row.id,
        action: 'insert',
        by: actor.userId,
        changes: { title: input.title, meeting_date: input.meetingDate, account_id: input.accountId ?? null },
      })
      return row.id
    })
  } catch (e) {
    if (isUniqueViolation(e, 'meeting_client_request_uq')) {
      const id = await existing()
      if (id != null) return id
    }
    throw e
  }
}

type MeetingRow = typeof meetings.$inferSelect

async function lockMeeting(tx: Tx, actor: Actor, meetingId: number): Promise<MeetingRow> {
  const [row] = await tx
    .select()
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), editableBy(actor, meetings.ownerUserId)))
    .for('update')
  return row ?? explainMiss(tx, meetings, meetings.id, meetingId, 'Only the person who logged this meeting or a manager can change it.')
}

const MEETING_FIELDS = [
  'title',
  'accountId',
  'status',
  'meetingDate',
  'startTime',
  'durationHours',
  'visitTypeId',
  'location',
  'agenda',
  'outcomeNotes',
] as const

/**
 * Owner or manager (07-api §2). Project and contact links are replaced
 * wholesale; internal (user) attendees are kept.
 */
export async function updateMeeting(
  actor: Actor,
  meetingId: number,
  input: MeetingInput & { expectedUpdatedAt?: string | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await lockMeeting(tx, actor, meetingId)
    assertFresh(before.updatedAt, input.expectedUpdatedAt)
    const next = {
      title: input.title,
      accountId: input.accountId ?? null,
      status: input.status ?? before.status,
      meetingDate: input.meetingDate,
      startTime: input.startTime ?? null,
      durationHours: input.durationHours ?? null,
      visitTypeId: input.visitTypeId ?? null,
      location: input.location ?? null,
      agenda: input.agenda ?? null,
      outcomeNotes: input.outcomeNotes ?? null,
    }
    await tx
      .update(meetings)
      .set({ ...next, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(meetings.id, meetingId))
    await tx.delete(meetingProjects).where(eq(meetingProjects.meetingId, meetingId))
    await tx
      .delete(meetingAttendees)
      .where(and(eq(meetingAttendees.meetingId, meetingId), sql`${meetingAttendees.personId} IS NOT NULL`))
    // Our team is replaced only when the form sent it; the owner always stays.
    if (input.attendeeUserIds !== undefined) {
      await tx
        .delete(meetingAttendees)
        .where(and(eq(meetingAttendees.meetingId, meetingId), sql`${meetingAttendees.userId} IS NOT NULL`))
    }
    const team = input.attendeeUserIds === undefined ? [] : [before.ownerUserId, ...input.attendeeUserIds]
    await writeRelations(tx, meetingId, { ...input, attendeeUserIds: team })
    await writeAudit(tx, {
      table: 'meeting',
      rowId: meetingId,
      action: 'update',
      by: actor.userId,
      changes: diffRow(before, next, MEETING_FIELDS),
    })
  })
}

/** Mark a meeting completed (owner or manager). */
export async function completeMeeting(actor: Actor, meetingId: number): Promise<void> {
  await closeMeeting(actor, meetingId, { status: 'completed' })
}

/**
 * Update a past meeting (design 3.3): what happened to a planned meeting.
 * Owner or manager. Outcome is kept unless a new one is given.
 */
export async function closeMeeting(
  actor: Actor,
  meetingId: number,
  input: { status: Exclude<MeetingStatus, 'planned'>; outcomeNotes?: string | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await lockMeeting(tx, actor, meetingId)
    const next: { status: MeetingStatus; outcomeNotes?: string | null } = { status: input.status }
    if (input.outcomeNotes !== undefined) next.outcomeNotes = input.outcomeNotes
    const changes = diffRow(before, next)
    if (!changes) return
    await tx
      .update(meetings)
      .set({ ...next, updatedById: actor.userId, updatedAt: new Date() })
      .where(eq(meetings.id, meetingId))
    await writeAudit(tx, { table: 'meeting', rowId: meetingId, action: 'update', by: actor.userId, changes })
  })
}
