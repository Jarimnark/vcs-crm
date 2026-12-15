'use client'

// "Log meeting": the page's one main action; also + New (/meetings/new
// redirects here with ?new=1) and the record pages.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/vcs'
import type { MeetingFormOptions } from '@/lib/data/options'
import { MeetingDialog, emptyMeeting, type MeetingDraft } from './meeting-dialog'

export function LogMeetingLauncher({
  options,
  openOnLoad,
  preset,
  label = 'Log meeting',
  variant = 'primary',
}: {
  options: MeetingFormOptions
  openOnLoad?: boolean
  preset?: Partial<MeetingDraft>
  label?: string
  variant?: 'primary' | 'secondary'
}) {
  const router = useRouter()
  const [open, setOpen] = useState(Boolean(openOnLoad))
  const [seq, setSeq] = useState(0)
  return (
    <>
      <Button
        icon="calendar"
        variant={variant}
        onClick={() => {
          setSeq((n) => n + 1)
          setOpen(true)
        }}
      >
        {label}
      </Button>
      {open ? (
        <MeetingDialog
          key={seq}
          options={options}
          initial={emptyMeeting(preset)}
          onClose={() => {
            setOpen(false)
            if (openOnLoad) router.replace(window.location.pathname)
          }}
        />
      ) : null}
    </>
  )
}
