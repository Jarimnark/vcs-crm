'use client'

// New-task modal — matches the Phase 1 prototype (image: tasks sheet).
// The parent passes pre-loaded option lists so the sheet doesn't fetch on open.

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  Banner,
  Button,
  Field,
  Segmented,
  Select,
  Sheet,
  TextArea,
  TextInput,
} from '@/components/vcs'
import { createTaskAction } from './actions'

type Opt = { id: number; name: string }
type ProjOpt = Opt & { accountId: number; status: string }
type PersonOpt = Opt & { accountId: number }
type PicklistOpt = { id: number; label: string }

type Props = {
  accounts: Opt[]
  projects: ProjOpt[]
  people: PersonOpt[]
  taskTypes: PicklistOpt[]
}

type When = 'today' | 'tomorrow' | 'pick'

function todayIso(): string {
  const d = new Date()
  const bkk = new Date(d.getTime() + 7 * 3600 * 1000)
  return bkk.toISOString().slice(0, 10)
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

function resolveDate(when: When, pickedDate: string): string {
  switch (when) {
    case 'today':
      return todayIso()
    case 'tomorrow':
      return addDays(todayIso(), 1)
    case 'pick':
      return pickedDate
  }
}

export function NewTaskButton(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button icon="plus" onClick={() => setOpen(true)}>
        New
      </Button>
      {open ? <NewTaskSheet {...props} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function NewTaskSheet({ accounts, projects, people, taskTypes, onClose }: Props & { onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [when, setWhen] = useState<When>('today')
  const [pickedDate, setPickedDate] = useState(todayIso())
  const [accountId, setAccountId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [typeId, setTypeId] = useState('')
  const [personId, setPersonId] = useState('')
  const [titleError, setTitleError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const projectOptions = useMemo(() => {
    if (!accountId) return projects
    const aid = Number(accountId)
    return projects.filter((p) => p.accountId === aid)
  }, [accountId, projects])

  const personOptions = useMemo(() => {
    if (!accountId) return []
    const aid = Number(accountId)
    return people.filter((p) => p.accountId === aid)
  }, [accountId, people])

  function submit() {
    setTitleError(null)
    setSubmitError(null)
    if (!title.trim()) {
      setTitleError('Give the task a title')
      return
    }
    const dueDate = resolveDate(when, pickedDate)
    if (!dueDate) {
      setSubmitError('Pick a date')
      return
    }

    start(async () => {
      const fd = new FormData()
      fd.set('title', title.trim())
      fd.set('description', description.trim())
      fd.set('dueDate', dueDate)
      fd.set('assigneeUserId', '') // Server action defaults to caller
      if (typeId) fd.set('typeId', typeId)
      if (projectId) fd.set('projectId', projectId)
      if (accountId && !projectId) fd.set('accountId', accountId)
      if (personId) fd.set('personId', personId)

      try {
        await createTaskAction(fd)
        // createTaskAction redirects to /tasks/{id}. If it instead returns here
        // (e.g. redirects suppressed), refresh the list.
        router.refresh()
        onClose()
      } catch (err) {
        // Next.js throws NEXT_REDIRECT internally — swallow and close.
        if (err instanceof Error && err.message.startsWith('NEXT_REDIRECT')) {
          onClose()
          return
        }
        setSubmitError('Could not save. Try again.')
      }
    })
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="New task"
      variant="dialog"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button icon="plus" onClick={submit} disabled={pending}>
            {pending ? 'Adding…' : 'Add task'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {submitError ? <Banner tone="alert">{submitError}</Banner> : null}

        <Field label="Title" fieldId="nt-title" required error={titleError ?? undefined}>
          <TextInput
            id="nt-title"
            value={title}
            onChange={setTitle}
            placeholder="e.g. Call K. Anan about the PO"
            autoComplete="off"
          />
        </Field>

        <Field label="Description" fieldId="nt-desc">
          <TextArea
            id="nt-desc"
            value={description}
            onChange={setDescription}
            placeholder="What exactly needs doing, for whom, any details to remember"
            rows={3}
          />
        </Field>

        <Field label="When" fieldId="nt-when" group>
          <Segmented<When>
            id="nt-when"
            value={when}
            onChange={setWhen}
            ariaLabel="When is this due"
            options={[
              { value: 'today', label: 'Today' },
              { value: 'tomorrow', label: 'Tomorrow' },
              { value: 'pick', label: 'Pick date' },
            ]}
          />
        </Field>

        {when === 'pick' ? (
          <Field label="Date" fieldId="nt-date" required>
            <TextInput id="nt-date" type="date" value={pickedDate} onChange={setPickedDate} />
          </Field>
        ) : null}

        <Field label="Account" fieldId="nt-acc">
          <Select
            id="nt-acc"
            value={accountId}
            onChange={(v) => {
              setAccountId(v)
              setProjectId('')
              setPersonId('')
            }}
            options={accounts.map((a) => ({ value: String(a.id), label: a.name }))}
            placeholder="No account"
          />
        </Field>

        <Field label="Project" fieldId="nt-proj">
          <Select
            id="nt-proj"
            value={projectId}
            onChange={setProjectId}
            options={projectOptions.map((p) => ({ value: String(p.id), label: p.name }))}
            placeholder="No project"
          />
        </Field>

        <Field label="Type" fieldId="nt-type">
          <Select
            id="nt-type"
            value={typeId}
            onChange={setTypeId}
            options={taskTypes.map((t) => ({ value: String(t.id), label: t.label }))}
            placeholder="General"
          />
        </Field>

        <Field
          label="Contact"
          fieldId="nt-person"
          hint={!accountId ? 'Choose an account first to pick one of its people.' : undefined}
        >
          <Select
            id="nt-person"
            value={personId}
            onChange={setPersonId}
            disabled={!accountId}
            options={personOptions.map((p) => ({ value: String(p.id), label: p.name }))}
            placeholder="No contact"
          />
        </Field>
      </div>
    </Sheet>
  )
}
