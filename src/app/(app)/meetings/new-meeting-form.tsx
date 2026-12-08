'use client'

// Log a meeting — matches the Phase 1 prototype's form shape (page_04/05).
// Visit type comes from the Admin-managed picklist (v1.3). Rebuilt into the
// design-system dialog in phase 7.

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  Banner,
  Button,
  Field,
  Segmented,
  Select,
  TextArea,
  TextInput,
} from '@/components/vcs'
import { saveMeeting } from './actions'

type Opt = { id: number; name: string }
type ProjOpt = Opt & { accountId: number; status: string }
type PersonOpt = Opt & { accountId: number }

type Props = {
  accounts: Opt[]
  projects: ProjOpt[]
  people: PersonOpt[]
  visitTypes: { id: number; label: string }[]
}

type MeetingStatus = 'planned' | 'completed' | 'cancelled' | 'no_show'

const STATUS_OPTIONS: { value: MeetingStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No-show' },
]

function todayIso(): string {
  const bkk = new Date(Date.now() + 7 * 3600 * 1000)
  return bkk.toISOString().slice(0, 10)
}

export function NewMeetingForm({ accounts, projects, people, visitTypes }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()

  const [title, setTitle] = useState('')
  const [accountId, setAccountId] = useState<string>('')
  const [projectIds, setProjectIds] = useState<Set<number>>(new Set())
  const [personIds, setPersonIds] = useState<Set<number>>(new Set())
  const [date, setDate] = useState<string>(todayIso())
  const [startTime, setStartTime] = useState<string>('')
  const [durationHours, setDurationHours] = useState<string>('')
  const [visitTypeId, setVisitTypeId] = useState<string>(visitTypes[0] ? String(visitTypes[0].id) : '')
  const [location, setLocation] = useState<string>('')
  const [agenda, setAgenda] = useState<string>('')
  const [outcome, setOutcome] = useState<string>('')
  const [status, setStatus] = useState<MeetingStatus>('completed')

  // One id per form: a retry after a dropped connection must not log twice.
  const [clientRequestId] = useState(() => crypto.randomUUID())
  const [titleError, setTitleError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const accountProjects = useMemo(() => {
    if (!accountId) return []
    const aid = Number(accountId)
    return projects.filter((p) => p.accountId === aid)
  }, [accountId, projects])

  const accountPeople = useMemo(() => {
    if (!accountId) return []
    const aid = Number(accountId)
    return people.filter((p) => p.accountId === aid)
  }, [accountId, people])

  function toggleProject(id: number) {
    setProjectIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function togglePerson(id: number) {
    setPersonIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function submit() {
    setTitleError(null)
    setFormError(null)
    if (!title.trim()) {
      setTitleError('Give the meeting a title')
      return
    }
    start(async () => {
      const result = await saveMeeting({
        clientRequestId,
        title: title.trim(),
        accountId: accountId ? Number(accountId) : null,
        status,
        meetingDate: date,
        startTime: startTime || null,
        durationHours: durationHours || null,
        visitTypeId: visitTypeId ? Number(visitTypeId) : null,
        location: location.trim() || null,
        agenda: agenda.trim() || null,
        outcomeNotes: outcome.trim() || null,
        projectIds: Array.from(projectIds),
        attendeePersonIds: Array.from(personIds),
      })
      if (!result.ok) {
        setFormError(result.error.message)
        if (result.error.fields?.title) setTitleError(result.error.fields.title)
        return
      }
      router.push(`/meetings/${result.data.id}`)
    })
  }

  return (
    <>
      <div style={{ display: 'grid', gap: 16, maxWidth: 640 }}>
        {formError ? <Banner tone="alert">{formError}</Banner> : null}

        <Field label="Account" fieldId="mt-account" hint="A relationship visit may have none.">
          <Select
            id="mt-account"
            value={accountId}
            onChange={(v) => {
              setAccountId(v)
              setProjectIds(new Set())
              setPersonIds(new Set())
            }}
            options={accounts.map((a) => ({ value: String(a.id), label: a.name }))}
            placeholder="— none —"
          />
        </Field>

        <Field label="Title" fieldId="mt-title" required error={titleError ?? undefined}>
          <TextInput
            id="mt-title"
            value={title}
            onChange={setTitle}
            placeholder="e.g. AD4950 trial review"
          />
        </Field>

        {accountId ? (
          <>
            <Field label="Projects covered" fieldId="mt-projects" group hint={accountProjects.length === 0 ? 'No projects on this account.' : undefined}>
              <ChipSet>
                {accountProjects.map((p) => (
                  <Chip key={p.id} checked={projectIds.has(p.id)} onToggle={() => toggleProject(p.id)}>
                    {p.name}
                  </Chip>
                ))}
              </ChipSet>
            </Field>

            <Field label="External attendees" fieldId="mt-people" group hint={accountPeople.length === 0 ? 'No contacts on this account.' : undefined}>
              <ChipSet>
                {accountPeople.map((p) => (
                  <Chip key={p.id} checked={personIds.has(p.id)} onToggle={() => togglePerson(p.id)}>
                    {p.name}
                  </Chip>
                ))}
              </ChipSet>
            </Field>
          </>
        ) : null}

        <Field label="Agenda" fieldId="mt-agenda">
          <TextArea id="mt-agenda" value={agenda} onChange={setAgenda} rows={2} placeholder="What is the meeting for?" />
        </Field>

        <Field label="Outcome" fieldId="mt-outcome" hint="What the customer said, and what happens next.">
          <TextArea
            id="mt-outcome"
            value={outcome}
            onChange={setOutcome}
            rows={4}
            placeholder="e.g. K. Somchai approved the AD4950 trial. Send TDS by Friday."
          />
        </Field>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Date" fieldId="mt-date" required>
            <TextInput id="mt-date" type="date" value={date} onChange={setDate} />
          </Field>
          <Field label="Duration (hours)" fieldId="mt-duration">
            <TextInput
              id="mt-duration"
              value={durationHours}
              onChange={setDurationHours}
              inputMode="decimal"
              placeholder="1.5"
            />
          </Field>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Start time" fieldId="mt-start">
            <TextInput id="mt-start" type="time" value={startTime} onChange={setStartTime} />
          </Field>
          <Field label="Location" fieldId="mt-location">
            <TextInput
              id="mt-location"
              value={location}
              onChange={setLocation}
              placeholder="e.g. Rayong plant, room 2"
            />
          </Field>
        </div>

        <Field label="Visit type" fieldId="mt-visit-type">
          <Select
            id="mt-visit-type"
            value={visitTypeId}
            onChange={setVisitTypeId}
            placeholder="Not set"
            options={visitTypes.map((v) => ({ value: String(v.id), label: v.label }))}
          />
        </Field>

        <Field label="Status" fieldId="mt-status" group>
          <Segmented<MeetingStatus> id="mt-status" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
        </Field>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="ghost" href="/meetings" disabled={pending}>
            Cancel
          </Button>
          <Button icon="plus" onClick={submit} disabled={pending}>
            {pending ? 'Saving…' : 'Save meeting'}
          </Button>
        </div>
      </div>

    </>
  )
}

function ChipSet({ children }: { children: React.ReactNode }) {
  return <div className="chips">{children}</div>
}

function Chip({
  checked,
  onToggle,
  children,
}: {
  checked: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <label>
      <input type="checkbox" checked={checked} onChange={onToggle} />
      {children}
    </label>
  )
}
