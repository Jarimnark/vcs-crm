'use client'

// The account's buttons (design 3.2 record frame): New project is the main
// action, then Log meeting (desktop and tablet; phone has it as a big button
// under the title) and Edit. Anyone may edit an account or its contacts
// (07-api §2), so there is no read-only state here.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Icon } from '@/components/vcs'
import type { MeetingFormOptions } from '@/lib/data/options'
import { LogMeetingLauncher } from '../../meetings/log-meeting-launcher'
import { EditAccountDialog, PersonDialog, type EditableAccount, type EditablePerson } from '../account-dialogs'

export function AccountActions({
  account,
  meetingOptions,
  openEdit,
}: {
  account: EditableAccount
  meetingOptions: MeetingFormOptions
  openEdit?: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(Boolean(openEdit))
  return (
    <div className="vcs-rec__acts">
      <span className="vcs-only-wide">
        <LogMeetingLauncher options={meetingOptions} preset={{ accountId: account.id }} variant="secondary" />
      </span>
      <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>
        Edit
      </Button>
      <Button icon="plus" href={`/projects?new=1&account=${account.id}`}>
        New project
      </Button>
      {editing ? (
        <EditAccountDialog
          account={account}
          onClose={() => {
            setEditing(false)
            if (openEdit) router.replace(window.location.pathname)
          }}
        />
      ) : null}
    </div>
  )
}

/** "+ Add contact" in the Contacts panel header (3.2 Adding). */
export function AddContactButton({ accountId }: { accountId: number }) {
  const [open, setOpen] = useState(false)
  const [seq, setSeq] = useState(0)
  return (
    <>
      <button
        type="button"
        className="vcs-add"
        onClick={() => {
          setSeq((n) => n + 1)
          setOpen(true)
        }}
      >
        + Add contact
      </button>
      {open ? <PersonDialog key={seq} accountId={accountId} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

export function EditContactButton({ accountId, person, openOnLoad }: { accountId: number; person: EditablePerson; openOnLoad?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(Boolean(openOnLoad))
  return (
    <>
      <button type="button" className="vcs-iconbtn vcs-iconbtn--light" aria-label={`Edit ${person.name}`} onClick={() => setOpen(true)}>
        <Icon name="edit" size={18} />
      </button>
      {open ? (
        <PersonDialog
          accountId={accountId}
          person={person}
          onClose={() => {
            setOpen(false)
            if (openOnLoad) router.replace(window.location.pathname)
          }}
        />
      ) : null}
    </>
  )
}
