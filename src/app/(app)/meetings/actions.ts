'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { closeMeeting, createMeeting, updateMeeting } from '@/lib/data/meetings'
import { runAction, type ActionResult } from '@/lib/action-result'

const NewMeetingSchema = z.object({
  title: z.string().trim().min(1).max(255),
  accountId: z.coerce.number().int().positive().nullable(),
  status: z.enum(['planned', 'completed', 'cancelled', 'no_show']),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  durationHours: z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/).nullable(),
  visitTypeId: z.coerce.number().int().positive().nullable(),
  location: z.string().trim().max(255).nullable(),
  agenda: z.string().trim().max(5000).nullable(),
  outcomeNotes: z.string().trim().max(5000).nullable(),
  projectIds: z.array(z.number().int().positive()),
  attendeePersonIds: z.array(z.number().int().positive()),
  attendeeUserIds: z.array(z.string().min(1).max(64)).max(50).optional(),
  clientRequestId: z.uuid().nullable().optional(),
})

const CloseMeeting = z.object({
  meetingId: z.number().int().positive(),
  status: z.enum(['completed', 'cancelled', 'no_show']),
  outcomeNotes: z.string().trim().max(4000).nullable(),
})

/** Update a past meeting: Completed, Cancelled or No-show, plus what happened (design 3.3). */
export async function closeMeetingAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  const result = await runAction(
    CloseMeeting,
    input,
    ({ meetingId, status, outcomeNotes }) => closeMeeting(session, meetingId, { status, outcomeNotes: outcomeNotes || null }),
    'Meeting updated',
  )
  revalidatePath('/meetings')
  if (result.ok) revalidatePath(`/meetings/${(input as { meetingId: number }).meetingId}`)
  return result
}

const SaveMeeting = NewMeetingSchema.extend({
  id: z.number().int().positive().optional(),
  expectedUpdatedAt: z.string().optional(),
  title: z.string().trim().min(1, { message: 'Give the meeting a title' }).max(255),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Choose the date' }),
  durationHours: z
    .string()
    .trim()
    .regex(/^\d{1,2}(\.\d{1,2})?$/, { message: 'Hours, e.g. 1.5' })
    .refine((v) => Number(v) > 0 && Number(v) <= 12, { message: 'Between 0.5 and 12 hours' })
    .nullable(),
})

/** Log a meeting or save an edit, from the dialog (07-api §4.6). */
export async function saveMeetingAction(input: unknown): Promise<ActionResult<{ id: number; accountId: number | null }>> {
  const session = await requireSession()
  const result = await runAction(
    SaveMeeting,
    input,
    async (p) => {
      const { id, expectedUpdatedAt, ...fields } = p
      if (id != null) {
        await updateMeeting(session, id, { ...fields, expectedUpdatedAt: expectedUpdatedAt ?? null })
        return { id, accountId: p.accountId }
      }
      return { id: await createMeeting(session, fields), accountId: p.accountId }
    },
    () => ((input as { id?: number })?.id ? 'Meeting saved' : 'Meeting logged'),
  )
  if (result.ok) {
    revalidatePath('/meetings')
    revalidatePath(`/meetings/${result.data.id}`)
    if (result.data.accountId) revalidatePath(`/accounts/${result.data.accountId}`)
  }
  return result
}
