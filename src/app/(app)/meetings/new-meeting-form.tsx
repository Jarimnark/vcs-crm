'use client'

// Log a meeting — matches the Phase 1 prototype's form shape (page_04/05).
// On save, if the meeting is marked anything other than "planned", open an
// inline expense sheet (Flow G). The sheet can be skipped — the privacy line
// mirrors the prototype: "🔒 Only you and your manager can see this."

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
import { saveExpenseForMeeting, saveMeeting, type SaveMeetingResult } from './actions'

type Opt = { id: number; name: string }
type ProjOpt = Opt & { accountId: number; status: string }
type PersonOpt = Opt & { accountId: number }

type Props = {
  accounts: Opt[]
  projects: ProjOpt[]
  people: PersonOpt[]
}

type MeetingStatus = 'planned' | 'completed' | 'cancelled' | 'no_show'
type MeetingMode = 'client_site' | 'office' | 'online' | 'phone'

const STATUS_OPTIONS: { value: MeetingStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No-show' },
]

const MODE_OPTIONS: { value: MeetingMode; label: string }[] = [
  { value: 'client_site', label: 'Client site' },
  { value: 'office', label: 'Our office' },
  { value: 'online', label: 'Online' },
  { value: 'phone', label: 'Phone' },
]

function todayIso(): string {
  const bkk = new Date(Date.now() + 7 * 3600 * 1000)
  return bkk.toISOString().slice(0, 10)
}

export function NewMeetingForm({ accounts, projects, people }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()

  const [title, setTitle] = useState('')
  const [accountId, setAccountId] = useState<string>('')
  const [projectIds, setProjectIds] = useState<Set<number>>(new Set())
  const [personIds, setPersonIds] = useState<Set<number>>(new Set())
  const [date, setDate] = useState<string>(todayIso())
  const [startTime, setStartTime] = useState<string>('')
  const [durationHours, setDurationHours] = useState<string>('')
  const [mode, setMode] = useState<MeetingMode>('client_site')
  const [location, setLocation] = useState<string>('')
  const [agenda, setAgenda] = useState<string>('')
  const [outcome, setOutcome] = useState<string>('')
  const [status, setStatus] = useState<MeetingStatus>('completed')

  const [titleError, setTitleError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  // After save: either go straight to /meetings/{id}, or open the expense sheet.
  const [expenseOpen, setExpenseOpen] = useState<null | { meetingId: number; projectId: number | null }>(null)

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
      const result: SaveMeetingResult = await saveMeeting({
        title: title.trim(),
        accountId: accountId ? Number(accountId) : null,
        status,
        meetingDate: date,
        startTime: startTime || null,
        durationHours: durationHours || null,
        mode,
        location: location.trim() || null,
        agenda: agenda.trim() || null,
        outcomeNotes: outcome.trim() || null,
        projectIds: Array.from(projectIds),
        attendeePersonIds: Array.from(personIds),
      })
      if (!result.ok) {
        setFormError(result.error)
        if (result.fields?.title) setTitleError(result.fields.title)
        return
      }
      if (result.askExpense) {
        setExpenseOpen({ meetingId: result.id, projectId: result.projectId })
      } else {
        router.push(`/meetings/${result.id}`)
      }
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

        <Field label="Mode" fieldId="mt-mode" group>
          <Segmented<MeetingMode> id="mt-mode" value={mode} onChange={setMode} options={MODE_OPTIONS} />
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

      {expenseOpen ? (
        <ExpenseSheet
          meetingId={expenseOpen.meetingId}
          projectId={expenseOpen.projectId}
          meetingDate={date}
          onDone={() => router.push(`/meetings/${expenseOpen.meetingId}`)}
        />
      ) : null}
    </>
  )
}

/* ---------- Expense sheet ---------- */

type ExpenseCategory = 'travel' | 'fuel' | 'accommodation' | 'entertainment' | 'other'

const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: 'travel', label: 'Travel' },
  { value: 'fuel', label: 'Fuel' },
  { value: 'accommodation', label: 'Accommodation' },
  { value: 'entertainment', label: 'Entertainment' },
  { value: 'other', label: 'Other' },
]

function ExpenseSheet({
  meetingId,
  projectId,
  meetingDate,
  onDone,
}: {
  meetingId: number
  projectId: number | null
  meetingDate: string
  onDone: () => void
}) {
  const [pending, start] = useTransition()
  const [category, setCategory] = useState<ExpenseCategory>('travel')
  const [amount, setAmount] = useState<string>('')
  const [amountError, setAmountError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function skip() {
    onDone()
  }

  function save() {
    setAmountError(null)
    setError(null)
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
      setAmountError('Enter an amount, e.g. 350 or 450.50')
      return
    }
    start(async () => {
      const r = await saveExpenseForMeeting({
        meetingId,
        expenseDate: meetingDate,
        category,
        amount,
        projectId,
      })
      if (!r.ok) {
        setError(r.error)
        return
      }
      onDone()
    })
  }

  return (
    <Sheet
      open
      onClose={skip}
      variant="dialog"
      title="Add expense?"
      footer={
        <>
          <Button variant="ghost" onClick={skip} disabled={pending}>
            Skip
          </Button>
          <Button icon="check" onClick={save} disabled={pending}>
            {pending ? 'Saving…' : 'Save expense'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 16 }}>
        {error ? <Banner tone="alert">{error}</Banner> : null}

        <Field label="Category" fieldId="ex-cat" group>
          <Segmented<ExpenseCategory>
            id="ex-cat"
            value={category}
            onChange={setCategory}
            options={EXPENSE_CATEGORIES}
            wrap
          />
        </Field>

        <Field label="Amount (THB)" fieldId="ex-amount" required error={amountError ?? undefined}>
          <TextInput
            id="ex-amount"
            value={amount}
            onChange={setAmount}
            inputMode="decimal"
            placeholder="e.g. 450"
          />
        </Field>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 10px',
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-md)',
            fontSize: 13,
            color: 'var(--ink-muted)',
          }}
        >
          <span aria-hidden="true">🔒</span>
          Only you and your manager can see this.
        </div>
      </div>
    </Sheet>
  )
}

/* ---------- Tiny chip set (styled from globals.css `.chips`) ---------- */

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
