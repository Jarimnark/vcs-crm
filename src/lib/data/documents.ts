// Documents (02 §9, ADR-0056, 07-api §4.5). A document always files to an
// account and optionally to one of its projects. Quotation PDFs file
// themselves at issue (is_generated); everything else is collected.
//
// Rights (07-api §2): filing to a project — its owner or a manager; filing to
// an account only — anyone. Changing or removing — on a project, the project
// owner or the uploader; on an account only, the uploader; managers always.
// Generated quotation PDFs are never changed or removed by hand.
import 'server-only'
import { and, asc, desc, eq, isNull, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db, type Tx } from '@/lib/db'
import { documents, picklists, projects, users } from '@/db/schema'
import { DomainError } from '@/lib/action-result'
import { canEditDocument, editableBy, isManagerRole, type Actor } from '@/lib/permissions'
import { writeAudit } from './audit'
import { explainMiss } from './guard'

export interface DocumentRow {
  id: number
  title: string // the file name as uploaded
  href: string // /api/media/… (session-checked)
  type: string
  issueDate: string | null
  generated: boolean
  uploadedBy: string | null
  createdAt: string
  projectId: number | null
  projectName: string | null
  canEdit: boolean
}

const uploader = alias(users, 'uploader')

/**
 * Documents of an account (its own and its projects'), of one project, or
 * the account's own only (`scope: 'account'`). Not paged: a few dozen rows.
 */
export async function listDocuments(
  actor: Actor,
  where: { accountId: number; scope?: 'all' | 'account' | number } | { projectId: number },
): Promise<DocumentRow[]> {
  const conditions: SQL[] = []
  if ('projectId' in where) {
    conditions.push(eq(documents.projectId, where.projectId))
  } else {
    conditions.push(eq(documents.accountId, where.accountId))
    if (where.scope === 'account') conditions.push(isNull(documents.projectId))
    else if (typeof where.scope === 'number') conditions.push(eq(documents.projectId, where.scope))
  }
  const rows = await db
    .select({
      id: documents.id,
      file: documents.file,
      originalFilename: documents.originalFilename,
      type: picklists.label,
      issueDate: documents.issueDate,
      generated: documents.isGenerated,
      uploadedBy: uploader.name,
      createdById: documents.createdById,
      createdAt: documents.createdAt,
      projectId: documents.projectId,
      projectName: projects.name,
      projectOwnerUserId: projects.ownerUserId,
    })
    .from(documents)
    .innerJoin(picklists, eq(documents.docTypeId, picklists.id))
    .leftJoin(projects, eq(documents.projectId, projects.id))
    .leftJoin(uploader, eq(documents.createdById, uploader.id))
    .where(and(...conditions))
    .orderBy(desc(sql`coalesce(${documents.issueDate}, ${documents.createdAt}::date)`), desc(documents.id))
  return rows.map((r) => ({
    id: r.id,
    title: r.originalFilename ?? r.file.split('/').pop() ?? r.file,
    href: `/api/media/${r.file.split('/').map(encodeURIComponent).join('/')}`,
    type: r.type,
    issueDate: r.issueDate,
    generated: r.generated,
    uploadedBy: r.uploadedBy,
    createdAt: r.createdAt.toISOString(),
    projectId: r.projectId,
    projectName: r.projectName,
    canEdit:
      !r.generated &&
      canEditDocument(actor, { projectId: r.projectId, projectOwnerUserId: r.projectOwnerUserId, createdById: r.createdById }),
  }))
}

/** Picklist rows usable for a collected document: every active document type except Quotation. */
async function assertFileableType(tx: Tx, docTypeId: number): Promise<void> {
  const [t] = await tx
    .select({ code: picklists.code, kind: picklists.kind, active: picklists.isActive })
    .from(picklists)
    .where(eq(picklists.id, docTypeId))
    .limit(1)
  if (!t || t.kind !== 'document_type' || !t.active || t.code.toLowerCase() === 'quotation') {
    throw new DomainError('VALIDATION', undefined, { typeId: 'Choose a document type' })
  }
}

export interface StoredFile {
  /** Path under MEDIA_ROOT (set by the upload step, phase 4). */
  file: string
  originalFilename: string
}

/**
 * File one or more already-stored files (07-api §4.5). With a project, the
 * account comes from the project and a different accountId is a VALIDATION
 * error (ADR-0056).
 */
