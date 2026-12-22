'use server'

// G1: authenticate → authorize → validate, in that order.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { completeTask, createTask, reopenTask, updateTask } from '@/lib/data/tasks'
import { runAction, type ActionResult } from '@/lib/action-result'
import { formatDate } from '@/lib/format/date'

const TaskId = z.coerce.number().int().positive()

/**
 * Tick a task (assignee, creator or manager). Ticking an auto reorder
 * follow-up schedules the next one in the same transaction (ADR-0029).
 */
export async function completeTaskAction(
  formData: FormData,
): Promise<ActionResult<{ nextFollowup?: { id: number; dueDate: string } }>> {
  const session = await requireSession()
  const result = await runAction(
    TaskId,
    formData.get('taskId'),
    (taskId) => completeTask(session, taskId),
    (r) => (r.nextFollowup ? `Done. Next reorder follow-up ${formatDate(r.nextFollowup.dueDate, 'weekday')}` : 'Done'),
  )
  // No revalidatePath: it would re-render the list and drop the ticked row,
  // which design 3.4 keeps struck through until the page is left (BUG-7).
  // Dynamic pages refetch on the next visit; the detail page refreshes itself.
  return result
}

/** Undo of a tick (07-api §4.1). */
export async function reopenTaskAction(taskId: number): Promise<ActionResult<void>> {
  const session = await requireSession()
  const result = await runAction(TaskId, taskId, (id) => reopenTask(session, id), 'Task reopened')
  revalidatePath('/tasks')
  revalidatePath(`/tasks/${taskId}`)
  return result
}

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const SaveTask = z.object({
  id: z.number().int().positive().optional(),
  expectedUpdatedAt: z.string().optional(),
  title: z.string().trim().min(1, { message: 'Give the task a title' }).max(255),
  dueDate: IsoDate.nullable().refine((v) => v != null, { message: 'Choose when it is due' }),
  assigneeUserId: z.string().min(1).max(64),
  typeId: z.number().int().positive().nullable(),
  projectId: z.number().int().positive().nullable(),
  accountId: z.number().int().positive().nullable(),
  personId: z.number().int().positive().nullable(),
  description: z.string().trim().max(5000).nullable(),
  status: z.enum(['open', 'in_progress', 'done', 'cancelled']),
})

/** New task or edit task from the dialog (07-api §4.1). */
export async function saveTaskAction(input: unknown): Promise<ActionResult<{ id: number; dueDate: string }>> {
  const session = await requireSession()
  const result = await runAction(
    SaveTask,
    input,
    async (p) => {
      const fields = { ...p, dueDate: p.dueDate! }
      if (p.id != null) {
        await updateTask(session, p.id, { ...fields, expectedUpdatedAt: p.expectedUpdatedAt ?? null })
        return { id: p.id, dueDate: fields.dueDate }
      }
      const id = await createTask(session, fields)
      return { id, dueDate: fields.dueDate }
    },
    (r) => ((input as { id?: number })?.id ? 'Task saved' : `Task added · due ${formatDate(r.dueDate, 'weekday')}`),
  )
  if (result.ok) {
    revalidatePath('/tasks')
    revalidatePath(`/tasks/${result.data.id}`)
  }
  return result
}
