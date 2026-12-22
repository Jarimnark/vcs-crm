'use client'

// A task row whose tick completes the task (assignee, creator or manager).
// Optimistic: the row shows done at once; the toast offers Undo, which is
// another action (reopenTask, 07-api §1.2), not a client rollback.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { TaskRow, useToast } from '@/components/vcs'
import type { MyTaskRow } from '@/lib/data/tasks'
import { completeTaskAction, reopenTaskAction } from './actions'

export function TaskTickRow({ row, overdue, dueTone }: { row: MyTaskRow; overdue?: boolean; dueTone?: 'alert' | 'warn' | 'neutral' }) {
  const router = useRouter()
  const toast = useToast()
  const [done, setDone] = useState(row.status === 'done')
  const [, start] = useTransition()

  return (
    <TaskRow
      title={row.title}
      type={row.type}
      context={row.context || undefined}
      owner={row.ownerName}
      due={row.dueLabel}
      overdue={overdue}
      dueTone={dueTone}
      reorder={row.isReorder}
      done={done}
      canTick={row.canTick}
      href={`/tasks/${row.id}`}
      onToggle={() => {
        if (done) return
        setDone(true)
        start(async () => {
          const fd = new FormData()
          fd.set('taskId', String(row.id))
          const r = await completeTaskAction(fd)
          if (!r.ok) {
            setDone(false)
            toast.show(r.error.message)
            return
          }
          toast.show(r.toast ?? 'Done', {
            onUndo: async () => {
              setDone(false)
              const u = await reopenTaskAction(row.id)
              if (!u.ok) toast.show(u.error.message)
              router.refresh()
            },
          })
          // No refresh here: the ticked row stays, struck through, until the
          // page is left (design 3.4, BUG-7).
        })
      }}
    />
  )
}
