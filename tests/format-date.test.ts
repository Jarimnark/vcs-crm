import { describe, expect, it } from 'vitest'
import {
  beYear,
  daysBetween,
  formatDate,
  formatDateTime,
  formatDocumentDate,
  formatDue,
  parseDateInput,
  todayIso,
} from '@/lib/format/date'

describe('Buddhist-era dates (ADR-0055)', () => {
  it('adds 543 to the year', () => {
    expect(beYear(2026)).toBe(2569)
  })

  it('formats a DATE column in every screen style', () => {
    expect(formatDate('2026-12-08')).toBe('8 Dec 2569')
    expect(formatDate('2026-12-08', 'short')).toBe('08/12/2569')
    expect(formatDate('2026-12-12', 'weekday')).toBe('Sat 12 Dec')
    expect(formatDate('2026-12-08', 'long')).toBe('8 December 2569')
    expect(formatDate('2026-12-08', 'month')).toBe('Dec 2569')
  })

  it('can format in C.E. when asked', () => {
    expect(formatDate('2026-12-08', 'short', 'ce')).toBe('08/12/2026')
  })

  it('returns empty text for no date', () => {
    expect(formatDate(null)).toBe('')
    expect(formatDate('')).toBe('')
  })

  it('reads an instant in Bangkok time, across the UTC day edge', () => {
    // 2026-12-07 17:30 UTC is 8 Dec 00:30 in Bangkok
    expect(formatDate(new Date('2026-12-07T17:30:00Z'))).toBe('8 Dec 2569')
    expect(formatDate(new Date('2026-12-07T16:59:00Z'))).toBe('7 Dec 2569')
    expect(formatDateTime('2026-12-08T02:14:00Z')).toBe('8 Dec 2569, 09:14')
    expect(todayIso(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01')
  })

  it('formats document dates by PDF language', () => {
    expect(formatDocumentDate('2026-12-08', 'th')).toBe('8 ธันวาคม 2569')
    expect(formatDocumentDate('2026-12-08', 'en')).toBe('8 December 2026')
  })

  it('words due dates relative to today', () => {
    const today = '2026-12-08'
    expect(formatDue('2026-12-08', today)).toBe('Today')
    expect(formatDue('2026-12-09', today)).toBe('Tomorrow')
    expect(formatDue('2026-12-07', today)).toBe('1 day late')
    expect(formatDue('2026-12-05', today)).toBe('3 days late')
    expect(formatDue('2026-12-12', today)).toBe('Sat 12 Dec')
    expect(formatDue('2026-12-20', today)).toBe('20 Dec 2569')
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
  })
})

describe('parseDateInput', () => {
  it('reads B.E. and C.E. years to the same ISO date', () => {
    expect(parseDateInput('08/12/2569')).toBe('2026-12-08')
    expect(parseDateInput('08/12/2026')).toBe('2026-12-08')
    expect(parseDateInput('8-12-2569')).toBe('2026-12-08')
    expect(parseDateInput(' 8.1.2570 ')).toBe('2027-01-08')
  })

  it('knows leap years', () => {
    expect(parseDateInput('29/02/2567')).toBe('2024-02-29') // 2024 is a leap year
    expect(parseDateInput('29/02/2569')).toBeNull() // 2026 is not
  })

  it('rejects what is not a date', () => {
    expect(parseDateInput('31/04/2569')).toBeNull()
    expect(parseDateInput('00/12/2569')).toBeNull()
    expect(parseDateInput('08/13/2569')).toBeNull()
    expect(parseDateInput('2026-12-08')).toBeNull()
    expect(parseDateInput('tomorrow')).toBeNull()
  })
})
