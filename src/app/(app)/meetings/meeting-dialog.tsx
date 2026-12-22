'use client'

// Log meeting / Edit meeting (design 3.3: wide dialog on desktop, full screen
// on phone). A meeting may have no account (a relationship visit); with one,
// its projects and contacts can be ticked. The person logging it is the owner
// and an internal attendee (07-api §4.6). One clientRequestId per dialog: a
// retry after a dropped connection never logs twice.
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  useClearErrorsOnInput,
  Banner,
  Check,
  Combo,
  DateField,
  Field,
  Overlay,
  Select,
  TextArea,
  TextInput,
  useDirtyGuard,
  useToast,
} from '@/components/vcs'
import { todayIso } from '@/lib/format/date'
import type { MeetingFormOptions } from '@/lib/data/options'
import { saveMeetingAction } from './actions'

type Status = 'planned' | 'completed' | 'cancelled' | 'no_show'

export type MeetingDraft = {
  id?: number
  expectedUpdatedAt?: string
  title: string
  meetingDate: string | null
  startTime: string
  durationHours: string
  visitTypeId: number | null
  status: Status
  accountId: number | null
  projectIds: number[]
  attendeePersonIds: number[]
  /** Our team besides the owner. */
  attendeeUserIds: string[]
  ownerUserId?: string
  location: string
  agenda: string
  outcomeNotes: string
}

export function emptyMeeting(over: Partial<MeetingDraft> = {}): MeetingDraft {
  return {
    title: '',
    meetingDate: todayIso(),
    startTime: '',
    durationHours: '',
    visitTypeId: null,
    status: 'completed',
    accountId: null,
    projectIds: [],
    attendeePersonIds: [],
    attendeeUserIds: [],
    location: '',
    agenda: '',
    outcomeNotes: '',
    ...over,
  }
}

const STATUSES: { value: Status; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No-show' },
]

