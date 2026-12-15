'use client'

// "New task": the page's one main action. Also opened by + New (/tasks/new
// redirects to /tasks?new=1).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/vcs'
import { todayIso } from '@/lib/format/date'
import type { TaskFormOptions } from '@/lib/data/options'
import { TaskDialog, type TaskDraft } from './task-dialog'

export function NewTaskLauncher({
  options,
  me,
  openOnLoad,
  link,
  label = 'New task',
  variant = 'primary',
  look = 'button',
}: {
  options: TaskFormOptions
  me: string
  openOnLoad?: boolean
  /** Opened from a record: the task belongs to it (3.3). */
  link?: { projectId?: number | null; accountId?: number | null }
  label?: string
  variant?: 'primary' | 'secondary'
  /** `add`: the "+ Add task" link in a panel header (design 3.2). */
  look?: 'button' | 'add'
}) {
  const router = useRouter()
  const [open, setOpen] = useState(Boolean(openOnLoad))
  const [seq, setSeq] = useState(0)
  const initial: TaskDraft = {
    title: '',
    dueDate: todayIso(),
    assigneeUserId: me,
    typeId: null,
    projectId: link?.projectId ?? null,
    accountId: link?.accountId ?? null,
    personId: null,
    description: '',
  }
  return (
    <>
      {look === 'add' ? (
        <button
          type="button"
          className="vcs-add"
          onClick={() => {
            setSeq((n) => n + 1)
            setOpen(true)
          }}
        >
          + {label}
        </button>
      ) : (
        <Button
          icon="plus"
          variant={variant}
          onClick={() => {
            setSeq((n) => n + 1)
            setOpen(true)
          }}
        >
          {label}
        </Button>
      )}
      {open ? (
        <TaskDialog
          key={seq}
          open
          options={options}
          me={me}
          initial={initial}
          onClose={() => {
            setOpen(false)
            if (openOnLoad) router.replace(window.location.pathname)
          }}
        />
      ) : null}
    </>
  )
}
