// Picklists (07-api §4.8, design 3.3 "inline row on the list"): one editor
// for the seven kinds. Add, rename, reorder, retire (never delete: old
// records still render). Lost reason is free text (ADR-0046 B9).
import Link from 'next/link'
import { requireManagerOrRedirect } from '@/lib/session'
import { listPicklist, PICKLIST_KINDS } from '@/lib/data/admin'
import type { PicklistKind } from '@/db/schema'
import { Backlink } from '@/components/vcs'
import { PicklistEditor } from './picklist-editor'

export const dynamic = 'force-dynamic'

const LABELS: Record<PicklistKind, string> = {
  task_type: 'Task types',
  visit_type: 'Visit types',
  document_type: 'Document types',
  lead_source: 'Lead sources',
  unit: 'Units',
  incoterm: 'Incoterms',
  country: 'Countries',
}
const ORDER = Object.keys(LABELS) as PicklistKind[]

export default async function PicklistsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await requireManagerOrRedirect()
  const { kind: rawKind } = await searchParams
  const kind: PicklistKind = (PICKLIST_KINDS as readonly string[]).includes(rawKind ?? '') ? (rawKind as PicklistKind) : 'task_type'
  const items = await listPicklist(kind)

  return (
    <div className="vcs-page">
      <Backlink href="/admin">Admin</Backlink>
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Picklists</h1>
      </header>
      <div className="vcs-toolbar">
        <div className="vcs-chips" role="group" aria-label="Picklist">
          {ORDER.map((k) => (
            <Link key={k} className={`vcs-chip${k === kind ? ' is-active' : ''}`} aria-current={k === kind ? 'page' : undefined} href={`/admin/picklists?kind=${k}`}>
              {LABELS[k]}
            </Link>
          ))}
        </div>
      </div>
      <PicklistEditor key={kind} kind={kind} title={LABELS[kind]} items={items} />
    </div>
  )
}
