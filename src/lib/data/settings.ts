// Remembered list state per person (07-api §4.9, 02 §3.5). Validated on
// read, never trusted: a stored value that no longer parses is dropped.
import 'server-only'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db'
import { userSettings } from '@/db/schema'

const filters = z.record(z.string(), z.string().max(200)).refine((r) => Object.keys(r).length <= 20)

export const LIST_STATE_SCHEMAS = {
  tasks: filters,
  projects: filters,
  accounts: filters,
  meetings: filters,
  reports: filters,
  pageSize: z.union([z.literal(25), z.literal(50), z.literal(100)]),
} as const

export type ListName = keyof typeof LIST_STATE_SCHEMAS
export type ListState<L extends ListName> = z.infer<(typeof LIST_STATE_SCHEMAS)[L]>

const key = (list: ListName) => `list.${list}`

export async function getListState<L extends ListName>(userId: string, list: L): Promise<ListState<L> | null> {
  const rows = await db
    .select({ value: userSettings.value })
    .from(userSettings)
    .where(and(eq(userSettings.userId, userId), eq(userSettings.key, key(list))))
    .limit(1)
  if (!rows[0]) return null
  const parsed = LIST_STATE_SCHEMAS[list].safeParse(rows[0].value)
  return parsed.success ? (parsed.data as ListState<L>) : null
}

/** Throws a ZodError for a bad value; the action turns it into VALIDATION. */
export async function saveListState<L extends ListName>(userId: string, list: L, value: unknown): Promise<void> {
  const parsed = LIST_STATE_SCHEMAS[list].parse(value)
  await db
    .insert(userSettings)
    .values({ userId, key: key(list), value: parsed })
    .onConflictDoUpdate({ target: [userSettings.userId, userSettings.key], set: { value: parsed } })
}
