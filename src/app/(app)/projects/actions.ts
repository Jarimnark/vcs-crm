'use server'

// Flow B: create a project from anywhere — pick an existing account or type
// a new account name and it is created inline (never block on missing
// reference data). The New project dialog (design 3.3) calls this.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { createProject } from '@/lib/data/projects'
import { runAction, type ActionResult } from '@/lib/action-result'

const NewProjectSchema = z
  .object({
    accountId: z.number().int().positive().nullable(),
    newAccountName: z.string().trim().max(255).nullable(),
    name: z.string().trim().min(1, { message: 'Give the project a name' }).max(255),
    type: z.enum(['consumable', 'equipment', 'part', 'service'], { message: 'Choose the type' }),
    description: z.string().trim().max(5000).nullable(),
    contactName: z.string().trim().max(255).nullable(),
    contactPhone: z.string().trim().max(50).nullable(),
  })
  .refine((p) => p.accountId != null || Boolean(p.newAccountName), {
    path: ['accountId'],
    message: 'Choose an account or type a new name',
  })

export async function createProjectAction(input: unknown): Promise<ActionResult<{ id: number; accountId: number; projectNo: string }>> {
  const session = await requireSession()
  return runAction(
    NewProjectSchema,
    input,
    async (p) => {
      const { id, accountId, projectNo } = await createProject(session, {
        accountId: p.accountId,
        newAccountName: p.accountId ? null : p.newAccountName,
        name: p.name,
        type: p.type,
        description: p.description || null,
        contact: p.contactName ? { name: p.contactName, phone: p.contactPhone } : null,
      })
      revalidatePath('/projects')
      revalidatePath(`/accounts/${accountId}`)
      return { id, accountId, projectNo }
    },
    (r) => `Project ${r.projectNo} created`,
  )
}
