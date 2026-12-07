// Money for display (design system 2.4): always two decimals; stats and table
// totals round to whole units; THB shows ฿, every other currency its ISO code
// (`USD 1,250.00`), never `$` or `€`. Arithmetic stays in decimal.js
// (src/lib/money.ts); this only formats.
import { Decimal, formatMoney, toDecimal, type MoneyString } from '@/lib/money'

export type MoneyInput = MoneyString | number | Decimal | null | undefined

function toDec(value: MoneyInput): Decimal {
  if (value == null || value === '') return new Decimal(0)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Not a money value: ${value}`)
    return new Decimal(value)
  }
  return toDecimal(value)
}

/** `1,250.00`, or `1,250` with `whole`. No currency. */
export function formatAmount(value: MoneyInput, opts: { whole?: boolean } = {}): string {
  const d = toDec(value)
  if (!opts.whole) return formatMoney(d)
  const r = d.toDecimalPlaces(0)
  const grouped = r.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${r.isNegative() ? '-' : ''}${grouped}`
}

/** `฿1,250.00` · `USD 1,250.00` · `-฿49,000.00`. `whole` for stats and totals. */
export function formatCurrency(value: MoneyInput, currency = 'THB', opts: { whole?: boolean } = {}): string {
  const text = formatAmount(value, opts)
  const neg = text.startsWith('-')
  const abs = neg ? text.slice(1) : text
  const cur = currency.toUpperCase()
  const body = cur === 'THB' ? `฿${abs}` : `${cur} ${abs}`
  return neg ? `-${body}` : body
}
