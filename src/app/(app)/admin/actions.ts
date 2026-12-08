'use server'

// Admin actions. Managers only (07-api §2): the data layer refuses anyone
// else with FORBIDDEN_ACTION, and every change is audited.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import {
  addNoteSnippet,
  addPicklistItem,
  PICKLIST_KINDS,
  resetUserPassword,
  setPicklistItemActive,
  setUserActive,
  setUserRole,
  updateCompany,
  updateNextQuotationNumber,
} from '@/lib/data/admin'
import { getAuditLog, type AuditRowDto } from '@/lib/data/audit'
import { runAction, type ActionResult } from '@/lib/action-result'
import type { Paged } from '@/lib/list'

export async function addPicklistItemAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const kind = z.enum(PICKLIST_KINDS).parse(formData.get('kind'))
  const label = z.string().trim().min(1).max(255).parse(formData.get('label'))
  const codeRaw = ((formData.get('code') as string | null) || '').trim()
  const code = codeRaw !== '' ? codeRaw.slice(0, 50) : label.slice(0, 50)
  await addPicklistItem(session, kind, code, label)
  revalidatePath('/admin/picklists')
}

export async function setPicklistActiveAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const id = z.coerce.number().int().positive().parse(formData.get('id'))
  const active = formData.get('active') === 'true'
  await setPicklistItemActive(session, id, active)
  revalidatePath('/admin/picklists')
}

const CompanySchema = z.object({
  nameTh: z.string().trim().min(1).max(255),
  nameEn: z.string().trim().min(1).max(255),
  addressTh: z.string().trim().min(1).max(2000),
  addressEn: z.string().trim().min(1).max(2000),
  phone: z.string().trim().min(1).max(50),
  taxId: z.string().trim().max(20).nullable(),
  quotationFooterTextTh: z.string().trim().max(2000).nullable(),
  quotationFooterTextEn: z.string().trim().max(2000).nullable(),
  quotationTermsText: z.string().trim().max(20000).nullable(),
  defaultVatRate: z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/),
  dateFormat: z.string().trim().min(1).max(20),
})

export async function saveCompanyAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const parsed = CompanySchema.parse({
    nameTh: formData.get('nameTh'),
    nameEn: formData.get('nameEn'),
    addressTh: formData.get('addressTh'),
    addressEn: formData.get('addressEn'),
    phone: formData.get('phone'),
    taxId: (formData.get('taxId') as string | null) || null,
    quotationFooterTextTh: (formData.get('quotationFooterTextTh') as string | null) || null,
    quotationFooterTextEn: (formData.get('quotationFooterTextEn') as string | null) || null,
    quotationTermsText: (formData.get('quotationTermsText') as string | null) || null,
    defaultVatRate: formData.get('defaultVatRate'),
    dateFormat: formData.get('dateFormat'),
  })
  await updateCompany(session, parsed)
  revalidatePath('/admin/company')
}

/** ADR-0047: forward-only. Manager-only — this moves a customer-visible sequence. */
export async function setNextQuotationNumberAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const next = z.coerce.number().int().positive().parse(formData.get('next'))
  await updateNextQuotationNumber(session, next)
  revalidatePath('/admin/company')
}

export async function addNoteSnippetAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const title = z.string().trim().min(1).max(255).parse(formData.get('title'))
  const category = z
    .enum(['lead_time', 'regulatory', 'terms', 'other'])
    .parse(formData.get('category'))
  const body = z.string().trim().min(1).max(10000).parse(formData.get('body'))
  await addNoteSnippet(session, title, category, body)
  revalidatePath('/admin/snippets')
}

export async function setUserActiveAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const id = z.string().min(1).parse(formData.get('id'))
  const active = formData.get('active') === 'true'
  await setUserActive(session, id, active)
  revalidatePath('/admin/users')
}

export async function setUserRoleAction(formData: FormData): Promise<void> {
  const session = await requireSession()
  const id = z.string().min(1).parse(formData.get('id'))
  const role = z.enum(['ceo', 'finance', 'sales_engineer', 'sales_manager']).parse(formData.get('role'))
  await setUserRole(session, id, role)
  revalidatePath('/admin/users')
}

/**
 * Managers only. The temporary password is returned once, shown once in the
 * dialog, and never logged or stored in clear (07-api §4.8).
 */
export async function resetUserPasswordAction(userId: string): Promise<ActionResult<{ temporaryPassword: string }>> {
  const session = await requireSession()
  return runAction(z.string().min(1).max(64), userId, (id) => resetUserPassword(session, id))
}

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
