// Range-label + page buttons. Server-renderable (links); the compact
// variant is a simple "Showing N of T" counter for mobile.

import Link from 'next/link'
import { Icon } from './icon'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/** Choose which page numbers to show around the current page. */
function pageWindow(current: number, count: number): (number | '…')[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1)
  const out: (number | '…')[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(count - 1, current + 1)
  if (start > 2) out.push('…')
  for (let i = start; i <= end; i++) out.push(i)
  if (end < count - 1) out.push('…')
  out.push(count)
  return out
}

type PaginationProps = {
  page: number
  pageCount: number
  pageSize: number
  total: number
  /** Builds a URL for a given page number. Takes the page over the URL route. */
  hrefFor: (page: number) => string
  label?: string
  /** Hide below 600 px, where "Show 25 more" (ShowMore) takes over (2.5). */
  desktopOnly?: boolean
}

export function Pagination({ page, pageCount, pageSize, total, hrefFor, label, desktopOnly }: PaginationProps) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  const range = total ? `${from}–${to} of ${total}` : 'No results'

  return (
    <nav className={cx('vcs-pager', desktopOnly && 'vcs-pager--desk')} aria-label={label ?? 'Pages'}>
      <span className="vcs-pager__range">{range}</span>
      {pageCount > 1 ? (
        <div className="vcs-pager__pages">
          {page > 1 ? (
            <Link className="vcs-pager__btn" href={hrefFor(page - 1)} aria-label="Previous page">
              <Icon name="back" size={16} />
            </Link>
          ) : (
            <button type="button" className="vcs-pager__btn" disabled aria-label="Previous page">
              <Icon name="back" size={16} />
            </button>
          )}
          {pageWindow(page, pageCount).map((n, i) =>
            n === '…' ? (
              <span key={`e${i}`} className="vcs-pager__gap">
                …
              </span>
            ) : n === page ? (
              <button
                key={n}
                type="button"
                className={cx('vcs-pager__btn', 'is-on')}
                aria-current="page"
              >
                {n}
              </button>
            ) : (
              <Link key={n} className="vcs-pager__btn" href={hrefFor(n)}>
                {n}
              </Link>
            ),
          )}
          {page < pageCount ? (
            <Link className="vcs-pager__btn" href={hrefFor(page + 1)} aria-label="Next page">
              <Icon name="chevron" size={16} />
            </Link>
          ) : (
            <button type="button" className="vcs-pager__btn" disabled aria-label="Next page">
              <Icon name="chevron" size={16} />
            </button>
          )}
        </div>
      ) : null}
    </nav>
  )
}
