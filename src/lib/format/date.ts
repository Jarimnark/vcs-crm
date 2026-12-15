// Dates for display (ADR-0055). Storage, API, CSV and file names stay ISO
// C.E. (`2026-12-08`); every screen shows the Buddhist-era year (C.E. + 543).
// The quotation PDF follows its language: Thai B.E., English C.E.
//
// Asia/Bangkok is UTC+7 all year (no DST), so a fixed offset is exact.
// Pure functions: safe in Server and Client Components.

export type Era = 'be' | 'ce'

const BKK_OFFSET_MS = 7 * 3600 * 1000
const BE_OFFSET = 543

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_EN_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const MONTHS_TH_LONG = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
]
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

type Ymd = { y: number; m: number; d: number } // C.E. year, month 1–12

/** A DATE column value (`2026-12-08`) or an instant (Date / ISO timestamp). */
export type DateInput = string | Date

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Calendar day in Bangkok. A bare `YYYY-MM-DD` is taken as-is (it is already a calendar day). */
function toYmd(value: DateInput): Ymd {
  if (typeof value === 'string') {
    const m = ISO_DATE_RE.exec(value)
    if (m) return { y: +m[1], m: +m[2], d: +m[3] }
  }
  const t = (typeof value === 'string' ? new Date(value) : value).getTime()
  if (Number.isNaN(t)) throw new Error(`Not a date: ${JSON.stringify(value)}`)
  const b = new Date(t + BKK_OFFSET_MS)
  return { y: b.getUTCFullYear(), m: b.getUTCMonth() + 1, d: b.getUTCDate() }
}

function bkkTime(value: Date | string): { h: number; min: number } {
  const b = new Date(new Date(value).getTime() + BKK_OFFSET_MS)
  return { h: b.getUTCHours(), min: b.getUTCMinutes() }
}

const pad = (n: number) => String(n).padStart(2, '0')

export function beYear(ceYear: number): number {
  return ceYear + BE_OFFSET
}

function yearIn(era: Era, ceYear: number): number {
  return era === 'be' ? beYear(ceYear) : ceYear
}

/** ISO `YYYY-MM-DD` from a calendar day. */
export function toIsoDate({ y, m, d }: Ymd): string {
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Today in Bangkok as ISO `YYYY-MM-DD`. */
export function todayIso(now: Date = new Date()): string {
  return toIsoDate(toYmd(now))
}

/** Whole days from `a` to `b` (both calendar days). */
export function daysBetween(a: DateInput, b: DateInput): number {
  const x = toYmd(a)
  const y = toYmd(b)
  return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 86_400_000)
}

export type DateStyle =
  | 'short' //    08/12/2569   (forms, dense tables)
  | 'medium' //   8 Dec 2569   (lists, records — the default)
  | 'weekday' //  Sat 12 Dec   (this week's tasks)
  | 'long' //     8 December 2569
  | 'month' //    Dec 2569     (report buckets)

/** Format a calendar day for a screen (B.E.) or, with `era`, for a PDF. */
export function formatDate(value: DateInput | null | undefined, style: DateStyle = 'medium', era: Era = 'be'): string {
  if (value == null || value === '') return ''
  const { y, m, d } = toYmd(value)
  const yy = yearIn(era, y)
  switch (style) {
    case 'short':
      return `${pad(d)}/${pad(m)}/${yy}`
    case 'weekday':
      return `${WEEKDAYS_EN[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS_EN[m - 1]}`
    case 'long':
      return `${d} ${MONTHS_EN_LONG[m - 1]} ${yy}`
    case 'month':
      return `${MONTHS_EN[m - 1]} ${yy}`
    default:
      return `${d} ${MONTHS_EN[m - 1]} ${yy}`
  }
}

/** `8 Dec 2569, 09:14` — an instant, shown in Bangkok time. */
export function formatDateTime(value: Date | string | null | undefined, era: Era = 'be'): string {
  if (value == null || value === '') return ''
  const { h, min } = bkkTime(value)
  return `${formatDate(value, 'medium', era)}, ${pad(h)}:${pad(min)}`
}

/** `8 ธันวาคม 2569` (Thai PDF) or `8 December 2026` (English PDF). */
export function formatDocumentDate(value: DateInput, lang: 'th' | 'en'): string {
  const { y, m, d } = toYmd(value)
  return lang === 'th' ? `${d} ${MONTHS_TH_LONG[m - 1]} ${beYear(y)}` : `${d} ${MONTHS_EN_LONG[m - 1]} ${y}`
}

/**
 * Due-date wording in lists (design 3.4): `Today`, `Tomorrow`, `3 days late`,
 * `1 day late`; within the coming week the weekday (`Sat 12 Dec`); further
 * out the medium date (`20 Dec 2569`). `today` is the Bangkok calendar day.
 */
export function formatDue(value: DateInput, today: DateInput = todayIso()): string {
  const diff = daysBetween(today, value)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff < 0) return `${-diff} ${diff === -1 ? 'day' : 'days'} late`
  if (diff < 7) return formatDate(value, 'weekday')
  return formatDate(value)
}

/**
 * Parse what a person types in a date field: `DD/MM/YYYY` (also `-` or `.`,
 * one-digit day or month). A year ≥ 2400 is B.E.; a smaller four-digit year
 * is C.E. (ADR-0055: "a year typed as 2026 is understood and shown as 2569").
 * Returns ISO `YYYY-MM-DD`, or null when it is not a real date.
 */
export function parseDateInput(text: string): string | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s*$/.exec(text)
  if (!m) return null
  const d = +m[1]
  const mo = +m[2]
  let y = +m[3]
  if (y >= 2400) y -= BE_OFFSET
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1) return null
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  if (d > dim) return null
  return toIsoDate({ y, m: mo, d })
}

/** ISO date plus `days` (may be negative). Pure; no time zone involved. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
