'use server'

// Remembered list filters (07-api §4.9), saved debounced from the client.
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { DomainError, runAction, type ActionResult } from '@/lib/action-result'
import { LIST_STATE_SCHEMAS, saveListState, type ListName } from '@/lib/data/settings'

const Input = z.object({
  list: z.enum(Object.keys(LIST_STATE_SCHEMAS) as [ListName, ...ListName[]]),
  value: z.unknown(),
})

export async function saveListStateAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  return runAction(Input, input, async ({ list, value }) => {
    const parsed = LIST_STATE_SCHEMAS[list].safeParse(value)
    if (!parsed.success) throw new DomainError('VALIDATION', 'Not a valid list state.')
    await saveListState(session.userId, list, parsed.data)
  })
}
