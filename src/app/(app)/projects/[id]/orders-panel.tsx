'use client'

// The Orders tab (design 3.2, 3.3): POs as rows; "+ Log PO" at the top for
// whoever may change the project; Void asks for a reason and keeps the PO on
// record (never deleted, 02 §7).
import { useState } from 'react'
import { EmptyState, ListRow, Money, Tag } from '@/components/vcs'
import { formatDate } from '@/lib/format/date'
import { LogPoDialog, VoidPoDialog } from '../project-dialogs'

type Order = { id: number; poNumber: string; poDate: string; amount: string; currency: string; sourceQuotation: string | null; isVoid: boolean }

export function OrdersPanel({
  project,
  orders,
  canEdit,
}: {
  project: { id: number; currency: string; quotations: { id: number; label: string; net: string; status: string }[] }
  orders: Order[]
  canEdit: boolean
}) {
  const [logging, setLogging] = useState(false)
  const [voiding, setVoiding] = useState<Order | null>(null)
  return (
    <>
      {canEdit ? (
        <div className="vcs-rec__tabhead">
          <button type="button" className="vcs-add" onClick={() => setLogging(true)}>
            + Log PO
          </button>
        </div>
      ) : null}
      {orders.length === 0 ? (
        <EmptyState icon="doc" title="No POs yet">
          {canEdit ? 'Log the customer’s PO when it arrives; it counts in Ordered.' : 'A PO shows here once the owner logs it.'}
        </EmptyState>
      ) : (
        orders.map((o) => (
          <ListRow
            key={o.id}
            title={o.poNumber}
            context={[formatDate(o.poDate), o.sourceQuotation ? `from ${o.sourceQuotation}` : null].filter(Boolean).join(' · ')}
          >
            <span style={o.isVoid ? { textDecoration: 'line-through', color: 'var(--ink-muted)' } : undefined}>
              <Money amount={o.amount} currency={o.currency} inline />
            </span>
            {o.isVoid ? (
              <Tag tone="grey">Void</Tag>
            ) : canEdit ? (
              <button type="button" className="vcs-btn vcs-btn--ghost" style={{ height: 32 }} onClick={() => setVoiding(o)}>
                Void
              </button>
            ) : null}
          </ListRow>
        ))
      )}
      {logging ? <LogPoDialog project={project} onClose={() => setLogging(false)} /> : null}
      {voiding ? <VoidPoDialog projectId={project.id} order={voiding} onClose={() => setVoiding(null)} /> : null}
    </>
  )
}
