import { describe, expect, it } from 'vitest'
import { formatAmount, formatCurrency } from '@/lib/format/money'

describe('money display (design system 2.4)', () => {
  it('always shows two decimals', () => {
    expect(formatCurrency('48500.5')).toBe('฿48,500.50')
    expect(formatCurrency(1250)).toBe('฿1,250.00')
    expect(formatCurrency(null)).toBe('฿0.00')
  })

  it('shows the ISO code for other currencies, never a symbol', () => {
    expect(formatCurrency('1250', 'USD')).toBe('USD 1,250.00')
    expect(formatCurrency('2450.5', 'eur')).toBe('EUR 2,450.50')
  })

  it('rounds stats and totals to whole units', () => {
    expect(formatCurrency('21819453.40', 'THB', { whole: true })).toBe('฿21,819,453')
    expect(formatCurrency('2445101.5', 'THB', { whole: true })).toBe('฿2,445,102') // half-up
    expect(formatAmount('999.5', { whole: true })).toBe('1,000')
  })

  it('puts the minus before the currency', () => {
    expect(formatCurrency('-49000')).toBe('-฿49,000.00')
  })

  it('keeps float noise out', () => {
    expect(formatCurrency(0.1 + 0.2)).toBe('฿0.30')
  })
})
