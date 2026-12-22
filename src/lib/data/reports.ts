// Reports (docs/07-api.md §3.9). A fixed set — no builder (ADR-0008).
// Six: Pipeline, Win/loss, Margin, Activity, Follow-up, Spares.
// Params: period, owner (R1: every report opens on Mine; anyone may switch
// to Everyone or a person), type. Margin carries cost: managers see anyone's,
// everyone else only their own projects, and the screens show it on desktop
// only. CSV runs the same query unpaged (§5).
import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/lib/db'
import type { ProjectType } from '@/db/schema'
import { isManagerRole, type Actor } from '@/lib/permissions'
import type { OwnerParam } from './scope'

export type ReportName = 'pipeline' | 'winloss' | 'margin' | 'activity' | 'followup' | 'spares'
export type ReportPeriod = '' | 'month' | 'quarter' | 'year'

export const REPORT_NAMES: ReportName[] = ['pipeline', 'winloss', 'margin', 'activity', 'followup', 'spares']
export const REPORT_LABEL: Record<ReportName, string> = {
  pipeline: 'Pipeline',
  winloss: 'Win / loss',
  margin: 'Margin',
  activity: 'Activity',
  followup: 'Follow-up compliance',
  spares: 'Spare-part revenue',
}

/** The Reports list (design 3.4): what each shows and who can see it (R1). */
export const REPORT_ABOUT: Record<ReportName, { shows: string; who: string }> = {
  pipeline: { shows: 'Open projects by progress step, value and weighted value (value × progress).', who: 'Everyone' },
  winloss: { shows: 'Won and lost per month, with the step each lost project reached.', who: 'Everyone' },
  margin: { shows: 'Margin per issued quotation. Shows cost.', who: 'Managers and owners · desktop only' },
  activity: { shows: 'Meetings, meeting hours and tasks done, per person.', who: 'Everyone' },
  followup: { shows: 'Consumables: interval, last PO, next follow-up, paused ones.', who: 'Everyone' },
  spares: { shows: 'Spare-part and service orders traced to the equipment they belong to.', who: 'Everyone' },
}

/** Reports filtered by project type. */
export const REPORT_USES_TYPE: Record<ReportName, boolean> = {
  pipeline: true,
  winloss: true,
  margin: true,
  activity: false,
  followup: false,
  spares: false,
}
/** Reports whose rows depend on the period. */
export const REPORT_USES_PERIOD: Record<ReportName, boolean> = {
  pipeline: false,
  winloss: true,
  margin: true,
  activity: true,
  followup: false,
  spares: true,
}

export interface ReportColumn {
  key: string
  label: string
  align?: 'right'
  /** Added up in the totals row (design 3.4). */
  sum?: boolean
  /** Shows a bar for size at a glance; the number is always there too. */
  bar?: boolean
}

export interface ReportTable {
  columns: ReportColumn[]
  rows: Record<string, string | number>[]
  /** The three figures above the table (design system 3.4). */
  figures: { label: string; value: string }[]
  footnote?: string
  /** The owner the rows are limited to (null = everyone). */
  ownerId: string | null
}

export interface ReportParams {
  period?: ReportPeriod
  owner?: OwnerParam
  type?: ProjectType
}

/** R1: reports open on Mine for everyone; `all` widens, a user id narrows to them. */
function reportOwner(actor: Actor, owner?: OwnerParam): string | null {
  if (owner === 'all') return null
  if (!owner || owner === 'me') return actor.userId
  return owner
}

function since(period: ReportPeriod | undefined): SQL {
  switch (period) {
    case 'month':
      return sql`CURRENT_DATE - INTERVAL '31 days'`
    case 'quarter':
      return sql`CURRENT_DATE - INTERVAL '3 months'`
    case 'year':
      return sql`CURRENT_DATE - INTERVAL '12 months'`
    default:
      return sql`'-infinity'::date`
  }
}

const ownerIs = (col: SQL, ownerId: string | null) => (ownerId ? sql`AND ${col} = ${ownerId}` : sql``)
const typeIs = (col: SQL, type?: ProjectType) => (type ? sql`AND ${col} = ${type}` : sql``)
const n2 = (v: unknown) => (v == null ? '0.00' : String(v))
const thb = (v: unknown) => `฿${Number(v ?? 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`

