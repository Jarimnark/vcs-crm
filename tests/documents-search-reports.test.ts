// Phase 3b: documents (ADR-0056, 07-api §4.5), global search (§3.7) and
// reports (§3.9, R1).
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/lib/db'
import { documents, meetings, people, projectHistory, purchaseOrders, quotationLines, quotations } from '@/db/schema'
import { DomainError } from '@/lib/action-result'
import { fileDocuments, listDocuments, removeDocument, updateDocument } from '@/lib/data/documents'
import { getAccountOverview } from '@/lib/data/account-overview'
import { globalSearch } from '@/lib/data/search'
import { runReport, toCsv } from '@/lib/data/reports'
import { assertDbReachable, cleanDb } from './helpers/db'
import { MANAGER, OTHER, REP, makeAccount, makePicklist, makeProject, seedBasics } from './helpers/fixtures'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
  await seedBasics()
})

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'OK'
  } catch (e) {
    if (e instanceof DomainError) return e.code
    throw e
  }
}
const file = (name: string) => ({ file: `documents/${name}`, originalFilename: name })

describe('documents', () => {
  it('files to an account alone (anyone) or to a project (owner or manager)', async () => {
    const nda = await makePicklist('document_type', 'NDA')
    const { projectId, accountId } = await makeProject(REP)
    const a = await fileDocuments(OTHER, { accountId, typeId: nda, files: [file('nda.pdf')] })
    expect(a.toProject).toBe(false)
    expect(await code(fileDocuments(OTHER, { accountId, projectId, typeId: nda, files: [file('x.pdf')] }))).toBe('FORBIDDEN_ACTION')
    const b = await fileDocuments(REP, { accountId, projectId, typeId: nda, files: [file('tds.pdf'), file('moq.pdf')] })
    expect(b.ids).toHaveLength(2)
    expect(b.toProject).toBe(true)
  })

  it('rejects a project of another account, the Quotation type and an empty file list', async () => {
    const nda = await makePicklist('document_type', 'NDA')
    const quote = await makePicklist('document_type', 'Quotation')
    const { projectId } = await makeProject(REP)
    const otherAccount = await makeAccount()
    expect(await code(fileDocuments(REP, { accountId: otherAccount, projectId, typeId: nda, files: [file('a.pdf')] }))).toBe('VALIDATION')
    expect(await code(fileDocuments(REP, { accountId: otherAccount, typeId: quote, files: [file('a.pdf')] }))).toBe('VALIDATION')
    expect(await code(fileDocuments(REP, { accountId: otherAccount, typeId: nda, files: [] }))).toBe('VALIDATION')
  })

  it('lists account documents with their projects; account-only filter; rights per row', async () => {
    const nda = await makePicklist('document_type', 'NDA')
    const { projectId, accountId } = await makeProject(REP)
    await fileDocuments(OTHER, { accountId, typeId: nda, files: [file('own.pdf')] })
    await fileDocuments(REP, { accountId, projectId, typeId: nda, files: [file('proj.pdf')] })
    const all = await listDocuments(REP, { accountId })
    expect(all.map((d) => d.title).sort()).toEqual(['own.pdf', 'proj.pdf'])
    expect((await listDocuments(REP, { accountId, scope: 'account' })).map((d) => d.title)).toEqual(['own.pdf'])
    expect((await listDocuments(REP, { projectId })).map((d) => d.title)).toEqual(['proj.pdf'])
    const asRep = Object.fromEntries(all.map((d) => [d.title, d.canEdit]))
    expect(asRep).toEqual({ 'own.pdf': false, 'proj.pdf': true }) // account-only → uploader
    const overview = await getAccountOverview(accountId, REP)
    expect(overview!.documents).toHaveLength(2)
    expect(overview!.stats.openProjects).toBe(1)
  })

  it('only the uploader, the project owner or a manager changes or removes; generated PDFs never', async () => {
    const nda = await makePicklist('document_type', 'NDA')
    const vat = await makePicklist('document_type', 'VAT certificate')
    const { projectId, accountId } = await makeProject(REP)
    const { ids: [own] } = await fileDocuments(OTHER, { accountId, typeId: nda, files: [file('own.pdf')] })
    expect(await code(updateDocument(REP, own, { typeId: vat }))).toBe('FORBIDDEN_ACTION')
    expect(await code(updateDocument(OTHER, own, { typeId: vat }))).toBe('OK')
    expect(await code(removeDocument(MANAGER, own))).toBe('OK')

    const [q] = await db
      .insert(quotations)
      .values({ projectId, quotationNo: 'QUO70001', revision: 1, status: 'issued', currency: 'THB', salespersonUserId: REP.userId, billToName: 'X', billToAddress: 'Y', quotationDate: '2026-12-01', issuedAt: new Date() })
      .returning({ id: quotations.id })
    const [gen] = await db
      .insert(documents)
      .values({ accountId, projectId, docTypeId: nda, file: 'q.pdf', isGenerated: true, sourceQuotationId: q.id })
      .returning({ id: documents.id })
    expect(await code(removeDocument(MANAGER, gen.id))).toBe('PRECONDITION')
  })
})

