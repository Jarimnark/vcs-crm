'use client'

// Toasts (2.3): one at a time, 6 s (10 s when it offers Undo), above the
// phone tab bar, announced to screen readers. A new toast replaces the one
// showing. Undo is another action (07-api §1.2), never a client rollback.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icon'

type Toast = { id: number; message: string; undo?: { label?: string; onUndo: () => void } }
type ToastApi = { show: (message: string, undo?: Toast['undo']) => void; dismiss: () => void }

const Ctx = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const api = useContext(Ctx)
  if (!api) throw new Error('useToast() needs a <ToastProvider> (the app shell provides one).')
  return api
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const [paused, setPaused] = useState(false)
  const seq = useRef(0)

  const dismiss = useCallback(() => setToast(null), [])
  const show = useCallback((message: string, undo?: Toast['undo']) => {
    seq.current += 1
    setPaused(false)
    setToast({ id: seq.current, message, undo })
  }, [])

  useEffect(() => {
    if (!toast || paused) return
    const t = window.setTimeout(dismiss, toast.undo ? 10000 : 6000)
    return () => window.clearTimeout(t)
  }, [toast, paused, dismiss])

  return (
    <Ctx.Provider value={{ show, dismiss }}>
      {children}
      {/* The live region exists before any toast so the first one is announced. */}
      <div className="vcs-toasts" role="status" aria-live="polite" aria-atomic="true">
        {toast ? (
          <div
            key={toast.id}
            className="vcs-toast"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <span className="vcs-toast__msg">{toast.message}</span>
            {toast.undo ? (
              <button
                type="button"
                className="vcs-btn vcs-btn--ghost"
                onClick={() => {
                  toast.undo!.onUndo()
                  dismiss()
                }}
              >
                {toast.undo.label ?? 'Undo'}
              </button>
            ) : null}
            <button type="button" className="vcs-iconbtn" aria-label="Dismiss" onClick={dismiss}>
              <Icon name="x" size={16} />
            </button>
          </div>
        ) : null}
      </div>
    </Ctx.Provider>
  )
}