/* ---------- Pipeline ---------- */

async function reportPipeline(ownerId: string | null, p: ReportParams): Promise<ReportTable> {
  const r = await db.execute<{ progress: number; projects: number; value: string; weighted: string; other_ccy: number }>(sql`
    WITH steps(progress) AS (VALUES (10),(20),(30),(40),(50),(60),(70),(80),(90),(100))
    SELECT s.progress,
           count(pr.id)::int AS projects,
           coalesce(sum(coalesce(pr.quoted_value, pr.expected_amount, 0)) FILTER (WHERE pr.currency = 'THB'), 0)::numeric(15,2)::text AS value,
           coalesce(sum(coalesce(pr.quoted_value, pr.expected_amount, 0) * pr.progress / 100) FILTER (WHERE pr.currency = 'THB'), 0)::numeric(15,2)::text AS weighted,
           count(pr.id) FILTER (WHERE pr.currency <> 'THB')::int AS other_ccy
    FROM steps s
    LEFT JOIN project pr ON pr.progress = s.progress AND pr.status = 'open'
      ${ownerIs(sql`pr.owner_user_id`, ownerId)} ${typeIs(sql`pr.type`, p.type)}
    GROUP BY s.progress ORDER BY s.progress`)
  const rows = r.rows
  const count = rows.reduce((a, x) => a + x.projects, 0)
  const value = rows.reduce((a, x) => a + Number(x.value), 0)
  const weighted = rows.reduce((a, x) => a + Number(x.weighted), 0)
  const other = rows.reduce((a, x) => a + x.other_ccy, 0)
  return {
    columns: [
      { key: 'progress', label: 'Progress' },
      { key: 'projects', label: 'Projects', align: 'right', sum: true },
      { key: 'value', label: 'Value (THB)', align: 'right', sum: true },
      { key: 'weighted', label: 'Weighted (THB)', align: 'right', sum: true, bar: true },
    ],
    rows: rows.map((x) => ({ progress: `${x.progress}%`, projects: x.projects, value: n2(x.value), weighted: n2(x.weighted) })),
    figures: [
      { label: 'Open projects', value: String(count) },
      { label: 'Pipeline', value: thb(value) },
      { label: 'Weighted', value: thb(weighted) },
    ],
    footnote:
      'Value = latest issued quotation when one exists, else the expected amount. THB only' +
      (other ? `; ${other} project${other === 1 ? '' : 's'} in other currencies not summed.` : '.'),
    ownerId,
  }
}

/* ---------- Win / loss ---------- */

async function reportWinLoss(ownerId: string | null, p: ReportParams): Promise<ReportTable> {
  const r = await db.execute<{ bucket: string; won_count: number; lost_count: number; won_amount: string; lost_at: string | null }>(sql`
    WITH decisions AS (
      SELECT DISTINCT ON (ph.project_id) ph.project_id, ph.to_value, ph.changed_at
      FROM project_history ph
      WHERE ph.field = 'status' AND ph.to_value IN ('won','lost')
      ORDER BY ph.project_id, ph.changed_at DESC
    )
    SELECT to_char(d.changed_at AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM') AS bucket,
           count(*) FILTER (WHERE d.to_value = 'won')::int AS won_count,
           count(*) FILTER (WHERE d.to_value = 'lost')::int AS lost_count,
           coalesce(sum(coalesce(pr.won_amount, pr.quoted_value, pr.expected_amount, 0)) FILTER (WHERE d.to_value = 'won' AND pr.currency = 'THB'), 0)::numeric(15,2)::text AS won_amount,
           round(avg(pr.progress) FILTER (WHERE d.to_value = 'lost'))::text AS lost_at
    FROM decisions d JOIN project pr ON pr.id = d.project_id AND pr.status = d.to_value
    WHERE d.changed_at >= ${since(p.period)}
      ${ownerIs(sql`pr.owner_user_id`, ownerId)} ${typeIs(sql`pr.type`, p.type)}
    GROUP BY bucket ORDER BY bucket DESC`)
  const won = r.rows.reduce((a, x) => a + x.won_count, 0)
  const lost = r.rows.reduce((a, x) => a + x.lost_count, 0)
  const wonValue = r.rows.reduce((a, x) => a + Number(x.won_amount), 0)
  return {
    columns: [
      { key: 'bucket', label: 'Month' },
      { key: 'won_count', label: 'Won', align: 'right', sum: true },
      { key: 'lost_count', label: 'Lost', align: 'right', sum: true },
      { key: 'won_amount', label: 'Won value (THB)', align: 'right', sum: true, bar: true },
      { key: 'lost_at', label: 'Lost at (avg %)', align: 'right' },
    ],
    rows: r.rows.map((x) => ({ ...x, lost_at: x.lost_at == null ? '—' : `${x.lost_at}%` })),
    figures: [
      { label: 'Won', value: String(won) },
      { label: 'Win rate', value: won + lost ? `${Math.round((won / (won + lost)) * 100)}%` : '—' },
      { label: 'Won value', value: thb(wonValue) },
    ],
    footnote: 'By month of the latest status change. "Lost at" is the progress the project had reached when it was lost.',
    ownerId,
  }
}

