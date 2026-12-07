'use client'

// Client wrapper around the DS ProgressLadder. Each step click fires
// setProgressAction via a transition — no page reload required.

import { useTransition } from 'react'
import { ProgressLadder } from '@/components/vcs'
import { setProgressAction } from './actions'

export function ProgressLadderForm({
  projectId,
  value,
  label,
  disabled,
}: {
  projectId: number
  value: number
  label?: string
  disabled?: boolean
}) {
  const [pending, start] = useTransition()
  return (
    <ProgressLadder
      value={value}
      label={label}
      disabled={disabled || pending}
      ariaLabel="Project progress"
      onChange={(next) => {
        if (next === value) return
        const fd = new FormData()
        fd.set('projectId', String(projectId))
        fd.set('progress', String(next))
        start(() => setProgressAction(fd))
      }}
    />
  )
}
