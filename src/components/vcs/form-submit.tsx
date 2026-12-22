'use client'

// Shared form plumbing for the dialogs (design 3.3). Save is never greyed
// out: gaps show under their fields and the cursor moves to the first one.
// A server problem shows an alert banner at the top and keeps what was typed.
// Field ids are `<prefix>-<field>`, so the first error can be focused.
import { useEffect, useState, useTransition, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { ActionResult } from '@/lib/action-result'
import { Banner } from './sheet'
import { reloadDiscarding } from './overlay'
import { useToast } from './toast'

export type FieldCheck = Record<string, string | false | null | undefined>

/**
 * Errors are checked on save, then go "live as you fix them" (design 3.3):
 * editing a field whose id is `<prefix>-<field>` drops that field's error.
 */
export function useClearErrorsOnInput(idPrefix: string, setErrors: Dispatch<SetStateAction<Record<string, string>>>) {
  useEffect(() => {
    const onInput = (e: Event) => {
      const target = e.target as Element | null
      // Choice controls (segmented, picker options) change on click, not input.
      if (e.type === 'click' && !target?.closest?.('[role=radio], [role=option], [role=checkbox]')) return
      const el = target?.closest?.(`[id^="${idPrefix}-"]`)
      if (!el) return
      const id = el.id.slice(idPrefix.length + 1)
      setErrors((old) => {
        // A part of a control (a picker option `<prefix>-accountId-list-3`) counts for its field.
        const key = id in old ? id : Object.keys(old).find((k) => id.startsWith(`${k}-`))
        if (!key) return old
        const next = { ...old }
        delete next[key]
        return next
      })
    }
    document.addEventListener('input', onInput, true)
    document.addEventListener('change', onInput, true)
    document.addEventListener('click', onInput, true)
    return () => {
      document.removeEventListener('click', onInput, true)
      document.removeEventListener('input', onInput, true)
      document.removeEventListener('change', onInput, true)
    }
  }, [idPrefix, setErrors])
}

export function useSubmit<T>(idPrefix: string, onDone: (r: Extract<ActionResult<T>, { ok: true }>) => void) {
  const toast = useToast()
  const [errors, setErrors] = useState<Record<string, string>>({})
  useClearErrorsOnInput(idPrefix, setErrors)
  const [formError, setFormError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [pending, start] = useTransition()
  function run(check: FieldCheck, call: () => Promise<ActionResult<T>>) {
    const e = Object.fromEntries(Object.entries(check).filter(([, v]) => Boolean(v))) as Record<string, string>
    setErrors(e)
    setFormError(null)
    setStale(false)
    if (Object.keys(e).length) {
      document.getElementById(`${idPrefix}-${Object.keys(e)[0]}`)?.focus()
      return
    }
    start(async () => {
      const r = await call()
      if (!r.ok) {
        setErrors(r.error.fields ?? {})
        setFormError(r.error.message)
        setStale(isStale(r.error))
        const first = Object.keys(r.error.fields ?? {})[0]
        if (first) document.getElementById(`${idPrefix}-${first}`)?.focus()
        return
      }
      toast.show(r.toast ?? 'Saved')
      onDone(r)
    })
  }
  return { errors, formError, stale, pending, run }
}

/** A stale save (expectedUpdatedAt no longer matches); a CONFLICT with field errors is a duplicate value instead. */
export function isStale(error: { code: string; fields?: Record<string, string> }): boolean {
  return error.code === 'CONFLICT' && !error.fields
}

/** `stale`: someone else saved first; offer Reload (design 3.3). */
export function FormError({ message, stale }: { message: string | null; stale?: boolean }) {
  if (!message) return null
  if (stale) {
    return (
      <Banner tone="warn" title="Someone else changed this" actionLabel="Reload" onAction={reloadDiscarding}>
        Reload to see their changes. What you typed here is not saved.
      </Banner>
    )
  }
  return <Banner tone="alert">{message}</Banner>
}

export function FormLead({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0, font: 'var(--text-body)', color: 'var(--ink-muted)' }}>{children}</p>
}
