'use client'

// Edit · Update (a planned meeting: what happened), for the person who logged
// the meeting or a manager.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Field, FormError, Overlay, Segmented, TextArea, useDirtyGuard, useSubmit } from '@/components/vcs'
import type { MeetingFormOptions } from '@/lib/data/options'
import { closeMeetingAction } from '../actions'
import { MeetingDialog, type MeetingDraft } from '../meeting-dialog'

type Closed = 'completed' | 'cancelled' | 'no_show'
const CLOSED: { value: Closed; label: string }[] = [
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No-show' },
]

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
  const [editing, setEditing] = useState(Boolean(openEdit))
  const [closing, setClosing] = useState(false)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Button variant={canComplete ? 'secondary' : 'primary'} icon="edit" onClick={() => setEditing(true)}>
        Edit
      </Button>
      {canComplete ? (
        <Button icon="check" onClick={() => setClosing(true)}>
          Update
        </Button>
      ) : null}
      {closing ? <UpdatePastMeeting id={meeting.id!} outcome={meeting.outcomeNotes} onClose={() => setClosing(false)} /> : null}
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

function UpdatePastMeeting({ id, outcome, onClose }: { id: number; outcome: string; onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState<{ status: Closed; outcomeNotes: string }>({ status: 'completed', outcomeNotes: outcome })
  const { dirty } = useDirtyGuard(v)
  const { errors, formError, pending, run } = useSubmit<void>('upm', () => {
    onClose()
    router.refresh()
  })
  return (
    <Overlay
      open
      title="Update meeting"
      phone="sheet"
      dirty={dirty}
      onClose={onClose}
      action={{
        label: 'Save',
        loading: pending,
        onClick: () => run({}, () => closeMeetingAction({ meetingId: id, status: v.status, outcomeNotes: v.outcomeNotes.trim() || null })),
      }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <FormError message={formError} />
        <Field label="Status" fieldId="upm-status" required error={errors.status}>
          <Segmented id="upm-status" ariaLabel="Status" options={CLOSED} value={v.status} onChange={(status) => setV((o) => ({ ...o, status }))} />
        </Field>
        <Field label="Outcome" fieldId="upm-outcomeNotes" error={errors.outcomeNotes} hint="What happened, what was agreed">
          <TextArea id="upm-outcomeNotes" value={v.outcomeNotes} onChange={(x) => setV((o) => ({ ...o, outcomeNotes: x }))} rows={4} />
        </Field>
      </div>
    </Overlay>
  )
}
