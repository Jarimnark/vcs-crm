// Reports (docs/07-api.md §3.9). Fixed set — no builder (ADR-0008).
// Phase 1 ships three: Pipeline (by progress step), Win/loss (by month),
// Follow-up (consumable reorder health). CSV download uses the same query
// unpaged (§5 "/api/reports/:name.csv").

import 'server-only'
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { Decimal, toDecimal } from '@/lib/money'
import { listAllProjects, PROGRESS_STEPS } from './projects'

export type ReportName = 'pipeline' | 'winloss' | 'followup'
export type ReportPeriod = '' | 'month' | 'quarter' | 'year'

export const REPORT_NAMES: ReportName[] = ['pipeline', 'winloss', 'followup']
export const REPORT_LABEL: Record<ReportName, string> = {
  pipeline: 'Pipeline',
  winloss: 'Win / loss',
  followup: 'Follow-up health',
}

export interface ReportTable {
  columns: { key: string; label: string; align?: 'right' }[]
  rows: Record<string, string | number>[]
  footnote?: string
}

export interface ReportParams {
  period?: ReportPeriod
}

/** Reduce a period to a SQL `WHERE` fragment on a date column name. */
function periodWhere(column: string, period: ReportPeriod): string {
  switch (period) {
    case 'month':
      return `AND ${column} >= CURRENT_DATE - INTERVAL '31 days'`
    case 'quarter':
      return `AND ${column} >= CURRENT_DATE - INTERVAL '3 months'`
    case 'year':
      return `AND ${column} >= CURRENT_DATE - INTERVAL '12 months'`
    default:
      return ''
  }
}

/* ---------- Pipeline ---------- */

export async function reportPipeline(): Promise<ReportTable> {
  const projects = await listAllProjects()
  const byStep = new Map<number, { count: number; value: Decimal; weighted: Decimal }>()
  for (const p of projects) {
    if (p.status !== 'open') continue
    const entry =
      byStep.get(p.progress) ?? { count: 0, value: new Decimal(0), weighted: new Decimal(0) }
    entry.count += 1
    const basis = p.quotedValue ?? p.expectedAmount
    if (basis != null && p.currency === 'THB') {
      const v = toDecimal(basis)
      entry.value = entry.value.plus(v)
      entry.weighted = entry.weighted.plus(v.times(p.progress).div(100))
    }
    byStep.set(p.progress, entry)
  }
  const rows = PROGRESS_STEPS.map((s) => {
    const e = byStep.get(s)
    return {
      progress: `${s}%`,
      projects: e?.count ?? 0,
      value: e ? e.value.toFixed(2) : '0.00',
      weighted: e ? e.weighted.toFixed(2) : '0.00',
    }
  })
  return {
    columns: [
      { key: 'progress', label: 'Progress' },
      { key: 'projects', label: 'Projects', align: 'right' },
      { key: 'value', label: 'Value (THB)', align: 'right' },
      { key: 'weighted', label: 'Weighted (THB)', align: 'right' },
    ],
    rows,
    footnote:
      'Value = latest issued quotation when one exists, else the expected amount. Actual revenue is the sum of Orders and is reported separately.',
  }
}

/* ---------- Win / loss ---------- */