/* ---------- Margin (carries cost) ---------- */

async function reportMargin(actor: Actor, ownerId: string | null, p: ReportParams): Promise<ReportTable> {
  // Managers may look at anyone; everyone else at their own projects only.
  const scoped = isManagerRole(actor.role) ? ownerId : actor.userId
  const r = await db.execute<{
    project_id: number; project: string; account: string; quotation: string; currency: string
    net: string; cost: string | null; margin: string | null; pct: string | null; warn: boolean
  }>(sql`
    SELECT pr.id AS project_id, pr.name AS project, a.name AS account,
           q.quotation_no || CASE WHEN q.revision > 1 THEN '-R' || q.revision ELSE '' END AS quotation,
           q.currency,
           (q.grand_total - q.vat_amount)::numeric(15,2)::text AS net,
           q.total_cost::text AS cost, q.total_margin::text AS margin,
           CASE WHEN q.grand_total - q.vat_amount > 0 AND q.total_margin IS NOT NULL
                THEN round(q.total_margin * 100 / (q.grand_total - q.vat_amount), 1)::text END AS pct,
           coalesce(q.total_margin * 100 / nullif(q.grand_total - q.vat_amount, 0) < c.margin_warn_pct, false) AS warn
    FROM quotation q
    JOIN project pr ON pr.id = q.project_id
    JOIN account a ON a.id = pr.account_id
    CROSS JOIN company c
    WHERE q.status = 'issued' AND q.issued_at >= ${since(p.period)}
      ${ownerIs(sql`pr.owner_user_id`, scoped)} ${typeIs(sql`pr.type`, p.type)}
    ORDER BY pct ASC NULLS LAST, q.issued_at DESC`)
  const rows = r.rows
  const withPct = rows.filter((x) => x.pct != null)
  const avg = withPct.length ? withPct.reduce((a, x) => a + Number(x.pct), 0) / withPct.length : null
  return {
    columns: [
      { key: 'quotation', label: 'Quotation' },
      { key: 'project', label: 'Project' },
      { key: 'account', label: 'Account' },
      { key: 'currency', label: 'Currency' },
      { key: 'net', label: 'Net', align: 'right' },
      { key: 'cost', label: 'Cost', align: 'right' },
      { key: 'margin', label: 'Margin', align: 'right' },
      { key: 'pct', label: 'Margin %', align: 'right', bar: true },
      { key: 'warn', label: 'Below warning' },
    ],
    // Plain numbers, so the screen formats them, the % bar can size itself
    // and the CSV stays numeric (BUG-13).
    rows: rows.map((x) => ({
      quotation: x.quotation,
      project: x.project,
      account: x.account,
      currency: x.currency,
      net: x.net,
      cost: x.cost ?? '',
      margin: x.margin ?? '',
      pct: x.pct ?? '',
      warn: x.warn ? '⚠ Yes' : '',
    })),
    figures: [
      { label: 'Quotations', value: String(rows.length) },
      { label: 'Average margin', value: avg == null ? '—' : `${avg.toFixed(1)}%` },
      { label: 'Below warning', value: String(rows.filter((x) => x.warn).length) },
    ],
    footnote: 'Current issued revision of each quotation, net of VAT, in its own currency.',
    ownerId: scoped,
  }
}

