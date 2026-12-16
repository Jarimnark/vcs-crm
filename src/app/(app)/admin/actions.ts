'use server'

// Admin actions (07-api §4.8). Managers only (07-api §2): the data layer
// refuses anyone else with FORBIDDEN_ACTION, and every change is audited.
// Each returns an ActionResult for the dialogs and inline rows.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import {
  addPicklistItem,
  createUser,
  movePicklistItem,
  PICKLIST_KINDS,
  picklistCode,
  renamePicklistItem,
  resetUserPassword,
  saveNoteSnippet,
  setNoteSnippetActive,
  setPicklistItemActive,
  setUserActive,
  updateCompany,
  updateUser,
} from '@/lib/data/admin'
import { getAuditLog, type AuditRowDto } from '@/lib/data/audit'
import { runAction, type ActionResult } from '@/lib/action-result'
import type { Paged } from '@/lib/list'

const label = z.string().trim().min(1, { message: 'Type the value' }).max(255)

/* ---------- Picklists ---------- */

export async function addPicklistItemAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession()
  return runAction(
    z.object({ kind: z.enum(PICKLIST_KINDS), label }),
    input,
    async ({ kind, label }) => {
      await addPicklistItem(session, kind, picklistCode(label), label)
      revalidatePath('/admin/picklists')
    },
    'Value added',
  )
}

export async function renamePicklistItemAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession()
  return runAction(
    z.object({ id: z.number().int().positive(), label }),
    input,
    async ({ id, label }) => {
      await renamePicklistItem(session, id, label)
      revalidatePath('/admin/picklists')
    },
    'Renamed',
  )
}

export async function movePicklistItemAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession()
  return runAction(z.object({ id: z.number().int().positive(), direction: z.enum(['up', 'down']) }), input, async ({ id, direction }) => {
    await movePicklistItem(session, id, direction)
    revalidatePath('/admin/picklists')
  })
}

export async function setPicklistActiveAction(input: unknown): Promise<ActionResult<boolean>> {
  const session = await requireSession()
  return runAction(
    z.object({ id: z.number().int().positive(), active: z.boolean() }),
    input,
    async ({ id, active }) => {
      await setPicklistItemActive(session, id, active)
      revalidatePath('/admin/picklists')
      return active
    },
    (active) => (active ? 'Value restored' : 'Value retired: old records still show it'),
  )
}

/* ---------- Company ---------- */

const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null)

const CompanySchema = z.object({
  nameTh: z.string().trim().min(1, { message: 'The Thai name prints on quotations' }).max(255),
  nameEn: z.string().trim().min(1, { message: 'The English name prints on quotations' }).max(255),
  addressTh: z.string().trim().min(1, { message: 'The Thai address prints on quotations' }).max(2000),
  addressEn: z.string().trim().min(1, { message: 'The English address prints on quotations' }).max(2000),
  phone: z.string().trim().min(1, { message: 'A phone number' }).max(50),
  taxId: opt(20),
  quotationFooterTextTh: opt(2000),
  quotationFooterTextEn: opt(2000),
  quotationTermsText: opt(20000),
  defaultVatRate: z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/, { message: 'A rate like 7 or 7.00' }),
  dateFormat: z.string().trim().min(1).max(20),
  marginWarnPct: z
    .string()
    .trim()
    .regex(/^\d{1,2}(\.\d{1,2})?$/, { message: 'A percent from 0 to 99.99' }),
})

export async function saveCompanyAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession()
  return runAction(
    CompanySchema,
    input,
    async (c) => {
      await updateCompany(session, c)
      revalidatePath('/admin/company')
    },
    'Company settings saved',
  )
}

/* ---------- Snippets ---------- */

const SnippetSchema = z.object({
  id: z.number().int().positive().nullable(),
  title: z.string().trim().min(1, { message: 'Give it a title' }).max(255),
  category: z.enum(['lead_time', 'regulatory', 'terms', 'other']),
  body: z.string().trim().min(1, { message: 'Type the text' }).max(10000),
})

export async function saveSnippetAction(input: unknown): Promise<ActionResult<{ id: number }>> {
  const session = await requireSession()
  return runAction(
    SnippetSchema,
    input,
    async (s) => {
      const id = await saveNoteSnippet(session, s)
      revalidatePath('/admin/snippets')
      return { id, isNew: s.id == null }
    },
    (r) => ((r as { isNew?: boolean }).isNew ? 'Snippet added' : 'Snippet saved'),
  )
}

export async function setSnippetActiveAction(input: unknown): Promise<ActionResult<boolean>> {
  const session = await requireSession()
  return runAction(
    z.object({ id: z.number().int().positive(), active: z.boolean() }),
    input,
    async ({ id, active }) => {
      await setNoteSnippetActive(session, id, active)
      revalidatePath('/admin/snippets')
      return active
    },
    (active) => (active ? 'Snippet restored' : 'Snippet retired'),
  )
}

/* ---------- Users ---------- */

const UserSchema = z.object({
  name: z.string().trim().min(1, { message: 'Type the name' }).max(255),
  email: z.email({ message: 'An email like name@vcs.co.th' }).max(254),
  role: z.enum(['sales_engineer', 'sales_manager', 'finance', 'ceo'], { message: 'Choose the role' }),
  phoneMobile: opt(50),
})

/** The first password is returned once for the manager to share; never logged. */
export async function createUserAction(input: unknown): Promise<ActionResult<{ id: string; temporaryPassword: string }>> {
  const session = await requireSession()
  return runAction(UserSchema, input, async (u) => {
    const r = await createUser(session, u)
    revalidatePath('/admin/users')
    return r
  })
}

export async function updateUserAction(input: unknown): Promise<ActionResult> {
  const session = await requireSession()
  return runAction(
    UserSchema.extend({ id: z.string().min(1).max(64) }),
    input,
    async ({ id, ...u }) => {
      await updateUser(session, id, u)
      revalidatePath('/admin/users')
    },
    'User saved',
  )
}

export async function setUserActiveAction(input: unknown): Promise<ActionResult<boolean>> {
  const session = await requireSession()
  return runAction(
    z.object({ id: z.string().min(1).max(64), active: z.boolean() }),
    input,
    async ({ id, active }) => {
      await setUserActive(session, id, active)
      revalidatePath('/admin/users')
      return active
    },
    (active) => (active ? 'User can sign in again' : 'User deactivated and signed out'),
  )
}

/**
 * Managers only. The temporary password is returned once, shown once in the
 * dialog, and never logged or stored in clear (07-api §4.8).
 */
export async function resetUserPasswordAction(userId: string): Promise<ActionResult<{ temporaryPassword: string }>> {
  const session = await requireSession()
  return runAction(z.string().min(1).max(64), userId, (id) => resetUserPassword(session, id))
}

/* ---------- Audit log ---------- */

const AuditQuery = z.object({
  table: z.string().max(40).optional(),
  rowId: z.string().max(64).optional(),
  userId: z.string().max(64).optional(),
  page: z.number().int().positive().optional(),
})

/** Managers only (07-api §4.8). */
export async function getAuditLogAction(input: unknown): Promise<ActionResult<Paged<AuditRowDto>>> {
  const session = await requireSession()
  return runAction(AuditQuery, input, (q) => getAuditLog(session, q))
}
