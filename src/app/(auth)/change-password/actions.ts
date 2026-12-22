'use server'

// Change my password (design 3.3 "Change password"): forced after a reset
// or for a new user; anyone may also use it. Other sign-ins end.
import { z } from 'zod'
import { currentSessionToken, requireSession } from '@/lib/session'
import { changeOwnPassword } from '@/lib/data/admin'
import { runAction, type ActionResult } from '@/lib/action-result'

const Schema = z
  .object({
    password: z.string().min(8, { message: 'At least 8 characters' }).max(128, { message: 'At most 128 characters' }),
    repeat: z.string(),
  })
  .refine((v) => v.password === v.repeat, { path: ['repeat'], message: 'The two passwords differ' })

export async function changePasswordAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession({ allowPasswordChange: true })
  const token = await currentSessionToken()
  return runAction(Schema, input, async ({ password }) => {
    await changeOwnPassword(session, password, token)
  }, 'Password changed')
}
