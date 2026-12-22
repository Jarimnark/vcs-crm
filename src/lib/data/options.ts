// Small id+label option lists for select inputs. Fields only (G2) — never
// whole rows.
import 'server-only'
import { and, asc, eq } from 'drizzle-orm'
import { editableBy, type Actor } from '@/lib/permissions'
import { db } from '@/lib/db'
import { accounts, people, picklists, projects, users, type PicklistKind } from '@/db/schema'

export interface AccountOption {
  id: number
  name: string
}
export interface ProjectOption {
  id: number
  name: string
  accountId: number
  status: string
}
export interface PersonOption {
  id: number
  name: string
  accountId: number
}
export interface UserOption {
  id: string
  name: string
}
export interface PicklistOption {
  id: number
  label: string
}

export async function listAccountOptions(): Promise<AccountOption[]> {
  return db.select({ id: accounts.id, name: accounts.name }).from(accounts).orderBy(asc(accounts.name))
}

export async function listProjectOptions(): Promise<ProjectOption[]> {
  return db
    .select({ id: projects.id, name: projects.name, accountId: projects.accountId, status: projects.status })
    .from(projects)
    .orderBy(asc(projects.name))
}

export async function listPersonOptions(): Promise<PersonOption[]> {
  return db
    .select({ id: people.id, name: people.name, accountId: people.accountId })
    .from(people)
    .orderBy(asc(people.name))
}

export async function listUserOptions(): Promise<UserOption[]> {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.active, true))
    .orderBy(asc(users.name))
}

export async function listPicklistOptions(kind: PicklistKind): Promise<PicklistOption[]> {
  return db
    .select({ id: picklists.id, label: picklists.label })
    .from(picklists)
    // Active only (07-api §3.10): a retired value still renders on old records
    // through its join, but is no longer offered.
    .where(and(eq(picklists.kind, kind), eq(picklists.isActive, true)))
    .orderBy(asc(picklists.sortOrder), asc(picklists.label))
}

export interface TaskFormOptions {
  accounts: AccountOption[]
  projects: ProjectOption[]
  people: PersonOption[]
  users: UserOption[]
  types: PicklistOption[]
}

/** Everything the task dialog offers, in one round trip. */
export async function loadTaskFormOptions(): Promise<TaskFormOptions> {
  const [accounts, projects, people, users, types] = await Promise.all([
    listAccountOptions(),
    listProjectOptions(),
    listPersonOptions(),
    listUserOptions(),
    listPicklistOptions('task_type'),
  ])
  return { accounts, projects, people, users, types }
}

export interface MeetingFormOptions {
  accounts: AccountOption[]
  projects: ProjectOption[]
  people: PersonOption[]
  visitTypes: PicklistOption[]
  /** For "Our team"; the owner (`me` on a new meeting) is always in and not offered. */
  users: UserOption[]
  me: string
}

/** Everything the Log meeting dialog offers. */
export async function loadMeetingFormOptions(me: string): Promise<MeetingFormOptions> {
  const [accounts, projects, people, visitTypes, users] = await Promise.all([
    listAccountOptions(),
    listProjectOptions(),
    listPersonOptions(),
    listPicklistOptions('visit_type'),
    listUserOptions(),
  ])
  return { accounts, projects, people, visitTypes, users, me }
}

export interface ProjectFormOptions {
  accounts: AccountOption[]
  people: PersonOption[]
  users: UserOption[]
  leadSources: PicklistOption[]
}

/** New / Edit project, Reassign (design 3.3). */
export async function loadProjectFormOptions(): Promise<ProjectFormOptions> {
  const [accounts, people, users, leadSources] = await Promise.all([
    listAccountOptions(),
    listPersonOptions(),
    listUserOptions(),
    listPicklistOptions('lead_source'),
  ])
  return { accounts, people, users, leadSources }
}

/** + New → Document: every account and the projects the reader may file to (ADR-0056). */
export async function loadUploadOptions(actor: Actor): Promise<{
  accounts: AccountOption[]
  projects: { id: number; name: string; projectNo: string; accountId: number }[]
}> {
  const [accountRows, projectRows] = await Promise.all([
    listAccountOptions(),
    db
      .select({ id: projects.id, name: projects.name, projectNo: projects.projectNo, accountId: projects.accountId })
      .from(projects)
      .where(editableBy(actor, projects.ownerUserId))
      .orderBy(asc(projects.name)),
  ])
  return { accounts: accountRows, projects: projectRows }
}
