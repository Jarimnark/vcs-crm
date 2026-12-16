// CSV download — docs/07-api.md §5. Runs the same query as the Reports page,
// unpaged, UTF-8 BOM so Excel renders Thai correctly. Path is
// /api/reports/{name}.csv where {name}.csv is captured as a single segment.

import { NextResponse } from 'next/server'
import { todayIso } from '@/lib/format/date'
import { requireSession } from '@/lib/session'
import {
  REPORT_NAMES,
  runReport,
  toCsv,
  type ReportName,
  type ReportPeriod,
} from '@/lib/data/reports'

import { parseOwnerParam } from '@/lib/data/scope'
import type { ProjectType } from '@/db/schema'

export const dynamic = 'force-dynamic'

const PROJECT_TYPES: ProjectType[] = ['consumable', 'equipment', 'part', 'service']

function periodFromSearch(raw: string | null): ReportPeriod {
  if (raw === 'month' || raw === 'quarter' || raw === 'year') return raw
  return ''
}

export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  let session
  try {
    session = await requireSession()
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

  const owner = parseOwnerParam(url.searchParams.get('owner') ?? undefined)
  const rawType = url.searchParams.get('type')
  const type = PROJECT_TYPES.includes(rawType as ProjectType) ? (rawType as ProjectType) : undefined
  const table = await runReport(session, name, { period, owner, type })
  const csv = toCsv(table)
  const today = todayIso() // Bangkok date, C.E.
  // The filters go in the file name (design 3.4): pipeline-everyone-equipment-quarter-2026-12-16.csv
  const whose = owner === 'all' ? 'everyone' : !owner || owner === 'me' ? 'mine' : 'person'
  const filename = [name, whose, type, period || 'all-time', today].filter(Boolean).join('-') + '.csv'

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
