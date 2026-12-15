'use client'

// Edit · Mark completed, for the person who logged the meeting or a manager.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button, useToast } from '@/components/vcs'
import type { MeetingFormOptions } from '@/lib/data/options'
import { completeMeetingAction } from '../actions'
import { MeetingDialog, type MeetingDraft } from '../meeting-dialog'

export function MeetingActions({
  meeting,
  options,
  canComplete,
  openEdit,
}: {
  meeting: MeetingDraft
  options: MeetingFormOptions
  canComplete: boolean
  openEdit?: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState(Boolean(openEdit))
  const [pending, start] = useTransition()
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Button variant={canComplete ? 'secondary' : 'primary'} icon="edit" onClick={() => setEditing(true)}>
        Edit
      </Button>
      {canComplete ? (
        <Button
          icon="check"
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await completeMeetingAction(meeting.id!)
              toast.show(r.ok ? (r.toast ?? 'Meeting marked completed') : r.error.message)
              router.refresh()
            })
          }
        >
          Mark completed
        </Button>
      ) : null}
      {editing ? (
        <MeetingDialog
          options={options}
          initial={meeting}
          onClose={() => {
            setEditing(false)
            if (openEdit) router.replace(`/meetings/${meeting.id}`)
          }}
        />
      ) : null}
    </div>
  )
}
