'use client'

// Place a popup (calendar, picker list) against the window so a scrolling
// dialog body cannot clip it: under its field, or above when there is no room
// below. Follows scroll and resize while open.
import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react'

export function usePopoverStyle(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  opts: { height: number; matchWidth?: boolean; width?: number },
): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>()
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const el = anchor.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const gap = 4
      const below = window.innerHeight - r.bottom - gap
      const up = below < opts.height && r.top > below
      const width = opts.matchWidth ? r.width : opts.width
      const left = Math.max(8, Math.min(r.left, window.innerWidth - (width ?? 0) - 8))
      setStyle({
        position: 'fixed',
        left,
        right: 'auto',
        width,
        // 'auto', not undefined: the CSS sets top: calc(100% + 4px), which would
        // otherwise stay on and stretch an upward popup off the screen (BUG-5).
        top: up ? 'auto' : r.bottom + gap,
        bottom: up ? window.innerHeight - r.top + gap : 'auto',
        maxHeight: Math.max(160, (up ? r.top : below) - 8),
        zIndex: 70,
      })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchor, opts.height, opts.matchWidth, opts.width])
  return open ? style : undefined
}
