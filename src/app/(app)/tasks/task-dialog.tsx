'use client'

// New task / Edit task (design 3.3, flows doc §D). Required fields only on
// create — title, due, assignee; the rest under More details. Opened from a
// record, the record shows at the top with Change. A project fixes the
// account (its own); no conflicting account can be picked (QA F2).
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  useClearErrorsOnInput,
  FormError,
  isStale,
  Combo,
  DateField,
  Field,
  LinkedChip,
  MoreDetails,
  Overlay,
  Segmented,
  Select,
  TextArea,
  TextInput,
  useDirtyGuard,
  useToast,
} from '@/components/vcs'
import { addDays, formatDate, todayIso } from '@/lib/format/date'
import type { TaskFormOptions } from '@/lib/data/options'
import { saveTaskAction } from './actions'

export type TaskDraft = {
  id?: number
  expectedUpdatedAt?: string
  title: string
  dueDate: string | null
  assigneeUserId: string
  typeId: number | null
  projectId: number | null
  accountId: number | null
  personId: number | null
  description: string
  status?: 'open' | 'in_progress' | 'done' | 'cancelled'
}

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
] as const

export function TaskDialog({
  open,
  onClose,
  options,
  initial,
  me,
}: {
  open: boolean
  onClose: () => void
  options: TaskFormOptions
  initial: TaskDraft
  me: string
}) {
  const router = useRouter()
  const toast = useToast()
  const editing = initial.id != null
  const [t, setT] = useState<TaskDraft>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  useClearErrorsOnInput('task', setErrors)
  const [formError, setFormError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [dateText, setDateText] = useState<string | null>(null)
  const [unlinked, setUnlinked] = useState(!initial.projectId && !initial.accountId)
  const [pending, start] = useTransition()
  const { dirty } = useDirtyGuard(t)
  const set = <K extends keyof TaskDraft>(k: K, v: TaskDraft[K]) => setT((x) => ({ ...x, [k]: v }))

  const project = options.projects.find((p) => p.id === t.projectId) ?? null
  const accountId = project ? project.accountId : t.accountId
  const account = options.accounts.find((a) => a.id === accountId) ?? null
  const accountName = (id: number) => options.accounts.find((a) => a.id === id)?.name ?? ''

  const projectOptions = useMemo(
    () => options.projects.filter((p) => p.status !== 'lost').map((p) => ({ value: String(p.id), label: p.name, hint: accountName(p.accountId) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [options.projects, options.accounts],
  )
  const accountOptions = useMemo(() => options.accounts.map((a) => ({ value: String(a.id), label: a.name })), [options.accounts])
  const userOptions = useMemo(
    () => options.users.map((u) => ({ value: u.id, label: u.id === me ? `${u.name} (me)` : u.name })),
    [options.users, me],
  )
  const contacts = accountId ? options.people.filter((p) => p.accountId === accountId) : []
  const today = todayIso()

  function submit() {
    const e: Record<string, string> = {}
    if (!t.title.trim()) e.title = 'Give the task a title'
    if (dateText) e.dueDate = dateText
    else if (!t.dueDate) e.dueDate = 'Choose when it is due'
    setErrors(e)
    setFormError(null)
    setStale(false)
    if (Object.keys(e).length) {
      // Save is never greyed out: show the gaps and go to the first (3.3).
      document.getElementById(`task-${Object.keys(e)[0]}`)?.focus()
      return
    }
    start(async () => {
      const r = await saveTaskAction({
        id: t.id,
        expectedUpdatedAt: t.expectedUpdatedAt,
        title: t.title.trim(),
        dueDate: t.dueDate,
        assigneeUserId: t.assigneeUserId,
        typeId: t.typeId,
        projectId: t.projectId,
        accountId: project ? project.accountId : t.accountId,
        personId: t.personId,
        description: t.description.trim() || null,
        status: t.status ?? 'open',
      })
      if (!r.ok) {
        setErrors(r.error.fields ?? {})
        setFormError(r.error.message)
        setStale(isStale(r.error))
        return
      }
      toast.show(r.toast ?? 'Saved')
      onClose()
      router.refresh()
    })
  }

  return (
    <Overlay
      open={open}
      title={editing ? 'Edit task' : 'New task'}
      phone="sheet"
      dirty={dirty}
      onClose={onClose}
      action={{ label: editing ? 'Save changes' : 'Add task', onClick: submit, loading: pending }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <FormError message={formError} stale={stale} />
        {!unlinked && (project || account) ? (
          <LinkedChip icon={project ? 'folder' : 'building'} onChange={() => setUnlinked(true)}>
            For <b>{project ? project.name : account!.name}</b>
            {project ? ` · ${accountName(project.accountId)}` : ''}
          </LinkedChip>
        ) : null}
        <Field label="Title" fieldId="task-title" required error={errors.title}>
          <TextInput id="task-title" value={t.title} onChange={(v) => set('title', v)} placeholder="e.g. Call K.Somchai about the trial result" />
        </Field>
        <Field label="Due" fieldId="task-dueDate" required error={errors.dueDate}>
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="vcs-chips" role="group" aria-label="Quick due date">
              {[
                { label: 'Today', iso: today },
                { label: 'Tomorrow', iso: addDays(today, 1) },
                { label: 'Next week', iso: addDays(today, 7) },
              ].map((c) => (
                <button
                  key={c.label}
                  type="button"
                  className={`vcs-chip${t.dueDate === c.iso ? ' is-active' : ''}`}
                  aria-pressed={t.dueDate === c.iso}
                  onClick={() => {
                    setDateText(null)
                    set('dueDate', c.iso)
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <DateField id="task-dueDate" value={t.dueDate} onChange={(v) => set('dueDate', v)} onTextError={setDateText} invalid={Boolean(errors.dueDate)} />
          </div>
        </Field>
        <Field label="Assignee" fieldId="task-assignee">
          <Combo
            id="task-assignee"
            options={userOptions}
            value={t.assigneeUserId}
            onChange={(v) => set('assigneeUserId', v ?? me)}
            placeholder="Search people"
          />
        </Field>
        {editing ? (
          <Field label="Status" fieldId="task-status" group>
            <Segmented
              id="task-status"
              value={t.status ?? 'open'}
              onChange={(v) => set('status', v as TaskDraft['status'])}
              options={STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </Field>
        ) : null}
        <MoreDetails summary="type, project, contact, notes" defaultOpen={editing}>
          <Field label="Type" fieldId="task-type">
            <Select
              id="task-type"
              value={t.typeId ? String(t.typeId) : ''}
              onChange={(v) => set('typeId', v ? Number(v) : null)}
              placeholder="Not set"
              options={options.types.map((o) => ({ value: String(o.id), label: o.label }))}
            />
          </Field>
          {unlinked ? (
            <>
              <Field label="Project" fieldId="task-project" hint="Optional. The account comes with it.">
                <Combo
                  id="task-project"
                  options={projectOptions}
                  value={t.projectId ? String(t.projectId) : null}
                  onChange={(v) => setT((x) => ({ ...x, projectId: v ? Number(v) : null, personId: null }))}
                  placeholder="Search projects"
                />
              </Field>
              {project ? (
                <Field label="Account" fieldId="task-account-fixed" hint="Set by the project">
                  <div className="vcs-field__value">{accountName(project.accountId)}</div>
                </Field>
              ) : (
                <Field label="Account" fieldId="task-account">
                  <Combo
                    id="task-account"
                    options={accountOptions}
                    value={t.accountId ? String(t.accountId) : null}
                    onChange={(v) => setT((x) => ({ ...x, accountId: v ? Number(v) : null, personId: null }))}
                    placeholder="Search accounts"
                  />
                </Field>
              )}
            </>
          ) : null}
          {accountId ? (
            <Field label="Contact" fieldId="task-person">
              <Select
                id="task-person"
                value={t.personId ? String(t.personId) : ''}
                onChange={(v) => set('personId', v ? Number(v) : null)}
                placeholder="No contact"
                options={contacts.map((p) => ({ value: String(p.id), label: p.name }))}
              />
            </Field>
          ) : null}
          <Field label="Notes" fieldId="task-notes">
            <TextArea id="task-notes" value={t.description} onChange={(v) => set('description', v)} rows={3} />
          </Field>
        </MoreDetails>
        {t.dueDate ? (
          <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>Due {formatDate(t.dueDate, 'weekday')}</div>
        ) : null}
      </div>
    </Overlay>
  )
}
