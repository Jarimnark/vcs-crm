// The Mine / Everyone / a person select for list pages (07-api §2). Until
// the Scope switch lands (phase 6) it rides on ListFilters. The "any" option
// shows the role's default so the select never lies about what is listed.
import 'server-only'
import type { FilterSelectDef } from '@/components/vcs/list-filters'
import { isManagerRole, type Actor } from '@/lib/permissions'

export function ownerFilter(
  actor: Actor,
  users: { id: string; name: string }[],
  key = 'owner',
  label = 'Owner',
): FilterSelectDef {
  return {
    key,
    label,
    anyLabel: isManagerRole(actor.role) ? 'Everyone' : 'Mine',
    options: [
      isManagerRole(actor.role) ? { value: 'me', label: 'Mine' } : { value: 'all', label: 'Everyone' },
      ...users.filter((u) => u.id !== actor.userId).map((u) => ({ value: u.id, label: u.name })),
    ],
  }
}
