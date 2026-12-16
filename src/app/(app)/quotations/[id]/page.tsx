// The quotation, read-only (design 3.2 record frame; the builder, 3.5, is
// Phase C). Lines and totals as the client sees them, and the real PDF. Never
// cost, margin or FX rate: those columns are not selected (G2, 07-api §2), so
// they cannot reach the page at any size.
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { asc, eq } from 'drizzle-orm'
import { requireSessionOrRedirect } from '@/lib/session'
import { db } from '@/lib/db'
import { accounts, projects, quotationLines, quotations } from '@/db/schema'
import { formatCurrency } from '@/lib/format/money'
import { formatDate } from '@/lib/format/date'
import { Backlink, FieldList, Icon, LineItem, SectionPanel, Tag, type TagTone } from '@/components/vcs'

export const dynamic = 'force-dynamic'

const STATUS: Record<string, { label: string; tone: TagTone }> = {
  draft: { label: 'Draft', tone: 'grey' },
  issued: { label: 'Issued', tone: 'info' },
  superseded: { label: 'Superseded', tone: 'grey' },
  accepted: { label: 'Accepted', tone: 'success' },
  expired: { label: 'Expired', tone: 'grey' },
}

export default async function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSessionOrRedirect()
  const { id } = await params
  const quotationId = Number(id)
  if (!Number.isInteger(quotationId) || quotationId <= 0) notFound()

  const [q] = await db
    .select({
      id: quotations.id,
      projectId: quotations.projectId,
      projectName: projects.name,
      projectNo: projects.projectNo,
      accountId: projects.accountId,
      accountName: accounts.name,
      quotationNo: quotations.quotationNo,
      revision: quotations.revision,
      status: quotations.status,
      quotationDate: quotations.quotationDate,
      issuedAt: quotations.issuedAt,
      validityText: quotations.validityText,
      paymentTermText: quotations.paymentTermText,
      currency: quotations.currency,
      vatApplied: quotations.vatApplied,
      vatRate: quotations.vatRate,
      subtotal: quotations.subtotal,
      discountTotal: quotations.discountTotal,
      vatAmount: quotations.vatAmount,
      grandTotal: quotations.grandTotal,
    })
    .from(quotations)
    .innerJoin(projects, eq(quotations.projectId, projects.id))
    .innerJoin(accounts, eq(projects.accountId, accounts.id))
    .where(eq(quotations.id, quotationId))
    .limit(1)
  if (!q) notFound()

  const lines = await db
    .select({
      // G2: pass fields, never rows — unitCost/lineCost/lineMargin are
      // deliberately not selected, so they cannot reach the page payload.
      id: quotationLines.id,
      sequence: quotationLines.sequence,
      itemCode: quotationLines.itemCode,
      itemName: quotationLines.itemName,
      quantity: quotationLines.quantity,
      unitPrice: quotationLines.unitPrice,
      amount: quotationLines.amount,
    })
    .from(quotationLines)
    .where(eq(quotationLines.quotationId, quotationId))
    .orderBy(asc(quotationLines.sequence))

  const displayNo = q.quotationNo ? (q.revision > 1 ? `${q.quotationNo}-R${q.revision}` : q.quotationNo) : 'Draft quotation'
  const status = STATUS[q.status] ?? { label: q.status, tone: 'grey' as TagTone }
  const money = (v: string) => formatCurrency(v, q.currency)
  const totals: { label: string; value: string; strong?: boolean }[] = [
    { label: 'Subtotal', value: money(q.subtotal) },
    ...(Number(q.discountTotal) !== 0 ? [{ label: 'Discount', value: `−${money(q.discountTotal)}` }] : []),
    ...(q.vatApplied ? [{ label: `VAT ${q.vatRate.replace(/\.0+$/, '')}%`, value: money(q.vatAmount) }] : []),
    { label: 'Grand total', value: money(q.grandTotal), strong: true },
  ]

  return (
    <div className="vcs-page vcs-rec" style={{ maxWidth: 960 }}>
      <Backlink href={`/projects/${q.projectId}?tab=quotations`}>{q.projectName}</Backlink>
      <header className="vcs-rec__head">
        <div className="vcs-rec__titles">
          <div className="vcs-rec__tline">
            <h1 className="vcs-page__title">{displayNo}</h1>
            <Tag tone={status.tone}>{status.label}</Tag>
          </div>
          <div className="vcs-rec__ident">
            <Link className="vcs-link" href={`/projects/${q.projectId}`}>
              {q.projectNo}
            </Link>{' '}
            ·{' '}
            <Link className="vcs-link" href={`/accounts/${q.accountId}`}>
              {q.accountName}
            </Link>{' '}
            · {formatDate(q.quotationDate)}
          </div>
        </div>
        <div className="vcs-rec__acts">
          {/* The PDF's language decides the year (ADR-0055): English C.E., Thai B.E. */}
          <a className="vcs-btn vcs-btn--secondary" href={`/api/quotations/${q.id}/pdf?lang=th`} target="_blank" rel="noopener">
            PDF, Thai dates
          </a>
          <a className="vcs-btn vcs-btn--primary" href={`/api/quotations/${q.id}/pdf`} target="_blank" rel="noopener">
            <Icon name="doc" size={16} />
            Download PDF
          </a>
        </div>
      </header>

      <SectionPanel title="Terms">
        <div style={{ padding: '12px 16px' }}>
          <FieldList
            items={[
              { label: 'Date', value: formatDate(q.quotationDate) },
              { label: 'Issued', value: q.issuedAt ? formatDate(q.issuedAt.toISOString().slice(0, 10)) : 'Not issued yet' },
              { label: 'Validity', value: q.validityText ?? 'Not set' },
              { label: 'Payment', value: q.paymentTermText ?? 'Not set' },
              { label: 'Currency', value: q.currency },
            ]}
          />
        </div>
      </SectionPanel>

      <SectionPanel title="Lines" count={lines.length || undefined}>
        {lines.length === 0 ? (
          <div className="vcs-empty" style={{ padding: 24 }}>
            <b>No lines yet</b>
            <span>Lines are added in the quotation builder.</span>
          </div>
        ) : (
          <>
            <div className="vcs-table__wrap vcs-only-wide">
              <table className="vcs-table">
                <thead>
                  <tr>
                    <th style={{ width: 48 }}>No.</th>
                    <th>Description</th>
                    <th style={{ textAlign: 'right' }}>Qty</th>
                    <th style={{ textAlign: 'right' }}>Unit price</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <td className="vcs-num">{l.sequence}</td>
                      <td>
                        <span className="vcs-table__strong">{l.itemName}</span>
                        {l.itemCode ? <span className="vcs-table__sub">{l.itemCode}</span> : null}
                      </td>
                      <td className="vcs-num" style={{ textAlign: 'right' }}>
                        {Number(l.quantity).toLocaleString('en-US')}
                      </td>
                      <td className="vcs-num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {money(l.unitPrice)}
                      </td>
                      <td className="vcs-num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {money(l.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  {totals.map((t) => (
                    <tr key={t.label}>
                      <td colSpan={4} style={{ textAlign: 'right', fontWeight: t.strong ? 600 : 400 }}>
                        {t.label}
                      </td>
                      <td className="vcs-num" style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: t.strong ? 600 : 400 }}>
                        {t.value}
                      </td>
                    </tr>
                  ))}
                </tfoot>
              </table>
            </div>
            <div className="vcs-only-phone">
              {lines.map((l) => (
                <LineItem
                  key={l.id}
                  no={l.sequence}
                  name={l.itemName}
                  code={l.itemCode ?? undefined}
                  qty={l.quantity}
                  price={l.unitPrice}
                  total={l.amount}
                  currency={q.currency}
                />
              ))}
              <div style={{ padding: '8px 16px 12px', display: 'grid', gap: 4 }}>
                {totals.map((t) => (
                  <div key={t.label} style={{ display: 'flex', justifyContent: 'space-between', fontWeight: t.strong ? 600 : 400 }}>
                    <span>{t.label}</span>
                    <span className="vcs-num">{t.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </SectionPanel>
    </div>
  )
}
