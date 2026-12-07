// CSV download — docs/07-api.md §5. Runs the same query as the Reports page,
// unpaged, UTF-8 BOM so Excel renders Thai correctly. Path is
// /api/reports/{name}.csv where {name}.csv is captured as a single segment.

import { NextResponse } from 'next/server'
import { requireSession } from '@/lib/session'
import {
  REPORT_NAMES,
  runReport,
  toCsv,
  type ReportName,
  type ReportPeriod,
} from '@/lib/data/reports'

export const dynamic = 'force-dynamic'

function periodFromSearch(raw: string | null): ReportPeriod {
  if (raw === 'month' || raw === 'quarter' || raw === 'year') return raw
  return ''
}

export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  try {
    await requireSession()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  const { name: rawName } = await ctx.params
  const name = rawName.replace(/\.csv$/i, '') as ReportName
  if (!REPORT_NAMES.includes(name)) {
    return NextResponse.json({ error: 'Unknown report' }, { status: 404 })
  }

  const url = new URL(req.url)
  const period = periodFromSearch(url.searchParams.get('period'))

  const table = await runReport(name, { period })
  const csv = toCsv(table)
  const today = new Date().toISOString().slice(0, 10)
  const filename = `${name}${period ? '-' + period : ''}-${today}.csv`

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
