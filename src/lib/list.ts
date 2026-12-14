// Shared list conventions: every module list takes ?q= (search), module
// filters, ?page= and ?size= (07-api §1.3). Phone shows "Show 25 more",
// which raises size by 25 instead of paging.
export const PAGE_SIZE = 25 // design system 3.1 (07-api said 20 on phone; the design uses 25)

export interface Paged<T> {
  rows: T[]
  total: number
  page: number
  pageCount: number
}

export function parsePage(raw: string | undefined): number {
  const n = Number(raw)
  return Number.isInteger(n) && n >= 1 ? n : 1
}

export const MAX_PAGE_SIZE = 200

/** ?size=: a multiple of 25 up to 200; anything else is the default 25. */
export function parseSize(raw: string | undefined): number {
  const n = Number(raw)
  return Number.isInteger(n) && n >= PAGE_SIZE && n <= MAX_PAGE_SIZE && n % PAGE_SIZE === 0 ? n : PAGE_SIZE
}

export function offsetFor(page: number, size: number = PAGE_SIZE): number {
  return (page - 1) * size
}

export function paged<T>(rows: T[], total: number, page: number, size: number = PAGE_SIZE): Paged<T> {
  return { rows, total, page, pageCount: Math.max(1, Math.ceil(total / size)) }
}

/** Escape LIKE wildcards in user input, then wrap for a contains match. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}
