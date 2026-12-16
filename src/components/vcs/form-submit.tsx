'use client'

// Shared form plumbing for the dialogs (design 3.3). Save is never greyed
// out: gaps show under their fields and the cursor moves to the first one.
// A server problem shows an alert banner at the top and keeps what was typed.
// Field ids are `<prefix>-<field>`, so the first error can be focused.
import { useState, useTransition, type ReactNode } from 'react'
import type { ActionResult } from '@/lib/action-result'
import { Banner } from './sheet'
import { useToast } from './toast'

export type FieldCheck = Record<string, string | false | null | undefined>

export function useSubmit<T>(idPrefix: string, onDone: (r: Extract<ActionResult<T>, { ok: true }>) => void) {
  const toast = useToast()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  function run(check: FieldCheck, call: () => Promise<ActionResult<T>>) {
    const e = Object.fromEntries(Object.entries(check).filter(([, v]) => Boolean(v))) as Record<string, string>
    setErrors(e)
    setFormError(null)
    if (Object.keys(e).length) {
      document.getElementById(`${idPrefix}-${Object.keys(e)[0]}`)?.focus()
      return
    }
    start(async () => {
      const r = await call()
      if (!r.ok) {
        setErrors(r.error.fields ?? {})
        setFormError(r.error.message)
        const first = Object.keys(r.error.fields ?? {})[0]
        if (first) document.getElementById(`${idPrefix}-${first}`)?.focus()
        return
      }
      toast.show(r.toast ?? 'Saved')
      onDone(r)
    })
  }
  return { errors, formError, pending, run }
}

export function FormError({ message }: { message: string | null }) {
  return message ? <Banner tone="alert">{message}</Banner> : null
}

export function FormLead({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0, font: 'var(--text-body)', color: 'var(--ink-muted)' }}>{children}</p>
}