describe('search', () => {
  it('finds quotations, projects by number, people by phone, items and documents, with real counts', async () => {
    const nda = await makePicklist('document_type', 'NDA')
    const { projectId, accountId } = await makeProject(REP, { name: 'Dispensing line', projectNo: 'PRJ-2569-0042' })
    await db.insert(people).values({ accountId, name: 'Khun Somchai', mobile: '081-555-0101' })
    const [q] = await db
      .insert(quotations)
      .values({ projectId, quotationNo: 'QUO69061', revision: 2, status: 'issued', currency: 'THB', salespersonUserId: REP.userId, billToName: 'X', billToAddress: 'Y', quotationDate: '2026-12-01', issuedAt: new Date() })
      .returning({ id: quotations.id })
    await db.insert(quotationLines).values({ quotationId: q.id, sequence: 1, itemCode: 'AD4950', itemName: 'Adhesive 4950', quantity: '1', unitPrice: '100.00', unitCost: '60.00' })
    await fileDocuments(REP, { accountId, projectId, typeId: nda, files: [file('Line3-layout.pdf')] })
    for (let i = 0; i < 7; i++) await makeProject(REP, { name: `Dispensing spare ${i}` })

    expect((await globalSearch({ q: 'QUO6906' })).groups[0]).toMatchObject({ kind: 'quotation', rows: [{ title: 'QUO69061-R2' }] })
    expect((await globalSearch({ q: '2569-0042' })).groups.find((g) => g.kind === 'project')!.rows[0].title).toBe('Dispensing line')
    expect((await globalSearch({ q: '555-0101' })).groups.find((g) => g.kind === 'person')!.rows[0].title).toBe('Khun Somchai')
    const item = (await globalSearch({ q: 'ad4950' })).groups.find((g) => g.kind === 'item')!
    expect(item.rows[0]).toMatchObject({ subtitle: 'QUO69061', href: '/search?kind=quotation&q=QUO69061' })
    expect(JSON.stringify(item)).not.toMatch(/60\.00|100\.00/) // never price or cost
    expect((await globalSearch({ q: 'layout' })).groups.find((g) => g.kind === 'document')!.rows[0].href).toBe(`/projects/${projectId}?tab=documents`)

    const all = await globalSearch({ q: 'Dispensing' })
    expect(all.counts.project).toBe(8) // the real count, not the 5 shown
    expect(all.groups.find((g) => g.kind === 'project')!.rows).toHaveLength(5)
    const page = await globalSearch({ q: 'Dispensing', kind: 'project' })
    expect(page.groups[0].rows).toHaveLength(8)
    expect(page.counts.project).toBe(8)
    expect((await globalSearch({ q: 'x' })).groups).toEqual([])
  })
})