/* ---------- Activity ---------- */

async function reportActivity(ownerId: string | null, p: ReportParams): Promise<ReportTable> {
  const from = since(p.period)
  const r = await db.execute<{
    name: string; meetings: number; hours: string; tasks_done: number; quotes: number; pos: number
  }>(sql`
    SELECT u.name,
      (SELECT count(*) FROM meeting m WHERE m.owner_user_id = u.id AND m.status = 'completed' AND m.meeting_date >= ${from})::int AS meetings,
      (SELECT coalesce(sum(m.duration_hours), 0) FROM meeting m WHERE m.owner_user_id = u.id AND m.status = 'completed' AND m.meeting_date >= ${from})::numeric(8,2)::text AS hours,
      (SELECT count(*) FROM task t WHERE t.assignee_user_id = u.id AND t.status = 'done' AND t.completed_date >= ${from})::int AS tasks_done,
      (SELECT count(*) FROM quotation q WHERE q.salesperson_user_id = u.id AND q.issued_at >= ${from})::int AS quotes,
      (SELECT count(*) FROM purchase_order po WHERE po.created_by_id = u.id AND NOT po.is_void AND po.po_date >= ${from})::int AS pos
    FROM "user" u
    WHERE u.is_active ${ownerIs(sql`u.id`, ownerId)}
    ORDER BY u.name`)
  const sum = (k: 'meetings' | 'tasks_done' | 'quotes') => r.rows.reduce((a, x) => a + x[k], 0)
  const hours = r.rows.reduce((a, x) => a + Number(x.hours), 0)
  return {
    columns: [
      { key: 'name', label: 'Person' },
      { key: 'meetings', label: 'Meetings', align: 'right', sum: true },
      { key: 'hours', label: 'Meeting hours', align: 'right', sum: true, bar: true },
      { key: 'tasks_done', label: 'Tasks done', align: 'right', sum: true },
      { key: 'quotes', label: 'Quotations issued', align: 'right', sum: true },
      { key: 'pos', label: 'POs logged', align: 'right', sum: true },
    ],
    rows: r.rows,
    figures: [
      { label: 'Meetings', value: String(sum('meetings')) },
      { label: 'Meeting hours', value: hours.toFixed(1) },
      { label: 'Tasks done', value: String(sum('tasks_done')) },
    ],
    footnote: 'Completed meetings the person logged; hours are per person, never split across projects.',
    ownerId,
  }
}

/* ---------- Follow-up health ---------- */

async function reportFollowup(ownerId: string | null, p: ReportParams): Promise<ReportTable> {
  const r = await db.execute<{
    project_name: string; account_name: string; interval_days: number; paused: boolean
    last_po_date: string | null; due_in: number | null
  }>(sql`
    SELECT pr.name AS project_name, a.name AS account_name,
           pr.followup_interval_days AS interval_days, pr.followup_paused AS paused,
           (SELECT max(po.po_date)::text FROM purchase_order po WHERE po.project_id = pr.id AND NOT po.is_void) AS last_po_date,
           (SELECT (t.due_date - CURRENT_DATE)::int FROM task t
              WHERE t.project_id = pr.id AND t.is_auto_generated AND t.status IN ('open','in_progress')
              ORDER BY t.due_date LIMIT 1) AS due_in
    FROM project pr JOIN account a ON a.id = pr.account_id
    WHERE pr.type = 'consumable' AND pr.status = 'won' AND pr.followup_interval_days IS NOT NULL
      ${ownerIs(sql`pr.owner_user_id`, ownerId)} ${typeIs(sql`pr.type`, p.type)}
    ORDER BY paused, due_in NULLS FIRST, pr.name`)
  return {
    columns: [
      { key: 'project_name', label: 'Project' },
      { key: 'account_name', label: 'Account' },
      { key: 'interval_days', label: 'Interval (days)', align: 'right' },
      { key: 'paused', label: 'Paused' },
      { key: 'last_po_date', label: 'Last PO' },
      { key: 'due_in', label: 'Next due in (days)', align: 'right' },
    ],
    rows: r.rows.map((x) => ({
      ...x,
      paused: x.paused ? 'yes' : 'no',
      last_po_date: x.last_po_date ?? '—',
      due_in: x.due_in == null ? '—' : x.due_in,
    })),
    figures: [
      { label: 'Reorder projects', value: String(r.rows.length) },
      { label: 'Overdue', value: String(r.rows.filter((x) => !x.paused && x.due_in != null && x.due_in < 0).length) },
      { label: 'Paused', value: String(r.rows.filter((x) => x.paused).length) },
    ],
    footnote: 'Won consumable projects with an interval. "Next due" is the open auto follow-up; negative = late.',
    ownerId,
  }
}

