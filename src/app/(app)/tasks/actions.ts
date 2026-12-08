'use server'

// G1: authenticate → authorize → validate, in that order.
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { completeTask, createTask, reopenTask, updateTask } from '@/lib/data/tasks'
import { runAction, type ActionResult } from '@/lib/action-result'
import { formatDate } from '@/lib/format/date'

const TaskSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(5000).nullable(),
  typeId: z.coerce.number().int().positive().nullable(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  // Optional: empty / missing → the DAL defaults to the caller.
  assigneeUserId: z.string().optional(),
  projectId: z.coerce.number().int().positive().nullable(),
  accountId: z.coerce.number().int().positive().nullable(),
  personId: z.coerce.number().int().positive().nullable(),
})

function parseTaskForm(formData: FormData) {
  const rawAssignee = formData.get('assigneeUserId') as string | null
  return TaskSchema.parse({
    title: formData.get('title'),
    description: (formData.get('description') as string | null) || null,
    typeId: (formData.get('typeId') as string | null) || null,
    dueDate: (formData.get('dueDate') as string | null) || null,
    assigneeUserId: rawAssignee ? rawAssignee : undefined,
    projectId: (formData.get('projectId') as string | null) || null,
    accountId: (formData.get('accountId') as string | null) || null,
    personId: (formData.get('personId') as string | null) || null,
  })
}

export async function createTaskAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const parsed = parseTaskForm(formData)
  const id = await createTask(session, parsed)
  revalidatePath('/tasks')
  redirect(`/tasks/${id}`)
}

export async function updateTaskAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const taskId = z.coerce.number().int().positive().parse(formData.get('taskId'))
  const status = z.enum(['open', 'in_progress', 'done', 'cancelled']).parse(formData.get('status'))
  const parsed = parseTaskForm(formData)
  const expectedUpdatedAt = (formData.get('expectedUpdatedAt') as string | null) || null
  await updateTask(session, taskId, { ...parsed, status, expectedUpdatedAt })
  revalidatePath('/tasks')
  revalidatePath(`/tasks/${taskId}`)
  redirect(`/tasks/${taskId}`)
}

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
  revalidatePath('/tasks')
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