export async function fileDocuments(
  actor: Actor,
  input: {
    accountId: number
    projectId?: number | null
    typeId: number
    issueDate?: string | null
    files: StoredFile[]
  },
): Promise<{ ids: number[]; toProject: boolean }> {
  if (input.files.length === 0) throw new DomainError('VALIDATION', undefined, { files: 'Add at least one file' })
  return db.transaction(async (tx) => {
    await assertFileableType(tx, input.typeId)
    let accountId = input.accountId
    const projectId = input.projectId ?? null
    if (projectId != null) {
      const [p] = await tx
        .select({ accountId: projects.accountId })
        .from(projects)
        .where(and(eq(projects.id, projectId), editableBy(actor, projects.ownerUserId)))
        .limit(1)
      if (!p) await explainMiss(tx, projects, projects.id, projectId, 'Only the project owner or a manager can file to this project.')
      if (p!.accountId !== input.accountId) {
        throw new DomainError('VALIDATION', undefined, { projectId: 'This project belongs to another account' })
      }
      accountId = p!.accountId
    }
    const rows = await tx
      .insert(documents)
      .values(
        input.files.map((f) => ({
          accountId,
          projectId,
          docTypeId: input.typeId,
          file: f.file,
          originalFilename: f.originalFilename,
          issueDate: input.issueDate ?? null,
          createdById: actor.userId,
          updatedById: actor.userId,
        })),
      )
      .returning({ id: documents.id, originalFilename: documents.originalFilename })
    for (const r of rows) {
      await writeAudit(tx, {
        table: 'document',
        rowId: r.id,
        action: 'insert',
        by: actor.userId,
        changes: { account_id: accountId, project_id: projectId, file: r.originalFilename },
      })
    }
    return { ids: rows.map((r) => r.id), toProject: projectId != null }
  })
}

/** Lock a document the actor may change, refusing generated quotation PDFs. */
async function lockDocument(tx: Tx, actor: Actor, id: number) {
  const [d] = await tx
    .select({
      id: documents.id,
      file: documents.file,
      projectId: documents.projectId,
      generated: documents.isGenerated,
      docTypeId: documents.docTypeId,
      issueDate: documents.issueDate,
      originalFilename: documents.originalFilename,
    })
    .from(documents)
    .leftJoin(projects, eq(documents.projectId, projects.id))
    .where(
      and(
        eq(documents.id, id),
        isManagerRole(actor.role)
          ? sql`true`
          : sql`(${documents.createdById} = ${actor.userId} OR (${documents.projectId} IS NOT NULL AND ${projects.ownerUserId} = ${actor.userId}))`,
      ),
    )
    .for('update', { of: documents })
  const row = d ?? (await explainMiss(tx, documents, documents.id, id, 'Only the uploader, the project owner or a manager can change this document.'))
  if (row.generated) throw new DomainError('PRECONDITION', 'Quotation PDFs are filed by the system and cannot be changed.')
  return row
}

/** Change a document's type or issue date. */
export async function updateDocument(
  actor: Actor,
  id: number,
  input: { typeId: number; issueDate?: string | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await lockDocument(tx, actor, id)
    await assertFileableType(tx, input.typeId)
    const next = { docTypeId: input.typeId, issueDate: input.issueDate ?? null }
    if (before.docTypeId === next.docTypeId && before.issueDate === next.issueDate) return
    await tx.update(documents).set({ ...next, updatedById: actor.userId, updatedAt: new Date() }).where(eq(documents.id, id))
    await writeAudit(tx, {
      table: 'document',
      rowId: id,
      action: 'update',
      by: actor.userId,
      changes: { doc_type_id: [before.docTypeId, next.docTypeId], issue_date: [before.issueDate, next.issueDate] },
    })
  })
}

/** Remove a collected document. Returns the stored path so the caller can delete the file. */
export async function removeDocument(actor: Actor, id: number): Promise<{ file: string }> {
  return db.transaction(async (tx) => {
    const before = await lockDocument(tx, actor, id)
    await tx.delete(documents).where(eq(documents.id, id))
    await writeAudit(tx, {
      table: 'document',
      rowId: id,
      action: 'delete',
      by: actor.userId,
      changes: { file: before.originalFilename, project_id: before.projectId },
    })
    return { file: before.file }
  })
}

/** Active document types a person can choose when filing (no Quotation). */
export async function listFileableTypes(): Promise<{ id: number; label: string }[]> {
  return db
    .select({ id: picklists.id, label: picklists.label })
    .from(picklists)
    .where(
      and(eq(picklists.kind, 'document_type'), eq(picklists.isActive, true), sql`lower(${picklists.code}) <> 'quotation'`),
    )
    .orderBy(asc(picklists.sortOrder), asc(picklists.label))
}
