'use client'

// Saves the list's filters as they change (debounced), so a bare visit
// later restores them (lib/list-state.ts). Renders nothing.
import { useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { saveListStateAction } from '@/app/(app)/list-state-actions'

const NOT_SAVED = new Set(['page', 'size', 'clear', 'all', 'new', 'edit', 'account', 'upload'])

export function ListStateSaver({ list }: { list: 'tasks' | 'projects' | 'accounts' | 'meetings' | 'reports' }) {
  const sp = useSearchParams()
  const last = useRef<string | null>(null)
  useEffect(() => {
    const value: Record<string, string> = {}
    sp?.forEach((v, k) => {
      if (!NOT_SAVED.has(k) && v !== '') value[k] = v
    })
    const json = JSON.stringify(value)
    if (json === last.current) return
    const t = window.setTimeout(() => {
      last.current = json
      void saveListStateAction({ list, value })
    }, 600)
    return () => window.clearTimeout(t)
  }, [sp, list])
  return null
}
