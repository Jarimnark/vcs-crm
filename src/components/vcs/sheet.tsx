'use client'

// Modal overlay + the ActionBar and Banner components that live inside sheets.
// Ported from the prototype's e9018b3e.bin bundle. Sheet handles its own
// close-on-Escape and focus behaviour; render it conditionally and wire
// `open` + `onClose` from the parent's state.

import { useEffect, type ReactNode } from 'react'
import { Icon, type IconName } from './icon'
import { Button } from './primitives'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/* ---------- Sheet ---------- */

type SheetProps = {
  open: boolean
  onClose: () => void
  title: string
  /** 'sheet' (default) slides from the bottom on mobile; 'dialog' centers. */
  variant?: 'sheet' | 'dialog'
  children?: ReactNode
  footer?: ReactNode
}

export function Sheet({ open, onClose, title, variant = 'sheet', children, footer }: SheetProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    // Legacy container (.vcs-osheet): the design's .vcs-sheet is the bottom
    // panel itself (2.5). Replaced by Overlay in phase 6.
    <div className={cx('vcs-osheet', variant === 'dialog' && 'vcs-sheet--dialog')}>
      <button type="button" className="vcs-sheet__scrim" onClick={onClose} aria-label="Close" />
      <div className="vcs-sheet__panel" role="dialog" aria-modal="true" aria-label={title}>
        <div className="vcs-sheet__head">
          <h2 className="vcs-sheet__title">{title}</h2>
          <button type="button" className="vcs-iconbtn vcs-sheet__x" onClick={onClose} aria-label="Close">
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="vcs-sheet__body">{children}</div>
        {footer ? <div className="vcs-actionbar vcs-sheet__foot">{footer}</div> : null}
      </div>
    </div>
  )
}

/* ---------- ActionBar ---------- */

export function ActionBar({ children }: { children: ReactNode }) {
  return <div className="vcs-actionbar">{children}</div>
}

/* ---------- Banner ---------- */

const BANNER_ICON: Record<string, IconName> = {
  info: 'info',
  alert: 'alert',
  warn: 'alert',
  success: 'check',
}

type BannerProps = {
  tone?: 'info' | 'warn' | 'alert' | 'success'
  icon?: IconName
  title?: string
  actionLabel?: string
  onAction?: () => void
  children?: ReactNode
}

export function Banner({ tone = 'info', icon, title, actionLabel, onAction, children }: BannerProps) {
  const role = tone === 'alert' ? 'alert' : 'status'
  return (
    <div className={cx('vcs-banner', 'vcs-banner--' + tone)} role={role}>
      <Icon name={icon ?? BANNER_ICON[tone] ?? 'info'} size={18} />
      <div className="vcs-banner__text">
        {title ? <strong>{title}</strong> : null}
        {children}
      </div>
      {actionLabel ? (
        <Button variant={tone === 'alert' ? 'danger' : 'secondary'} onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}
