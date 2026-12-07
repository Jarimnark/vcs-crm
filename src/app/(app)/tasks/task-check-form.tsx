'use client'

// Thin client wrapper that turns a TaskRow checkbox toggle into a Server
// Action POST. The row renders dumb markup; this adds behavior.

import { useTransition } from 'react'
import { TaskRow } from '@/components/vcs'
import { completeTaskAction } from './actions'

type Props = {
  id: number
  title: string
  context?: string
  dueDate: string
  dueLabel: string
  overdue?: boolean
  dueTone?: 'alert' | 'warn' | 'neutral'
  isReorder?: boolean
  done?: boolean
}

export function TaskCheckRow(p: Props) {
  const [pending, start] = useTransition()
  return (
    <TaskRow
      title={p.title}
      context={p.context}
      due={p.dueLabel}
      overdue={p.overdue}
      dueTone={p.dueTone}
      reorder={p.isReorder}
      done={p.done || pending}
      href={`/tasks/${p.id}`}
      onToggle={() => {
        start(async () => {
          const fd = new FormData()
          fd.set('taskId', String(p.id))
          await completeTaskAction(fd)
        })
      }}
    />
  )
}
