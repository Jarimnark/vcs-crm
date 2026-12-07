'use client'

// Quotation detail sheet — a dialog that shows a quotation's line items,
// totals, and quick actions. Opens when a ListRow in the Quotations tab is
// clicked. The summary is fetched client-side the first time a quote is
// opened; if the component is reopened on the same quote in the same session
// we reuse the cached result.

import { useState, useTransition } from 'react'
import { Button, Money, Sheet, Tag, LineItem } from '@/components/vcs'
import { formatDate } from '@/lib/format/date'

type Quote = {
  id: number
  label: string
  status: string
  waitingDays: number | null
  issuedAt: string | null
}

type Summary = {
  id: number
  label: string
  status: string
  quotationDate: string | null
  issuedAt: string | null
  validityText: string | null
  net: string
  vatAmount: string
  grandTotal: string
  currency: string
  vatApplied: boolean
  vatRate: string
  lines: { no: number; name: string; code: string | null; qty: string; unit: string | null; price: string; total: string }[]
}

async function fetchSummary(id: number): Promise<Summary> {
  const res = await fetch(`/api/quotations/${id}/summary`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Failed to load quotation ${id}`)
  return (await res.json()) as Summary
}

const CACHE = new Map<number, Summary>()

type OpenState = { quote: Quote; summary: Summary | null; loading: boolean; error: string | null }

export function QuotationSheetTrigger({
  quote,
  children,
}: {
  quote: Quote
  children: React.ReactNode
}) {
  const [open, setOpen] = useState<OpenState | null>(null)
  const [, start] = useTransition()

  function openSheet() {
    const cached = CACHE.get(quote.id)
    if (cached) {
      setOpen({ quote, summary: cached, loading: false, error: null })
      return
    }
    setOpen({ quote, summary: null, loading: true, error: null })
    start(() => {
      fetchSummary(quote.id)
        .then((s) => {
          CACHE.set(quote.id, s)
          setOpen({ quote, summary: s, loading: false, error: null })
        })
        .catch((err) => {
          setOpen({ quote, summary: null, loading: false, error: String(err.message || err) })
        })
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        style={{
          display: 'contents',
          background: 'transparent',
          border: 0,
          padding: 0,
          font: 'inherit',
          color: 'inherit',
          textAlign: 'left',
          cursor: 'pointer',
        }}
      >
        {children}
      </button>
      {open ? (
        <Sheet
          open
          onClose={() => setOpen(null)}
          variant="dialog"
          title={open.quote.label}
          footer={
            open.summary ? (
              <>
                <Button variant="secondary" icon="doc" href={`/api/quotations/${open.quote.id}/pdf`}>
                  Open PDF
                </Button>
                <Button icon="edit" href={`/quotations/${open.quote.id}`}>
                  Open in builder
                </Button>
              </>
            ) : null
          }
        >
          {open.loading ? (
            <div style={{ color: 'var(--ink-muted)', padding: 12 }}>Loading…</div>
          ) : open.error ? (
            <div style={{ color: 'var(--signal-red)', padding: 12 }}>Could not load this quotation: {open.error}</div>
          ) : open.summary ? (
            <QuoteContent summary={open.summary} />
          ) : null}
        </Sheet>
      ) : null}
    </>
  )
}

function statusTone(status: string): 'success' | 'warn' | 'alert-soft' | 'grey' | 'info' {
  switch (status) {
    case 'issued':
      return 'info'
    case 'accepted':
      return 'success'
    case 'superseded':
      return 'grey'
    case 'expired':
      return 'alert-soft'
    default:
      return 'warn'
  }
}

function QuoteContent({ summary: s }: { summary: Summary }) {
  const dateLine = [
    s.issuedAt ? `Issued ${formatDate(s.issuedAt)}` : `Draft ${formatDate(s.quotationDate)}`,
    s.validityText,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Tag tone={statusTone(s.status)}>
          {s.status.charAt(0).toUpperCase() + s.status.slice(1)}
        </Tag>
        {dateLine ? <span style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{dateLine}</span> : null}
      </div>
      <div style={{ border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
        {s.lines.length === 0 ? (
          <div style={{ padding: 16, color: 'var(--ink-muted)' }}>No line items.</div>
        ) : (
          s.lines.map((l) => (
            <LineItem
              key={l.no}
              no={l.no}
              name={l.name}
              code={l.code}
              qty={l.qty}
              unit={l.unit}
              price={l.price}
              total={l.total}
              currency={s.currency}
            />
          ))
        )}
        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--surface-subtle)' }}>
          <TotalRow label="Total (net)">
            <Money amount={s.net} currency={s.currency} />
          </TotalRow>
          {s.vatApplied ? (
            <TotalRow label={`VAT ${s.vatRate}%`} muted>
              <Money amount={s.vatAmount} currency={s.currency} />
            </TotalRow>
          ) : null}
          <TotalRow label="Grand total" strong>
            <Money amount={s.grandTotal} currency={s.currency} />
          </TotalRow>
        </div>
      </div>
    </div>
  )
}

function TotalRow({
  label,
  muted,
  strong,
  children,
}: {
  label: string
  muted?: boolean
  strong?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        fontSize: strong ? 16 : 14,
        fontWeight: strong ? 600 : undefined,
        color: muted ? 'var(--ink-muted)' : undefined,
        paddingTop: strong ? 6 : undefined,
        borderTop: strong ? '1px solid var(--border)' : undefined,
      }}
    >
      <span>{label}</span>
      {children}
    </div>
  )
}
