'use server'

// Documents (07-api §4.5, ADR-0056). Step 2 of an upload: claim the files
// sent to /api/upload and file them to an account, optionally to one of its
// projects. Change type/date and remove are separate actions.
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { DomainError, runAction, type ActionResult } from '@/lib/action-result'
import { fileDocuments, removeDocument, updateDocument } from '@/lib/data/documents'
import { claimUploads, deleteMediaFile, UploadClaimError } from '@/lib/media'

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const FileInput = z.object({
  accountId: z.number().int().positive(),
  projectId: z.number().int().positive().nullable().optional(),
  typeId: z.number().int().positive({ message: 'Choose a document type' }),
  issueDate: IsoDate.nullable().optional(),
  uploadIds: z.array(z.uuid()).min(1, { message: 'Add at least one file' }).max(20),
})

function revalidateFor(accountId: number, projectId?: number | null) {
  revalidatePath(`/accounts/${accountId}`)
  if (projectId) revalidatePath(`/projects/${projectId}`)
}

export async function fileDocumentsAction(input: unknown): Promise<ActionResult<{ ids: number[] }>> {
  const session = await requireSession()
  return runAction(
    FileInput,
    input,
    async (p) => {
      let claimed: Awaited<ReturnType<typeof claimUploads>>
      try {
        claimed = await claimUploads(p.uploadIds, session.userId)
      } catch (e) {
        if (e instanceof UploadClaimError) throw new DomainError('PRECONDITION', e.message, { files: e.message })
        throw e
      }
      try {
        const r = await fileDocuments(session, { ...p, files: claimed.files })
        revalidateFor(p.accountId, p.projectId)
        return { ids: r.ids, toProject: r.toProject }
      } catch (e) {
        await claimed.undo() // files go back to tmp/ so the dialog can retry
        throw e
      }
    },
    (r) => {
      const n = r.ids.length
      return `${n} document${n === 1 ? '' : 's'} filed to the ${r.toProject ? 'project' : 'account'}`
    },
  ).then((r) => (r.ok ? { ...r, data: { ids: r.data.ids } } : r))
}

const UpdateInput = z.object({
  id: z.number().int().positive(),
  typeId: z.number().int().positive(),
  issueDate: IsoDate.nullable().optional(),
  accountId: z.number().int().positive(),
  projectId: z.number().int().positive().nullable().optional(),
})

export async function updateDocumentAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  return runAction(
    UpdateInput,
    input,
    async (p) => {
      await updateDocument(session, p.id, { typeId: p.typeId, issueDate: p.issueDate ?? null })
      revalidateFor(p.accountId, p.projectId)
    },
    'Document updated',
  )
}

const RemoveInput = z.object({
  id: z.number().int().positive(),
  accountId: z.number().int().positive(),
  projectId: z.number().int().positive().nullable().optional(),
})

/** Confirmed in the UI, not undoable (07-api §1.2): the file is deleted. */
export async function removeDocumentAction(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession()
  return runAction(
    RemoveInput,
    input,
    async (p) => {
      const { file } = await removeDocument(session, p.id)
      await deleteMediaFile(file)
      revalidateFor(p.accountId, p.projectId)
    },
    'Document removed',
  )
}
