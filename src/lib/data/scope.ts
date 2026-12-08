// "Mine / Everyone / a person" on lists (07-api §2): a default, not a
// permission. A salesperson starts on Mine, a manager on Everyone; anyone
// may widen or narrow it.
import { isManagerRole, type Actor } from '@/lib/permissions'

export type OwnerParam = 'me' | 'all' | (string & {})

/** The user id to filter on, or null for everyone. */
export function resolveOwner(actor: Actor, param?: OwnerParam | null): string | null {
  if (param === 'all') return null
  if (param === 'me') return actor.userId
  if (param) return param
  return isManagerRole(actor.role) ? null : actor.userId
}

/** Parse a `?owner=` search param: me, all, or a user id. */
export function parseOwnerParam(raw: string | string[] | undefined): OwnerParam | undefined {
  const v = Array.isArray(raw) ? raw[0] : raw
  if (!v) return undefined
  return /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : undefined
}
