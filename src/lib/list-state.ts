// Remembered list filters (07-api §1.3, §4.9). A bare visit to a list (no
// filters in the address) restores the person's last filters; changing
// filters saves them (ListStateSaver, debounced). "Clear" goes to ?clear=1 so
// it is not immediately undone by the restore. page, size, clear and all
// (My Tasks "show every row") are never saved: they are per visit.
import 'server-only'
import { redirect } from 'next/navigation'
import { getListState, type ListName } from '@/lib/data/settings'

export const NOT_SAVED = new Set(['page', 'size', 'clear', 'all'])

type SP = Record<string, string | string[] | undefined>

/** Redirect a bare list visit to the saved filters, if any. */
export async function restoreListState(userId: string, list: Exclude<ListName, 'pageSize'>, sp: SP, path: string): Promise<void> {
  if ('clear' in sp) return
  const carries = Object.keys(sp).some((k) => !NOT_SAVED.has(k) && sp[k] !== undefined)
  if (carries) return
  const saved = await getListState(userId, list)
  if (!saved) return
  const qs = new URLSearchParams(Object.entries(saved).filter(([k, v]) => !NOT_SAVED.has(k) && v !== '')).toString()
  if (qs) redirect(`${path}?${qs}`)
}
