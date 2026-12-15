'use server'

// Project record actions (07-api §4.3, §4.4), called from the dialogs on the
// project page (design 3.3). Each returns an ActionResult; the data layer
// checks who may change what (owner or manager; Reassign managers only).
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { reassignProject, setFollowup, setProgress, setStatus, updateProject } from '@/lib/data/projects'
import { createOrder, voidOrder } from '@/lib/data/orders'
import { runAction, type ActionResult } from '@/lib/action-result'
import { formatDate } from '@/lib/format/date'

const Id = z.number().int().positive()
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const Amount = z
  .string()
  .trim()
  .transform((v) => v.replace(/,/g, ''))
  .pipe(z.string().regex(/^\d+(\.\d{1,2})?$/, { message: 'An amount, e.g. 125000 or 125000.50' }))

function refresh(projectId: number) {
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/projects')
  revalidatePath('/tasks')
}

export async function setProgressAction(input: unknown): Promise<ActionResult<{ previous: number }>> {
  const session = await requireSession()
  const S = z.object({ projectId: Id, progress: z.number().int(), previous: z.number().int() })
  const r = await runAction(
    S,
    input,
    async (p) => {
      await setProgress(session, p.projectId, p.progress)
      return { previous: p.previous }
    },
  )
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}

const WonSchema = z.object({
  projectId: Id,
  wonAmount: Amount,
  progress: z.number().int(),
  followupIntervalDays: z.number().int().min(5, { message: '5 to 365 days' }).max(365, { message: '5 to 365 days' }).nullable(),
})

/** Mark as won (design 3.3): progress 100 unless another step is chosen; a consumable gets its first follow-up. */
export async function markWonAction(input: unknown): Promise<ActionResult<{ firstFollowup?: string }>> {
  const session = await requireSession()
  const r = await runAction(
    WonSchema,
    input,
    async (p) => {
      const out = await setStatus(session, p.projectId, 'won', {
        wonAmount: p.wonAmount,
        progress: p.progress,
        followupIntervalDays: p.followupIntervalDays,
      })
      return { firstFollowup: out.firstFollowup?.dueDate }
    },
    (d) => (d.firstFollowup ? `Marked as won · first follow-up ${formatDate(d.firstFollowup)}` : 'Marked as won'),
  )
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}

const LostSchema = z.object({
  projectId: Id,
  lostReason: z.string().trim().min(1, { message: 'Say why it was lost' }).max(255),
  competitor: z.string().trim().max(255).nullable(),
  lostNote: z.string().trim().max(5000).nullable(),
})

export async function markLostAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  const r = await runAction(
    LostSchema,
    input,
    (p) =>
      setStatus(session, p.projectId, 'lost', {
        lostReason: p.lostReason,
        competitor: p.competitor || null,
        lostNote: p.lostNote || null,
      }).then(() => undefined),
    'Marked as lost',
  )
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}

/** Won or Lost back to Open (a confirm, design 3.3). */
export async function reopenProjectAction(projectId: number): Promise<ActionResult<void>> {
  const session = await requireSession()
  const r = await runAction(Id, projectId, (id) => setStatus(session, id, 'open').then(() => undefined), 'Project reopened')
  if (r.ok) refresh(projectId)
  return r
}

const EditSchema = z.object({
  projectId: Id,
  expectedUpdatedAt: z.string().optional(),
  name: z.string().trim().min(1, { message: 'Give the project a name' }).max(255),
  type: z.enum(['consumable', 'equipment', 'part', 'service']),
  description: z.string().trim().max(5000).nullable(),
  primaryPersonId: Id.nullable(),
  leadSourceId: Id.nullable(),
  expectedAmount: Amount.nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  expectedCloseDate: IsoDate.nullable(),
})

export async function updateProjectAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  const r = await runAction(
    EditSchema,
    input,
    ({ projectId, ...p }) =>
      updateProject(session, projectId, {
        ...p,
        description: p.description || null,
        expectedUpdatedAt: p.expectedUpdatedAt ?? null,
      }),
    'Project saved',
  )
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}

/** Pause or resume the reorder follow-up: one click, Undo in the toast (design 3.3). */
export async function setFollowupAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  const S = z.object({ projectId: Id, intervalDays: z.number().int().min(1).max(365).nullable(), paused: z.boolean() })
  const r = await runAction(
    S,
    input,
    (p) => setFollowup(session, p.projectId, { intervalDays: p.intervalDays, paused: p.paused }),
    (input as { paused?: boolean })?.paused ? 'Follow-up paused' : 'Follow-up resumed',
  )
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}

const OrderSchema = z.object({
  projectId: Id,
  poNumber: z.string().trim().min(1, { message: 'Enter the customer’s PO number' }).max(100),
  poDate: IsoDate,
  amount: Amount,
  sourceQuotationId: Id.nullable(),
})

/** Log a PO (Flow E). It also moves the reorder follow-up when that applies. */
export async function logOrderAction(input: unknown): Promise<ActionResult<{ id: number; followup?: string }>> {
  const session = await requireSession()
  const r = await runAction(
    OrderSchema,
    input,
    async (p) => {
      const out = await createOrder(session, p)
      return { id: out.id, followup: out.followup?.dueDate }
    },
    (d) => (d.followup ? `PO logged · next follow-up ${formatDate(d.followup)}` : 'PO logged'),
  )
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}

const VoidSchema = z.object({
  projectId: Id,
  orderId: Id,
  reason: z.string().trim().min(1, { message: 'Say why the PO is void' }).max(500),
})

/** A PO is never deleted: it stays on record, marked void (02 §7). */
export async function voidOrderAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  const r = await runAction(VoidSchema, input, (p) => voidOrder(session, p.orderId, p.reason), 'PO voided')
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}

const ReassignSchema = z.object({
  projectId: Id,
  ownerUserId: z.string().min(1, { message: 'Choose the new owner' }).max(64),
})

/** Managers only (07-api §4.3). */
export async function reassignProjectAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  const r = await runAction(
    ReassignSchema,
    input,
    (p) => reassignProject(session, p.projectId, p.ownerUserId),
    'Project reassigned',
  )
  if (r.ok) refresh((input as { projectId: number }).projectId)
  return r
}
