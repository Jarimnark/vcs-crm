'use server'

// Accounts and contacts (07-api §4.2, design 3.3). Anyone may create or edit
// an account or a contact (07-api §2); every change is audited. Each action
// returns an ActionResult for the dialogs.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { createAccount, createPerson, updateAccount, updatePerson } from '@/lib/data/accounts'
import { runAction, type ActionResult } from '@/lib/action-result'

const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null)

const mapUrl = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v == null || /^https:\/\/\S+$/.test(v), { message: 'A link starting with https://' })

const AccountFields = {
  name: z.string().trim().min(1, { message: 'Give the account a name' }).max(255),
  province: opt(100),
  address: opt(2000),
  mapUrl,
  phone: opt(50),
  taxId: z
    .string()
    .trim()
    .max(20)
    .nullable()
    .optional()
    // Dashes and spaces are dropped: the Thai tax ID is 13 digits.
    .transform((v) => (v ? v.replace(/[\s-]/g, '') : null) || null)
    .refine((v) => v == null || /^\d{13}$/.test(v), { message: 'The 13-digit tax ID' }),
  taxBranch: opt(100),
}

const NewAccountSchema = z.object({
  ...AccountFields,
  contactName: opt(255),
  contactPosition: opt(255),
  contactPhone: opt(50),
})

export async function createAccountAction(input: unknown): Promise<ActionResult<{ id: number }>> {
  const session = await requireSession()
  return runAction(
    NewAccountSchema,
    input,
    async (a) => {
      const id = await createAccount(session, {
        name: a.name,
        province: a.province,
        address: a.address,
        mapUrl: a.mapUrl,
        phone: a.phone,
        taxId: a.taxId,
        taxBranch: a.taxBranch,
        firstContact: a.contactName ? { name: a.contactName, position: a.contactPosition, phone: a.contactPhone } : null,
      })
      revalidatePath('/accounts')
      return { id }
    },
    () => 'Account created',
  )
}

const EditAccountSchema = z.object({
  accountId: z.number().int().positive(),
  expectedUpdatedAt: z.string().nullable(),
  ...AccountFields,
  defaultCurrency: z.enum(['THB', 'USD', 'EUR']),
  defaultPaymentTerm: opt(255),
})

export async function updateAccountAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession()
  return runAction(
    EditAccountSchema,
    input,
    async ({ accountId, ...a }) => {
      await updateAccount(session, accountId, a)
      revalidatePath('/accounts')
      revalidatePath(`/accounts/${accountId}`)
    },
    () => 'Account saved',
  )
}

const PersonFields = {
  name: z.string().trim().min(1, { message: 'Give the contact a name' }).max(255),
  position: opt(255),
  phone: opt(50),
  email: z
    .string()
    .trim()
    .max(254)
    .nullable()
    .optional()
    .transform((v) => v || null)
    .refine((v) => v == null || z.email().safeParse(v).success, { message: 'An email like name@company.com' }),
  isPrimary: z.boolean(),
}

const NewPersonSchema = z.object({ accountId: z.number().int().positive(), ...PersonFields })

export async function createPersonAction(input: unknown): Promise<ActionResult<{ id: number }>> {
  const session = await requireSession()
  return runAction(
    NewPersonSchema,
    input,
    async (p) => {
      const id = await createPerson(session, p)
      revalidatePath(`/accounts/${p.accountId}`)
      return { id }
    },
    () => 'Contact added',
  )
}

const EditPersonSchema = z.object({ personId: z.number().int().positive(), accountId: z.number().int().positive(), ...PersonFields })

export async function updatePersonAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession()
  return runAction(
    EditPersonSchema,
    input,
    async ({ personId, accountId, ...p }) => {
      await updatePerson(session, personId, p)
      revalidatePath(`/accounts/${accountId}`)
    },
    () => 'Contact saved',
  )
}
