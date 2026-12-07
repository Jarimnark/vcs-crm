'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { createMeeting, updateMeeting } from '@/lib/data/meetings'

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
})

export type NewMeetingInput = z.infer<typeof NewMeetingSchema>

export type SaveMeetingResult =
  | { ok: true; id: number; accountId: number | null }
  | { ok: false; error: string; fields?: Record<string, string> }

export async function saveMeeting(input: unknown): Promise<SaveMeetingResult> {
  'use server'
  const session = await requireSession()
  const parsed = NewMeetingSchema.safeParse(input)
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.')
      if (key && !fields[key]) fields[key] = issue.message
    }
    return { ok: false, error: 'Please fix the highlighted fields.', fields }
  }
  const p = parsed.data
  const meetingId = await createMeeting(session, {
    ...p,
    attendeeUserIds: [session.userId],
  })
  revalidatePath('/meetings')
  if (p.accountId) revalidatePath(`/accounts/${p.accountId}`)
  return {
    ok: true,
    id: meetingId,
    accountId: p.accountId,
  }
}

export async function updateMeetingAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const meetingId = z.coerce.number().int().positive().parse(formData.get('meetingId'))
  const parsed = parseMeetingForm(formData)
  const ok = await updateMeeting(session, meetingId, parsed)
  if (!ok) throw new Error('Meeting not found')
  revalidatePath('/meetings')
  revalidatePath(`/meetings/${meetingId}`)
  if (parsed.accountId) revalidatePath(`/accounts/${parsed.accountId}`)
  redirect(`/meetings/${meetingId}`)
}