describe('reports', () => {
  async function wonAndLost() {
    const won = await makeProject(REP, { status: 'won', progress: 100, wonAmount: '1000.00' })
    const lost = await makeProject(OTHER, { status: 'lost', progress: 40, lostReason: 'Price' })
    await db.insert(projectHistory).values([
      { projectId: won.projectId, field: 'status', fromValue: 'open', toValue: 'won', changedById: REP.userId },
      { projectId: lost.projectId, field: 'status', fromValue: 'open', toValue: 'lost', changedById: OTHER.userId },
    ])
    return { won, lost }
  }

  it('opens on Mine for everyone, managers included (R1); Everyone widens', async () => {
    await wonAndLost()
    const mine = await runReport(REP, 'winloss')
    expect(mine.figures[0]).toEqual({ label: 'Won', value: '1' })
    expect(mine.rows[0]).toMatchObject({ won_count: 1, lost_count: 0 })
    const managerDefault = await runReport(MANAGER, 'winloss')
    expect(managerDefault.rows).toEqual([])
    const everyone = await runReport(REP, 'winloss', { owner: 'all' })
    expect(everyone.rows[0]).toMatchObject({ won_count: 1, lost_count: 1, lost_at: '40%' })
    expect(everyone.figures[1]).toEqual({ label: 'Win rate', value: '50%' })
  })

  it('pipeline buckets open projects by step and filters by type', async () => {
    await makeProject(REP, { progress: 50, expectedAmount: '1000.00', type: 'equipment' })
    await makeProject(REP, { progress: 50, expectedAmount: '500.00', type: 'service' })
    const all = await runReport(REP, 'pipeline')
    expect(all.rows.find((r) => r.progress === '50%')).toMatchObject({ projects: 2, value: '1500.00', weighted: '750.00' })
    const eq = await runReport(REP, 'pipeline', { type: 'equipment' })
    expect(eq.rows.find((r) => r.progress === '50%')).toMatchObject({ projects: 1 })
    expect(toCsv(all).split('\n')[0]).toBe('﻿Progress,Projects,Value (THB),Weighted (THB)')
  })

  it('margin: a salesperson sees only their own projects even when asking for everyone', async () => {
    const mine = await makeProject(REP)
    const theirs = await makeProject(OTHER)
    for (const [p, no, owner] of [[mine, 'QUO1', REP], [theirs, 'QUO2', OTHER]] as const) {
      await db.insert(quotations).values({
        projectId: p.projectId, quotationNo: no, revision: 1, status: 'issued', currency: 'THB',
        salespersonUserId: owner.userId, billToName: 'X', billToAddress: 'Y', quotationDate: '2026-12-01',
        issuedAt: new Date(), grandTotal: '1070.00', vatAmount: '70.00', totalCost: '900.00', totalMargin: '100.00',
      })
    }
    const rep = await runReport(REP, 'margin', { owner: 'all' })
    expect(rep.rows.map((r) => r.quotation)).toEqual(['QUO1'])
    expect(rep.rows[0]).toMatchObject({ currency: 'THB', net: '1000.00', pct: '10.0', warn: '⚠ Yes' }) // below the 15% warning
    const boss = await runReport(MANAGER, 'margin', { owner: 'all' })
    expect(boss.rows).toHaveLength(2)
  })

  it('activity counts per person; spares trace revenue to the equipment project', async () => {
    await db.insert(meetings).values({ title: 'Visit', meetingDate: '2026-12-01', status: 'completed', durationHours: '1.50', ownerUserId: REP.userId })
    const act = await runReport(REP, 'activity')
    expect(act.rows).toEqual([expect.objectContaining({ name: REP.userId, meetings: 1, hours: '1.50' })])

    const equipment = await makeProject(REP, { name: 'Dispenser', type: 'equipment' })
    const part = await makeProject(REP, { type: 'part', parentProjectId: equipment.projectId, accountId: equipment.accountId })
    await db.insert(purchaseOrders).values({ projectId: part.projectId, poNumber: 'P1', poDate: '2026-12-01', amount: '250.00', currency: 'THB' })
    const spares = await runReport(REP, 'spares')
    expect(spares.rows).toEqual([expect.objectContaining({ equipment: 'Dispenser', parts: 1, revenue: '250.00' })])
  })
})

