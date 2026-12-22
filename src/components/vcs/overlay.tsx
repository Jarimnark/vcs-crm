'use client'

// One container for every form (design system 3.3): a dialog on desktop and
// tablet (560 px, `wide` = 720 px for two-column forms); on a phone a bottom
// sheet for short forms (`phone="sheet"`, five fields or fewer) or a
// full-screen page for long ones (`phone="full"`). Which one shows is pure
// CSS (kit.css), so the server and the client render the same markup.
//
// Focus moves into the dialog and stays there (Tab wraps); Esc and the scrim
// close it; focus returns to whatever opened it. A form with changes asks
// "Discard changes?" first; an untouched one just closes.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icon'
import { Button } from './primitives'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useFocusTrap(open: boolean, ref: React.RefObject<HTMLElement | null>, initial?: string) {
  useEffect(() => {
    if (!open || !ref.current) return
    const root = ref.current
    const before = document.activeElement as HTMLElement | null
    // Start where the person types: the first field, not a "Change" link.
    const first =
      (initial ? root.querySelector<HTMLElement>(initial) : null) ??
      root.querySelector<HTMLElement>('[data-autofocus]') ??
      root.querySelector<HTMLElement>(
        '.vcs-dlg__body input:not([type="hidden"]):not([disabled]), .vcs-dlg__body select:not([disabled]), .vcs-dlg__body textarea:not([disabled])',
      ) ??
      root.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)
      if (items.length === 0) return
      const a = items[0]
      const z = items[items.length - 1]
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault()
        z.focus()
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault()
        a.focus()
      }
    }
    root.addEventListener('keydown', onKey)
    return () => {
      root.removeEventListener('keydown', onKey)
      before?.focus?.()
    }
  }, [open, ref, initial])
}

export function useScrollLock(open: boolean) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])
}

/* ---------- Confirm ---------- */

type ConfirmProps = {
  open: boolean
  title: string
  children?: ReactNode
  /** Names the action and the thing: "Void QUO69054" (2.3). */
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Confirm dialog (2.3): focus starts on Cancel; a bottom sheet on phone. */
export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel = 'Cancel', danger, loading, onConfirm, onCancel }: ConfirmProps) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  useFocusTrap(open, ref, '[data-cancel]')
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])
  if (!open) return null
  return (
    <div className="vcs-ov vcs-ov--sheet vcs-ov--confirm" ref={ref}>
      <button type="button" className="vcs-ov__scrim" aria-label="Close" tabIndex={-1} onClick={onCancel} />
      <div className="vcs-dlg" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`}>
        <div className="vcs-dlg__body">
          <h2 className="vcs-dlg__title" id={`${id}-t`}>
            {title}
          </h2>
          {children}
        </div>
        <div className="vcs-dlg__foot">
          <button type="button" className="vcs-btn vcs-btn--secondary" data-cancel onClick={onCancel}>
            {cancelLabel}
          </button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Overlay ---------- */

type OverlayProps = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  /** Phone container: bottom sheet (≤ 5 fields) or full screen (long forms). */
  phone?: 'sheet' | 'full'
  /** 720 px with two columns (desktop/tablet), for forms with more than eight fields. */
  wide?: boolean
  /** The form has unsaved changes: closing asks first. */
  dirty?: boolean
  /** The main action, last and rightmost; never greyed out (3.3). */
  action?: { label: string; onClick?: () => void; form?: string; loading?: boolean; danger?: boolean }
  cancelLabel?: string
  /** Extra content in the footer, before the buttons. */
  footNote?: ReactNode
}

export function Overlay({
  open,
  title,
  onClose,
  children,
  phone = 'full',
  wide,
  dirty,
  action,
  cancelLabel = 'Cancel',
  footNote,
}: OverlayProps) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  const [asking, setAsking] = useState(false)
  useFocusTrap(open && !asking, ref)
  useScrollLock(open)

  const requestClose = useCallback(() => {
    if (dirty) setAsking(true)
    else onClose()
  }, [dirty, onClose])

  useEffect(() => {
    if (!open || asking) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && requestClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, asking, requestClose])

  if (!open) return null
  return (
    <>
      <div className={`vcs-ov vcs-ov--${phone}`} ref={ref}>
        <button type="button" className="vcs-ov__scrim" aria-label="Close" tabIndex={-1} onClick={requestClose} />
        <div
          className={`vcs-dlg vcs-dlg--form${wide ? ' vcs-dlg--wide' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${id}-t`}
        >
          <div className="vcs-dlg__head">
            <h2 className="vcs-dlg__title" id={`${id}-t`}>
              {title}
            </h2>
            <button type="button" className="vcs-iconbtn" aria-label="Close" onClick={requestClose}>
              <Icon name="x" size={20} />
            </button>
          </div>
          <div className="vcs-dlg__body">{children}</div>
          <div className="vcs-dlg__foot">
            {footNote ? <div className="vcs-dlg__note">{footNote}</div> : null}
            <button type="button" className="vcs-btn vcs-btn--secondary vcs-dlg__cancel" onClick={requestClose}>
              {cancelLabel}
            </button>
            {action ? (
              <Button
                variant={action.danger ? 'danger' : 'primary'}
                type={action.form ? 'submit' : 'button'}
                form={action.form}
                onClick={action.onClick}
                loading={action.loading}
              >
                {action.label}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={asking}
        title="Discard changes?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        danger
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false)
          onClose()
        }}
      >
        <p>What you typed in this form will be lost.</p>
      </ConfirmDialog>
    </>
  )
}

/**
 * Tracks whether a form differs from where it started, and warns before the
 * tab is closed or reloaded while it does. Pass the current values; the first
 * render is the baseline. `reset()` makes the current values the baseline
 * (call it after a successful save).
 */
let discarding = false

/** Reload the page on purpose, past the unsaved-changes prompt (the stale-save banner already said so). */
export function reloadDiscarding(): void {
  discarding = true
  window.location.reload()
}

export function useDirtyGuard<T>(values: T): { dirty: boolean; reset: () => void } {
  const json = JSON.stringify(values)
  const [base, setBase] = useState(json)
  const dirty = json !== base
  useEffect(() => {
    if (!dirty) return
    const onBefore = (e: BeforeUnloadEvent) => {
      if (discarding) return
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onBefore)
    return () => window.removeEventListener('beforeunload', onBefore)
  }, [dirty])
  return { dirty, reset: () => setBase(json) }
}