export function MeetingDialog({
  options,
  initial,
  onClose,
}: {
  options: MeetingFormOptions
  initial: MeetingDraft
  onClose: () => void
}) {
  const router = useRouter()
  const toast = useToast()
  const editing = initial.id != null
  const [m, setM] = useState<MeetingDraft>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  useClearErrorsOnInput('mt', setErrors)
  const [formError, setFormError] = useState<string | null>(null)
  const [dateText, setDateText] = useState<string | null>(null)
  const [clientRequestId] = useState(() => crypto.randomUUID())
  const [pending, start] = useTransition()
  const { dirty } = useDirtyGuard(m)
  const set = <K extends keyof MeetingDraft>(k: K, v: MeetingDraft[K]) => setM((x) => ({ ...x, [k]: v }))
  const toggle = (k: 'projectIds' | 'attendeePersonIds', id: number) =>
    setM((x) => ({ ...x, [k]: x[k].includes(id) ? x[k].filter((y) => y !== id) : [...x[k], id] }))

  const accountOptions = useMemo(() => options.accounts.map((a) => ({ value: String(a.id), label: a.name })), [options.accounts])
  const projects = m.accountId ? options.projects.filter((p) => p.accountId === m.accountId && p.status !== 'lost') : []
  const people = m.accountId ? options.people.filter((p) => p.accountId === m.accountId) : []
  const owner = m.ownerUserId ?? options.me
  const team = options.users.filter((u) => u.id !== owner)
  const toggleUser = (id: string) =>
    setM((x) => ({ ...x, attendeeUserIds: x.attendeeUserIds.includes(id) ? x.attendeeUserIds.filter((y) => y !== id) : [...x.attendeeUserIds, id] }))

  function submit() {
    const e: Record<string, string> = {}
    if (!m.title.trim()) e.title = 'Give the meeting a title'
    if (dateText) e.meetingDate = dateText
    else if (!m.meetingDate) e.meetingDate = 'Choose the date'
    if (m.durationHours && !/^\d{1,2}(\.\d{1,2})?$/.test(m.durationHours.trim())) e.durationHours = 'Hours, e.g. 1.5'
    setErrors(e)
    setFormError(null)
    if (Object.keys(e).length) {
      document.getElementById(`mt-${Object.keys(e)[0]}`)?.focus()
      return
    }
    start(async () => {
      const r = await saveMeetingAction({
        id: m.id,
        expectedUpdatedAt: m.expectedUpdatedAt,
        clientRequestId: editing ? null : clientRequestId,
        title: m.title.trim(),
        meetingDate: m.meetingDate,
        startTime: m.startTime || null,
        durationHours: m.durationHours.trim() || null,
        visitTypeId: m.visitTypeId,
        status: m.status,
        accountId: m.accountId,
        projectIds: m.projectIds,
        attendeePersonIds: m.attendeePersonIds,
        attendeeUserIds: m.attendeeUserIds,
        location: m.location.trim() || null,
        agenda: m.agenda.trim() || null,
        outcomeNotes: m.outcomeNotes.trim() || null,
      })
      if (!r.ok) {
        setErrors(r.error.fields ?? {})
        setFormError(r.error.message)
        return
      }
      toast.show(r.toast ?? 'Saved')
      onClose()
      if (!editing) router.push(`/meetings/${r.data.id}`)
      else router.refresh()
    })
  }

  return (
    <Overlay
      open
      title={editing ? 'Edit meeting' : 'Log meeting'}
      phone="full"
      wide
      dirty={dirty}
      onClose={onClose}
      action={{ label: editing ? 'Save changes' : 'Log meeting', onClick: submit, loading: pending }}
    >
      {formError ? (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <Banner tone="alert">{formError}</Banner>
        </div>
      ) : null}
      <div className="vcs-grid2" style={{ rowGap: 'var(--space-4)' }}>
        <div style={{ display: 'grid', gap: 'var(--space-4)', alignContent: 'start' }}>
          <Field label="Title" fieldId="mt-title" required error={errors.title}>
            <TextInput id="mt-title" value={m.title} onChange={(v) => set('title', v)} placeholder="e.g. AD4950 trial review" />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 'var(--space-3)' }}>
            <Field label="Date" fieldId="mt-meetingDate" required error={errors.meetingDate}>
              <DateField id="mt-meetingDate" value={m.meetingDate} onChange={(v) => set('meetingDate', v)} onTextError={setDateText} invalid={Boolean(errors.meetingDate)} />
            </Field>
            <Field label="Start" fieldId="mt-start">
              <TextInput id="mt-start" type="time" value={m.startTime} onChange={(v) => set('startTime', v)} />
            </Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)', gap: 'var(--space-3)' }}>
            <Field label="Hours" fieldId="mt-durationHours" error={errors.durationHours}>
              <TextInput id="mt-durationHours" value={m.durationHours} onChange={(v) => set('durationHours', v)} placeholder="1.5" />
            </Field>
            <Field label="Visit type" fieldId="mt-visit">
              <Select
                id="mt-visit"
                value={m.visitTypeId ? String(m.visitTypeId) : ''}
                onChange={(v) => set('visitTypeId', v ? Number(v) : null)}
                placeholder="Not set"
                options={options.visitTypes.map((t) => ({ value: String(t.id), label: t.label }))}
              />
            </Field>
          </div>
          <Field label="Status" fieldId="mt-status">
            <Select id="mt-status" value={m.status} onChange={(v) => set('status', v as Status)} options={STATUSES} />
          </Field>
          <Field label="Location" fieldId="mt-location">
            <TextInput id="mt-location" value={m.location} onChange={(v) => set('location', v)} placeholder="e.g. Rayong plant, room 2" />
          </Field>
        </div>
        <div style={{ display: 'grid', gap: 'var(--space-4)', alignContent: 'start' }}>
          <Field label="Account" fieldId="mt-account" hint="Optional: a relationship visit may have none." error={errors.projectIds}>
            <Combo
              id="mt-account"
              options={accountOptions}
              value={m.accountId ? String(m.accountId) : null}
              onChange={(v) => setM((x) => ({ ...x, accountId: v ? Number(v) : null, projectIds: [], attendeePersonIds: [] }))}
              placeholder="Search accounts"
            />
          </Field>
          {m.accountId ? (
            <>
              <Field label="Projects" fieldId="mt-projects" group>
                {projects.length === 0 ? (
                  <div className="vcs-field__value is-empty">No open projects at this account</div>
                ) : (
                  projects.map((p) => (
                    <Check key={p.id} label={p.name} checked={m.projectIds.includes(p.id)} onChange={() => toggle('projectIds', p.id)} />
                  ))
                )}
              </Field>
              <Field label="Customer attendees" fieldId="mt-people" group>
                {people.length === 0 ? (
                  <div className="vcs-field__value is-empty">No contacts at this account</div>
                ) : (
                  people.map((p) => (
                    <Check key={p.id} label={p.name} checked={m.attendeePersonIds.includes(p.id)} onChange={() => toggle('attendeePersonIds', p.id)} />
                  ))
                )}
              </Field>
            </>
          ) : null}
          {team.length ? (
            <Field label="Our team" fieldId="mt-team" group hint={owner === options.me ? 'You are in already' : 'The owner is in already'}>
              {team.map((u) => (
                <Check key={u.id} label={u.name} checked={m.attendeeUserIds.includes(u.id)} onChange={() => toggleUser(u.id)} />
              ))}
            </Field>
          ) : null}
          <Field label="Agenda" fieldId="mt-agenda">
            <TextArea id="mt-agenda" value={m.agenda} onChange={(v) => set('agenda', v)} rows={2} placeholder="What is the meeting for?" />
          </Field>
          <Field label="Outcome" fieldId="mt-outcome" hint="What the customer said, and what happens next.">
            <TextArea id="mt-outcome" value={m.outcomeNotes} onChange={(v) => set('outcomeNotes', v)} rows={3} />
          </Field>
        </div>
      </div>
    </Overlay>
  )
}
