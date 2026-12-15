'use client'

// The progress ladder on the project (design 2.2, 3.2): it fills its panel,
// 10 across (two rows of five on a phone). A click saves at once; the toast
// offers Undo, which sets the step back (another action, 07-api §1.2).
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ProgressLadder, useToast } from '@/components/vcs'
import type { ProjectType } from '@/db/schema'
import { progressDefinition } from '@/lib/projects/labels'
import { setProgressAction } from './actions'

export function ProgressLadderForm({
  projectId,
  value,
  type,
  disabled,
}: {
  projectId: number
  value: number
  type: ProjectType
  disabled?: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const [shown, setShown] = useState(value)
  const [seen, setSeen] = useState(value)
  const [pending, start] = useTransition()
  if (value !== seen) {
    setSeen(value)
    setShown(value)
  }

  function save(next: number, previous: number, undoable: boolean) {
    setShown(next)
    start(async () => {
      const r = await setProgressAction({ projectId, progress: next, previous })
      if (!r.ok) {
        setShown(previous)
        toast.show(r.error.message)
        return
      }
      router.refresh()
      toast.show(
        `Progress ${previous}% → ${next}%`,
        undoable ? { onUndo: () => save(previous, next, false) } : undefined,
      )
    })
  }

  return (
    <ProgressLadder
      value={shown}
      label={progressDefinition(shown, type)}
      disabled={disabled || pending}
      ariaLabel="Project progress"
      onChange={(next) => {
        if (next !== shown) save(next, shown, true)
      }}
    />
  )
}
