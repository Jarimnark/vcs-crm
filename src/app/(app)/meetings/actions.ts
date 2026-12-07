'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { createMeeting, updateMeeting } from '@/lib/data/meetings'
import { createExpense } from '@/lib/data/expenses'

const MeetingSchema = z.object({
  title: z.string().trim().min(1).max(255),
  accountId: z.coerce.number().int().positive().nullable(),
  status: z.enum(['planned', 'completed', 'cancelled', 'no_show']),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  durationHours: z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/).nullable(),
  mode: z.enum(['client_site', 'office', 'online', 'phone']),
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
    mode: formData.get('mode'),
    location: (formData.get('location') as string | null) || null,
    agenda: (formData.get('agenda') as string | null) || null,
    outcomeNotes: (formData.get('outcomeNotes') as string | null) || null,
    projectIds: formData.getAll('projectIds').filter((v) => v !== ''),
    attendeePersonIds: formData.getAll('attendeePersonIds').filter((v) => v !== ''),
  })
}

const ExpenseCaptureSchema = z.object({
  expenseAmount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/).nullable(),
  expenseCategory: z.enum(['travel', 'fuel', 'accommodation', 'entertainment', 'other']).nullable(),
})

export async function createMeetingAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const parsed = parseMeetingForm(formData)
  const expense = ExpenseCaptureSchema.parse({
    expenseAmount: (formData.get('expenseAmount') as string | null) || null,
    expenseCategory: (formData.get('expenseCategory') as string | null) || null,
  })

  const meetingId = await createMeeting(session, {
    ...parsed,
    attendeeUserIds: [session.userId], // the logger attended
  })

  // Optional expense against the visit — skippable, never mandatory (Flow G).
  if (expense.expenseAmount && expense.expenseCategory) {
    await createExpense(session, {
      expenseDate: parsed.meetingDate,
      category: expense.expenseCategory,
      amount: expense.expenseAmount,
      meetingId,
      projectId: parsed.projectIds.length === 1 ? parsed.projectIds[0] : null,
    })
  }

  revalidatePath('/meetings')
  if (parsed.accountId) revalidatePath(`/accounts/${parsed.accountId}`)
  redirect(`/meetings/${meetingId}`)
}

// ---------------------------------------------------------------------------
// Client-driven flow (Slice 5): save meeting, hand back whether an expense
// prompt should open. The "did it happen" rule — status ≠ 'planned' —
// matches docs/07-api.md §4.6.
// ---------------------------------------------------------------------------

const NewMeetingSchema = z.object({
  title: z.string().trim().min(1).max(255),
  accountId: z.coerce.number().int().positive().nullable(),
  status: z.enum(['planned', 'completed', 'cancelled', 'no_show']),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  durationHours: z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/).nullable(),
  mode: z.enum(['client_site', 'office', 'online', 'phone']),
  location: z.string().trim().max(255).nullable(),
  agenda: z.string().trim().max(5000).nullable(),
  outcomeNotes: z.string().trim().max(5000).nullable(),
  projectIds: z.array(z.number().int().positive()),
  attendeePersonIds: z.array(z.number().int().positive()),
})

export type NewMeetingInput = z.infer<typeof NewMeetingSchema>

export type SaveMeetingResult =
  | { ok: true; id: number; askExpense: boolean; accountId: number | null; projectId: number | null }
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
    askExpense: p.status !== 'planned',
    accountId: p.accountId,
    projectId: p.projectIds.length === 1 ? p.projectIds[0] : null,
  }
}

const ExpenseInputSchema = z.object({
  meetingId: z.number().int().positive(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.enum(['travel', 'fuel', 'accommodation', 'entertainment', 'other']),
  amount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/),
  projectId: z.number().int().positive().nullable().optional(),
})

export type SaveExpenseResult = { ok: true } | { ok: false; error: string }

export async function saveExpenseForMeeting(input: unknown): Promise<SaveExpenseResult> {
  'use server'
  const session = await requireSession()
  const parsed = ExpenseInputSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid expense.' }
  }
  const p = parsed.data
  await createExpense(session, {
    expenseDate: p.expenseDate,
    category: p.category,
    amount: p.amount,
    meetingId: p.meetingId,
    projectId: p.projectId ?? null,
  })
  revalidatePath('/meetings')
  revalidatePath(`/meetings/${p.meetingId}`)
  return { ok: true }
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
