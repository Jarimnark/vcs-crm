'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { reassignProject, setFollowup, setProgress, setStatus, updateProject } from '@/lib/data/projects'
import { createOrder, voidOrder } from '@/lib/data/orders'
import { runAction, type ActionResult } from '@/lib/action-result'

export async function setProgressAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const projectId = z.coerce.number().int().positive().parse(formData.get('projectId'))
  const progress = z.coerce.number().int().parse(formData.get('progress'))
  await setProgress(session, projectId, progress)
  revalidatePath(`/projects/${projectId}`)
}

export async function setStatusAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const projectId = z.coerce.number().int().positive().parse(formData.get('projectId'))
  const status = z.enum(['open', 'won', 'lost']).parse(formData.get('status'))

  // Won requires the real amount — a simple field on the project (review
  // round 1, KK's call). Orders still track individual POs separately.
  const wonAmount =
    status === 'won'
      ? z
          .string()
          .trim()
          .regex(/^\d+(\.\d{1,2})?$/, 'Won needs the real amount')
          .parse(formData.get('wonAmount'))
      : null

  // Flow E: the Won moment is when the engineer knows the ordering rhythm.
  const interval = ((formData.get('wonIntervalDays') as string | null) || '').trim()
  await setStatus(session, projectId, status, {
    lostReason: (formData.get('lostReason') as string | null) || null,
    lostNote: (formData.get('lostNote') as string | null) || null,
    competitor: (formData.get('competitor') as string | null) || null,
    wonAmount,
    followupIntervalDays:
      status === 'won' && interval ? z.coerce.number().int().min(5).max(365).parse(interval) : null,
  })
  revalidatePath(`/projects/${projectId}`)
}

const EditProjectSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(255),
  primaryPersonId: z.coerce.number().int().positive().nullable(),
  expectedAmount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/).nullable(),
  expectedCloseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
})

export async function updateProjectAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const parsed = EditProjectSchema.parse({
    projectId: formData.get('projectId'),
    name: formData.get('name'),
    primaryPersonId: (formData.get('primaryPersonId') as string | null) || null,
    expectedAmount: (formData.get('expectedAmount') as string | null) || null,
    expectedCloseDate: (formData.get('expectedCloseDate') as string | null) || null,
  })
  await updateProject(session, parsed.projectId, {
    ...parsed,
    expectedUpdatedAt: (formData.get('expectedUpdatedAt') as string | null) || null,
  })
  revalidatePath(`/projects/${parsed.projectId}`)
  revalidatePath('/projects')
  redirect(`/projects/${parsed.projectId}`)
}

// The reorder loop controls (ADR-0029, K3): interval + pause.
export async function setFollowupAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const projectId = z.coerce.number().int().positive().parse(formData.get('projectId'))
  const raw = (formData.get('intervalDays') as string | null) || null
  const intervalDays = raw ? z.coerce.number().int().min(1).max(999).parse(raw) : null
  const paused = formData.get('paused') === 'on'
  await setFollowup(session, projectId, { intervalDays, paused })
  revalidatePath(`/projects/${projectId}`)
}

const NewOrderSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  poNumber: z.string().trim().min(1).max(100),
  poDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/),
})

// Logging an order is three fields plus a date (Flow E) — it also resets
// the follow-up clock, which is what the engineer actually wants.
export async function createOrderAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const parsed = NewOrderSchema.parse({
    projectId: formData.get('projectId'),
    poNumber: formData.get('poNumber'),
    poDate: formData.get('poDate'),
    amount: formData.get('amount'),
  })
  await createOrder(session, parsed)
  revalidatePath(`/projects/${parsed.projectId}`)
}

export async function voidOrderAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const projectId = z.coerce.number().int().positive().parse(formData.get('projectId'))
  const orderId = z.coerce.number().int().positive().parse(formData.get('orderId'))
  // The current page has no reason field yet; the Void PO dialog (phase 8) asks for one.
  const reason = ((formData.get('reason') as string | null) || '').trim() || 'Voided from the project page'
  await voidOrder(session, orderId, reason)
  revalidatePath(`/projects/${projectId}`)
}

const ReassignSchema = z.object({
  projectId: z.number().int().positive(),
  ownerUserId: z.string().min(1).max(64),
})

/** Managers only (07-api §4.3). */
export async function reassignProjectAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  const result = await runAction(
    ReassignSchema,
    input,
    (p) => reassignProject(session, p.projectId, p.ownerUserId),
    'Project reassigned',
  )
  if (result.ok) {
    const { projectId } = ReassignSchema.parse(input)
    revalidatePath(`/projects/${projectId}`)
    revalidatePath('/projects')
  }
  return result
}