export async function reportWinLoss(params: ReportParams = {}): Promise<ReportTable> {
  // We don't have a reliable "won/lost date" column — use project_history
  // rows that record the status change, so filters land on the decision date.
  const period = periodWhere('ph.changed_at::date', params.period ?? '')
  const rows = await db.execute<{
    bucket: string
    won_count: number
    lost_count: number
    won_amount: string
  }>(sql.raw(`
    WITH decisions AS (
      SELECT DISTINCT ON (ph.project_id, ph.to_value)
             ph.project_id, ph.to_value, ph.changed_at
      FROM project_history ph
      WHERE ph.field = 'status' AND ph.to_value IN ('won','lost')
        ${period}
      ORDER BY ph.project_id, ph.to_value, ph.changed_at DESC
    )
    SELECT to_char(d.changed_at, 'YYYY-MM') AS bucket,
           COUNT(*) FILTER (WHERE d.to_value = 'won')::int AS won_count,
           COUNT(*) FILTER (WHERE d.to_value = 'lost')::int AS lost_count,
           COALESCE(SUM(CASE WHEN d.to_value = 'won' THEN COALESCE(p.won_amount, p.quoted_value, p.expected_amount) ELSE 0 END), 0)::text AS won_amount
    FROM decisions d
    JOIN project p ON p.id = d.project_id
    GROUP BY bucket
    ORDER BY bucket DESC
  `))
  return {
    columns: [
      { key: 'bucket', label: 'Month' },
      { key: 'won_count', label: 'Won', align: 'right' },
      { key: 'lost_count', label: 'Lost', align: 'right' },
      { key: 'won_amount', label: 'Won value (THB)', align: 'right' },
    ],
    rows: rows.rows,
    footnote: 'Decisions bucketed by month of status change. Won value uses the real amount when set, otherwise the quoted value or expected amount.',
  }
}

/* ---------- Follow-up health ---------- */

export async function reportFollowup(): Promise<ReportTable> {
  const rows = await db.execute<{
    project_id: number
    project_name: string
    account_name: string
    interval_days: number
    paused: boolean
    open_followups: number
    last_po_date: string | null
    due_in: number | null
  }>(sql.raw(`
    SELECT p.id AS project_id,
           p.name AS project_name,
           a.name AS account_name,
           p.followup_interval_days AS interval_days,
           p.followup_paused AS paused,
           (SELECT COUNT(*)::int FROM task t
              WHERE t.project_id = p.id AND t.is_auto_generated = TRUE
                AND t.status IN ('open','in_progress')) AS open_followups,
           (SELECT MAX(po.po_date)::text FROM purchase_order po
              WHERE po.project_id = p.id AND po.is_void = FALSE) AS last_po_date,
           (SELECT (t.due_date - CURRENT_DATE)::int FROM task t
              WHERE t.project_id = p.id AND t.is_auto_generated = TRUE
                AND t.status IN ('open','in_progress')
              ORDER BY t.due_date ASC LIMIT 1) AS due_in
    FROM project p
    JOIN account a ON a.id = p.account_id
    WHERE p.type = 'consumable' AND p.status = 'won'
      AND p.followup_interval_days IS NOT NULL
    ORDER BY paused ASC, due_in NULLS FIRST, p.name
  `))
  return {
    columns: [
      { key: 'project_name', label: 'Project' },
      { key: 'account_name', label: 'Account' },
      { key: 'interval_days', label: 'Interval', align: 'right' },
      { key: 'paused', label: 'Paused' },
      { key: 'open_followups', label: 'Open follow-ups', align: 'right' },
      { key: 'last_po_date', label: 'Last PO' },
      { key: 'due_in', label: 'Next due in (days)', align: 'right' },
    ],
    rows: rows.rows.map((r) => ({
      ...r,
      paused: r.paused ? 'yes' : 'no',
      last_po_date: r.last_po_date ?? '—',
      due_in: r.due_in == null ? '—' : r.due_in,
    })),
    footnote: 'Consumable projects marked Won with an interval set. "Next due" is the earliest open auto follow-up task.',
  }
}

/* ---------- Dispatch + CSV encode ---------- */

export async function runReport(name: ReportName, params: ReportParams = {}): Promise<ReportTable> {
  switch (name) {
    case 'pipeline':
      return reportPipeline()
    case 'winloss':
      return reportWinLoss(params)
    case 'followup':
      return reportFollowup()
  }
}

/** UTF-8 BOM for Excel so Thai names render; RFC-4180 escaping. */
export function toCsv(table: ReportTable): string {
  const escape = (v: unknown): string => {
    const s = v == null ? '' : String(v)
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  const header = table.columns.map((c) => escape(c.label)).join(',')
  const body = table.rows
    .map((r) => table.columns.map((c) => escape(r[c.key])).join(','))
    .join('\n')
  return '﻿' + header + '\n' + body + '\n'
}
