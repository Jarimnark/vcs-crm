'use client'

// Edit · Mark done / Reopen for someone who may change the task.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button, useToast } from '@/components/vcs'
import type { TaskFormOptions } from '@/lib/data/options'
import { completeTaskAction, reopenTaskAction } from '../actions'
import { TaskDialog, type TaskDraft } from '../task-dialog'

export function TaskActions({
  task,
  options,
  me,
}: {
  task: { id: number; status: string; draft: TaskDraft }
  options: TaskFormOptions
  me: string
}) {
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [pending, start] = useTransition()
  const done = task.status === 'done'

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>
        Edit
      </Button>
      <Button
        icon={done ? undefined : 'check'}
        variant={done ? 'secondary' : 'primary'}
        loading={pending}
        loadingLabel={done ? 'Reopening…' : 'Saving…'}
        onClick={() =>
          start(async () => {
            if (done) {
              const r = await reopenTaskAction(task.id)
              toast.show(r.ok ? 'Task reopened' : r.error.message)
            } else {
              const fd = new FormData()
              fd.set('taskId', String(task.id))
              const r = await completeTaskAction(fd)
              if (!r.ok) toast.show(r.error.message)
              else
                toast.show(r.toast ?? 'Done', {
                  onUndo: async () => {
                    await reopenTaskAction(task.id)
                    router.refresh()
                  },
                })
            }
            router.refresh()
          })
        }
      >
        {done ? 'Reopen' : 'Mark done'}
      </Button>
      {editing ? <TaskDialog open options={options} me={me} initial={task.draft} onClose={() => setEditing(false)} /> : null}
    </div>
  )
}
