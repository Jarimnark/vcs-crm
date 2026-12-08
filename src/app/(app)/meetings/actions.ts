'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { completeMeeting, createMeeting, updateMeeting } from '@/lib/data/meetings'
import { runAction, type ActionResult } from '@/lib/action-result'

const MeetingSchema = z.object({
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
  projectIds: z.array(z.coerce.number().int().positive()),
  attendeePersonIds: z.array(z.coerce.number().int().positive()),
})

function parseMeetingForm(formData: FormData) {
  return MeetingSchema.parse({
    title: formData.get('title'),
    accountId: (formData.get('accountId') as string | null) || null,
    status: formData.get('status'),
    meetingDate: formData.get('meetingDate'),
    startTime: (formData.get('startTime') as string | null) || null,
    durationHours: (formData.get('durationHours') as string | null) || null,
    visitTypeId: (formData.get('visitTypeId') as string | null) || null,
    location: (formData.get('location') as string | null) || null,
    agenda: (formData.get('agenda') as string | null) || null,
    outcomeNotes: (formData.get('outcomeNotes') as string | null) || null,
    projectIds: formData.getAll('projectIds').filter((v) => v !== ''),
    attendeePersonIds: formData.getAll('attendeePersonIds').filter((v) => v !== ''),
  })
}

export async function createMeetingAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const parsed = parseMeetingForm(formData)

  const meetingId = await createMeeting(session, {
    ...parsed,
    attendeeUserIds: [session.userId], // the logger attended
  })

  revalidatePath('/meetings')
  if (parsed.accountId) revalidatePath(`/accounts/${parsed.accountId}`)
  redirect(`/meetings/${meetingId}`)
}

// ---------------------------------------------------------------------------
// Client-driven flow: save the meeting and return its id. The expense prompt
// that used to follow is gone with expenses (ADR-0053 N11).
// ---------------------------------------------------------------------------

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
  clientRequestId: z.uuid().nullable().optional(),
})

export type NewMeetingInput = z.infer<typeof NewMeetingSchema>

/** Log a meeting from the client form. Idempotent by clientRequestId (07-api §4.6). */
export async function saveMeeting(input: unknown): Promise<ActionResult<{ id: number; accountId: number | null }>> {
  const session = await requireSession()
  const result = await runAction(
    NewMeetingSchema,
    input,
    async (p) => ({ id: await createMeeting(session, p), accountId: p.accountId }),
    'Meeting logged',
  )
  if (result.ok) {
    revalidatePath('/meetings')
    if (result.data.accountId) revalidatePath(`/accounts/${result.data.accountId}`)
  }
  return result
}

/** Owner or manager (07-api §4.6). */
export async function completeMeetingAction(meetingId: number): Promise<ActionResult<void>> {
  const session = await requireSession()
  const result = await runAction(
    z.number().int().positive(),
    meetingId,
    (id) => completeMeeting(session, id),
    'Meeting marked completed',
  )
  revalidatePath('/meetings')
  revalidatePath(`/meetings/${meetingId}`)
  return result
}

export async function updateMeetingAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const meetingId = z.coerce.number().int().positive().parse(formData.get('meetingId'))
  const parsed = parseMeetingForm(formData)
  await updateMeeting(session, meetingId, {
    ...parsed,
    expectedUpdatedAt: (formData.get('expectedUpdatedAt') as string | null) || null,
  })
  revalidatePath('/meetings')
  revalidatePath(`/meetings/${meetingId}`)
  if (parsed.accountId) revalidatePath(`/accounts/${parsed.accountId}`)
  redirect(`/meetings/${meetingId}`)
}
