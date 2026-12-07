// Client-safe JSON summary for the project-detail quote sheet.
// Returns the same shape as getQuotationClientSummary — line items + totals,
// explicitly no cost/margin/FX fields.

import { NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import { getQuotationClientSummary } from '@/lib/data/quotations'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireSession()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  const { id } = await ctx.params
  const quotationId = Number(id)
  if (!Number.isInteger(quotationId)) {
    return NextResponse.json({ error: 'Bad id' }, { status: 400 })
  }

  const summary = await getQuotationClientSummary(quotationId)
  if (!summary) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  return NextResponse.json(summary)
}