/* ---------- Spare parts ---------- */

async function reportSpares(ownerId: string | null, p: ReportParams): Promise<ReportTable> {
  const r = await db.execute<{ equipment: string; account: string; parts: number; revenue: string }>(sql`
    SELECT eq.name AS equipment, a.name AS account,
           count(DISTINCT sp.id)::int AS parts,
           coalesce(sum(po.amount) FILTER (WHERE po.currency = 'THB'), 0)::numeric(15,2)::text AS revenue
    FROM project sp
    JOIN project eq ON eq.id = sp.parent_project_id
    JOIN account a ON a.id = eq.account_id
    LEFT JOIN purchase_order po ON po.project_id = sp.id AND NOT po.is_void AND po.po_date >= ${since(p.period)}
    WHERE sp.type = 'part' ${ownerIs(sql`eq.owner_user_id`, ownerId)}
    GROUP BY eq.id, eq.name, a.name
    ORDER BY sum(po.amount) DESC NULLS LAST, eq.name`)
  const revenue = r.rows.reduce((a, x) => a + Number(x.revenue), 0)
  return {
    columns: [
      { key: 'equipment', label: 'Equipment project' },
      { key: 'account', label: 'Account' },
      { key: 'parts', label: 'Spare-part projects', align: 'right', sum: true },
      { key: 'revenue', label: 'Spare revenue (THB)', align: 'right', sum: true, bar: true },
    ],
    rows: r.rows,
    figures: [
      { label: 'Equipment', value: String(r.rows.length) },
      { label: 'Spare-part projects', value: String(r.rows.reduce((a, x) => a + x.parts, 0)) },
      { label: 'Spare revenue', value: thb(revenue) },
    ],
    footnote: 'Non-void POs on spare-part projects, traced to their equipment project. THB only.',
    ownerId,
  }
}

/* ---------- Dispatch + CSV encode ---------- */

export async function runReport(actor: Actor, name: ReportName, params: ReportParams = {}): Promise<ReportTable> {
  const ownerId = reportOwner(actor, params.owner)
  switch (name) {
    case 'pipeline':
      return reportPipeline(ownerId, params)
    case 'winloss':
      return reportWinLoss(ownerId, params)
    case 'margin':
      return reportMargin(actor, ownerId, params)
    case 'activity':
      return reportActivity(ownerId, params)
    case 'followup':
      return reportFollowup(ownerId, params)
    case 'spares':
      return reportSpares(ownerId, params)
  }
}

/** UTF-8 BOM for Excel so Thai names render; RFC-4180 escaping. Dates stay ISO C.E. (ADR-0055). */
export function toCsv(table: ReportTable): string {
  const escape = (v: unknown): string => {
    const s = v == null ? '' : String(v)
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  const header = table.columns.map((c) => escape(c.label)).join(',')
  const body = table.rows.map((r) => table.columns.map((c) => escape(r[c.key])).join(',')).join('\n')
  return '﻿' + header + '\n' + body + '\n'
}
