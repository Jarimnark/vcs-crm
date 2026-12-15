'use client'

// The project forms (design 3.3 "Small forms"): New project, Edit project,
// Mark as won, Mark as lost, Reassign, Log PO, Void PO. Dialog on desktop and
// tablet; bottom sheet on phone for the short ones, full screen for Edit.
// Save is never greyed out: gaps show under their fields and the cursor
// moves to the first one.
import { useMemo, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  Banner,
  Combo,
  DateField,
  Field,
  MoreDetails,
  Overlay,
  Segmented,
  Select,
  Stepper,
  TextArea,
  TextInput,
  useDirtyGuard,
  useToast,
} from '@/components/vcs'
import type { ActionResult } from '@/lib/action-result'
import type { ProjectFormOptions } from '@/lib/data/options'
import type { ProjectType } from '@/db/schema'
import { addDays, formatDate, todayIso } from '@/lib/format/date'
import { formatCurrency } from '@/lib/format/money'
import { LADDER_DESC, PROJECT_CURRENCIES, PROJECT_TYPE_LABEL, PROJECT_TYPES, progressShort } from '@/lib/projects/labels'
import { createProjectAction } from './actions'
import {
  logOrderAction,
  markLostAction,
  markWonAction,
  reassignProjectAction,
  updateProjectAction,
  voidOrderAction,
} from './[id]/actions'

/* ---------- shared form plumbing ---------- */

function useSubmit<T>(idPrefix: string, onDone: (r: Extract<ActionResult<T>, { ok: true }>) => void) {
  const toast = useToast()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  function run(check: Record<string, string | false | null | undefined>, call: () => Promise<ActionResult<T>>) {
    const e = Object.fromEntries(Object.entries(check).filter(([, v]) => Boolean(v))) as Record<string, string>
    setErrors(e)
    setFormError(null)
    if (Object.keys(e).length) {
      document.getElementById(`${idPrefix}-${Object.keys(e)[0]}`)?.focus()
      return
    }
    start(async () => {
      const r = await call()
      if (!r.ok) {
        setErrors(r.error.fields ?? {})
        setFormError(r.error.message)
        const first = Object.keys(r.error.fields ?? {})[0]
        if (first) document.getElementById(`${idPrefix}-${first}`)?.focus()
        return
      }
      toast.show(r.toast ?? 'Saved')
      onDone(r)
    })
  }
  return { errors, formError, pending, run }
}

const AMOUNT_RE = /^\d+(\.\d{1,2})?$/
const cleanAmount = (v: string) => v.replace(/,/g, '').trim()
const symbol = (currency: string) => (currency === 'THB' ? '฿' : currency)

function FormError({ message }: { message: string | null }) {
  return message ? <Banner tone="alert">{message}</Banner> : null
}

function Lead({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0, font: 'var(--text-body)', color: 'var(--ink-muted)' }}>{children}</p>
}

const TYPE_OPTIONS = PROJECT_TYPES.map((t) => ({ value: t, label: PROJECT_TYPE_LABEL[t] }))

/* ---------- New project ---------- */

export function NewProjectDialog({
  options,
  presetAccountId,
  onClose,
}: {
  options: ProjectFormOptions
  presetAccountId?: number | null
  onClose: () => void
}) {
  const router = useRouter()
  const [v, setV] = useState({
    accountId: (presetAccountId ?? null) as number | null,
    newAccountName: '',
    name: '',
    type: '' as ProjectType | '',
    description: '',
    contactName: '',
    contactPhone: '',
  })
  const { dirty } = useDirtyGuard(v)
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }))
  const accountOptions = useMemo(() => options.accounts.map((a) => ({ value: String(a.id), label: a.name })), [options.accounts])
  const { errors, formError, pending, run } = useSubmit<{ id: number }>('np', (r) => router.push(`/projects/${r.data.id}`))

  function submit() {
    run(
      {
        accountId: v.accountId == null && !v.newAccountName.trim() && 'Choose an account or type a new name',
        name: !v.name.trim() && 'Give the project a name',
        type: !v.type && 'Choose the type',
      },
      () =>
        createProjectAction({
          accountId: v.accountId,
          newAccountName: v.newAccountName.trim() || null,
          name: v.name.trim(),
          type: v.type,
          description: v.description.trim() || null,
          contactName: v.contactName.trim() || null,
          contactPhone: v.contactPhone.trim() || null,
        }),
    )
  }

  return (
    <Overlay open title="New project" phone="sheet" dirty={dirty} onClose={onClose} action={{ label: 'Create project', onClick: submit, loading: pending }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <FormError message={formError} />
        <Field label="Account" fieldId="np-accountId" required error={errors.accountId}>
          <Combo
            id="np-accountId"
            options={accountOptions}
            value={v.accountId ? String(v.accountId) : null}
            onChange={(x) => setV((o) => ({ ...o, accountId: x ? Number(x) : null, newAccountName: '' }))}
            onCreate={(text) => setV((o) => ({ ...o, accountId: null, newAccountName: text.trim() }))}
            createNoun="account"
            invalid={Boolean(errors.accountId)}
            placeholder="Search accounts or type a new name"
          />
        </Field>
        {v.accountId == null && v.newAccountName ? (
          <Banner tone="info">
            New account <b>{v.newAccountName}</b> will be created. Add its address later, before the first quotation.
          </Banner>
        ) : null}
        <Field label="Project name" fieldId="np-name" required error={errors.name}>
          <TextInput id="np-name" value={v.name} onChange={(x) => set('name', x)} placeholder="e.g. AD4950 trial" ariaInvalid={Boolean(errors.name)} />
        </Field>
        <Field label="Type" fieldId="np-type" required group error={errors.type}>
          <Segmented id="np-type" value={v.type} wrap onChange={(x) => set('type', x as ProjectType)} options={TYPE_OPTIONS} />
        </Field>
        <MoreDetails summary="description, contact name and phone">
          <Field label="Description" fieldId="np-description">
            <TextArea id="np-description" value={v.description} onChange={(x) => set('description', x)} rows={3} />
          </Field>
          <Field label="Contact name" fieldId="np-contactName" hint="Added to the account as its main contact for this project">
            <TextInput id="np-contactName" value={v.contactName} onChange={(x) => set('contactName', x)} />
          </Field>
          <Field label="Contact phone" fieldId="np-contactPhone">
            <TextInput id="np-contactPhone" type="tel" inputMode="tel" value={v.contactPhone} onChange={(x) => set('contactPhone', x)} />
          </Field>
        </MoreDetails>
      </div>
    </Overlay>
  )
}

/* ---------- Edit project ---------- */

export type EditableProject = {
  id: number
  accountId: number
  updatedAt: string
  name: string
  type: ProjectType
  description: string | null
  primaryPersonId: number | null
  leadSourceId: number | null
  expectedAmount: string | null
  currency: string
  expectedCloseDate: string | null
}

export function EditProjectDialog({ project, options, onClose }: { project: EditableProject; options: ProjectFormOptions; onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState({
    name: project.name,
    type: project.type,
    description: project.description ?? '',
    primaryPersonId: project.primaryPersonId,
    leadSourceId: project.leadSourceId,
    expectedAmount: project.expectedAmount ? String(Number(project.expectedAmount)) : '',
    currency: project.currency,
    expectedCloseDate: project.expectedCloseDate,
  })
  const [dateText, setDateText] = useState<string | null>(null)
  const { dirty } = useDirtyGuard(v)
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }))
  const contacts = options.people.filter((p) => p.accountId === project.accountId)
  const { errors, formError, pending, run } = useSubmit<void>('ep', () => {
    onClose()
    router.refresh()
  })
  const amount = cleanAmount(v.expectedAmount)

  function submit() {
    run(
      {
        name: !v.name.trim() && 'Give the project a name',
        expectedAmount: amount !== '' && !AMOUNT_RE.test(amount) && 'An amount, e.g. 125000 or 125000.50',
        expectedCloseDate: dateText,
      },
      () =>
        updateProjectAction({
          projectId: project.id,
          expectedUpdatedAt: project.updatedAt,
          name: v.name.trim(),
          type: v.type,
          description: v.description.trim() || null,
          primaryPersonId: v.primaryPersonId,
          leadSourceId: v.leadSourceId,
          expectedAmount: amount || null,
          currency: v.currency,
          expectedCloseDate: v.expectedCloseDate,
        }),
    )
  }

  return (
    <Overlay open title="Edit project" phone="full" dirty={dirty} onClose={onClose} action={{ label: 'Save changes', onClick: submit, loading: pending }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <FormError message={formError} />
        <Field label="Project name" fieldId="ep-name" required error={errors.name}>
          <TextInput id="ep-name" value={v.name} onChange={(x) => set('name', x)} ariaInvalid={Boolean(errors.name)} />
        </Field>
        <Field label="Type" fieldId="ep-type" required group>
          <Segmented id="ep-type" value={v.type} wrap onChange={(x) => set('type', x as ProjectType)} options={TYPE_OPTIONS} />
        </Field>
        <Field label="Description" fieldId="ep-description">
          <TextArea id="ep-description" value={v.description} onChange={(x) => set('description', x)} rows={3} />
        </Field>
        <Field label="Main contact" fieldId="ep-primaryPersonId">
          <Select
            id="ep-primaryPersonId"
            value={v.primaryPersonId ? String(v.primaryPersonId) : ''}
            onChange={(x) => set('primaryPersonId', x ? Number(x) : null)}
            placeholder="Not set"
            options={contacts.map((p) => ({ value: String(p.id), label: p.name }))}
          />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 'var(--space-3)' }}>
          <Field label="Expected amount" fieldId="ep-expectedAmount" error={errors.expectedAmount}>
            <TextInput
              id="ep-expectedAmount"
              inputMode="decimal"
              value={v.expectedAmount}
              onChange={(x) => set('expectedAmount', x)}
              prefix={symbol(v.currency)}
              ariaInvalid={Boolean(errors.expectedAmount)}
            />
          </Field>
          <Field label="Currency" fieldId="ep-currency">
            <Select id="ep-currency" value={v.currency} onChange={(x) => set('currency', x)} options={PROJECT_CURRENCIES.map((c) => ({ value: c, label: c }))} />
          </Field>
        </div>
        <Field label="Expected close" fieldId="ep-expectedCloseDate" error={errors.expectedCloseDate}>
          <DateField
            id="ep-expectedCloseDate"
            value={v.expectedCloseDate}
            onChange={(x) => set('expectedCloseDate', x)}
            onTextError={setDateText}
            invalid={Boolean(errors.expectedCloseDate)}
          />
        </Field>
        <Field label="Lead source" fieldId="ep-leadSourceId">
          <Select
            id="ep-leadSourceId"
            value={v.leadSourceId ? String(v.leadSourceId) : ''}
            onChange={(x) => set('leadSourceId', x ? Number(x) : null)}
            placeholder="Not set"
            options={options.leadSources.map((o) => ({ value: String(o.id), label: o.label }))}
          />
        </Field>
        <Lead>Progress and status are not here: use the ladder on the project, and Mark as won or lost in the ⋯ menu.</Lead>
      </div>
    </Overlay>
  )
}

/* ---------- Mark as won ---------- */

export function WonDialog({
  project,
  onClose,
}: {
  project: {
    id: number
    type: ProjectType
    progress: number
    currency: string
    followupIntervalDays: number | null
    /** Prefill: the latest issued quotation, else the expected amount. */
    suggested: { amount: string; from: string } | null
  }
  onClose: () => void
}) {
  const router = useRouter()
  const consumable = project.type === 'consumable'
  const [v, setV] = useState({
    wonAmount: project.suggested ? String(Number(project.suggested.amount)) : '',
    progress: 100,
    interval: project.followupIntervalDays ?? 90,
  })
  const { dirty } = useDirtyGuard(v)
  const amount = cleanAmount(v.wonAmount)
  const { errors, formError, pending, run } = useSubmit<{ firstFollowup?: string }>('won', () => {
    onClose()
    router.refresh()
  })

  function submit() {
    run(
      { wonAmount: !amount ? 'Enter the won amount' : !AMOUNT_RE.test(amount) && 'An amount, e.g. 125000 or 125000.50' },
      () =>
        markWonAction({
          projectId: project.id,
          wonAmount: amount,
          progress: v.progress,
          followupIntervalDays: consumable ? v.interval : null,
        }),
    )
  }

  return (
    <Overlay open title="Mark as won" phone="sheet" dirty={dirty} onClose={onClose} action={{ label: 'Mark as won', onClick: submit, loading: pending }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <Lead>Status becomes Won.</Lead>
        <FormError message={formError} />
        <Field
          label="Won amount"
          fieldId="won-wonAmount"
          required
          error={errors.wonAmount}
          hint={project.suggested ? `From ${project.suggested.from}; change it if the PO differs` : undefined}
        >
          <TextInput
            id="won-wonAmount"
            inputMode="decimal"
            value={v.wonAmount}
            onChange={(x) => setV((o) => ({ ...o, wonAmount: x }))}
            prefix={symbol(project.currency)}
            ariaInvalid={Boolean(errors.wonAmount)}
          />
        </Field>
        <Field label="Progress" fieldId="won-progress" hint={`Was ${progressShort(project.progress, project.type)}. Moves to 100% unless you choose another step`}>
          <Select
            id="won-progress"
            value={String(v.progress)}
            onChange={(x) => setV((o) => ({ ...o, progress: Number(x) }))}
            options={LADDER_DESC.map((n) => ({ value: String(n), label: progressShort(n, project.type) }))}
          />
        </Field>
        {consumable ? (
          <Field
            label="Reorder follow-up every"
            fieldId="won-followupIntervalDays"
            required
            error={errors.followupIntervalDays}
            hint={`Consumable: the first follow-up is due ${formatDate(addDays(todayIso(), v.interval))}. 5–365 days, steps of 5`}
          >
            <Stepper id="won-followupIntervalDays" value={v.interval} step={5} min={5} max={365} unit="days" ariaLabel="Reorder interval in days" onChange={(n) => setV((o) => ({ ...o, interval: n }))} />
          </Field>
        ) : null}
      </div>
    </Overlay>
  )
}

/* ---------- Mark as lost ---------- */

export function LostDialog({ project, onClose }: { project: { id: number; progress: number; type: ProjectType }; onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState({ lostReason: '', competitor: '', lostNote: '' })
  const { dirty } = useDirtyGuard(v)
  const { errors, formError, pending, run } = useSubmit<void>('lost', () => {
    onClose()
    router.refresh()
  })
  function submit() {
    run({ lostReason: !v.lostReason.trim() && 'Say why it was lost' }, () =>
      markLostAction({
        projectId: project.id,
        lostReason: v.lostReason.trim(),
        competitor: v.competitor.trim() || null,
        lostNote: v.lostNote.trim() || null,
      }),
    )
  }
  return (
    <Overlay open title="Mark as lost" phone="sheet" dirty={dirty} onClose={onClose} action={{ label: 'Mark as lost', onClick: submit, loading: pending, danger: true }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <Lead>Progress stays at {project.progress}% so reports show where it was lost.</Lead>
        <FormError message={formError} />
        <Field label="Reason" fieldId="lost-lostReason" required error={errors.lostReason}>
          <TextInput id="lost-lostReason" value={v.lostReason} onChange={(x) => setV((o) => ({ ...o, lostReason: x }))} placeholder="e.g. Price, lead time, chose another supplier" ariaInvalid={Boolean(errors.lostReason)} />
        </Field>
        <Field label="Competitor" fieldId="lost-competitor">
          <TextInput id="lost-competitor" value={v.competitor} onChange={(x) => setV((o) => ({ ...o, competitor: x }))} />
        </Field>
        <Field label="Note" fieldId="lost-lostNote">
          <TextArea id="lost-lostNote" value={v.lostNote} onChange={(x) => setV((o) => ({ ...o, lostNote: x }))} rows={3} />
        </Field>
      </div>
    </Overlay>
  )
}

/* ---------- Reassign owner (managers) ---------- */

export function ReassignDialog({
  project,
  users,
  onClose,
}: {
  project: { id: number; ownerId: string; ownerName: string }
  users: { id: string; name: string }[]
  onClose: () => void
}) {
  const router = useRouter()
  const [owner, setOwner] = useState<string | null>(null)
  const { dirty } = useDirtyGuard(owner)
  const options = useMemo(() => users.filter((u) => u.id !== project.ownerId).map((u) => ({ value: u.id, label: u.name })), [users, project.ownerId])
  const { errors, formError, pending, run } = useSubmit<void>('ra', () => {
    onClose()
    router.refresh()
  })
  return (
    <Overlay
      open
      title="Reassign owner"
      phone="sheet"
      dirty={dirty}
      onClose={onClose}
      action={{
        label: 'Reassign',
        loading: pending,
        onClick: () => run({ ownerUserId: !owner && 'Choose the new owner' }, () => reassignProjectAction({ projectId: project.id, ownerUserId: owner })),
      }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <Lead>
          Owner now: <b>{project.ownerName}</b>. Its open reorder follow-up moves with it.
        </Lead>
        <FormError message={formError} />
        <Field label="New owner" fieldId="ra-ownerUserId" required error={errors.ownerUserId}>
          <Combo id="ra-ownerUserId" options={options} value={owner} onChange={(x) => setOwner(x)} placeholder="Search people" invalid={Boolean(errors.ownerUserId)} />
        </Field>
      </div>
    </Overlay>
  )
}

/* ---------- Log PO ---------- */

export function LogPoDialog({
  project,
  onClose,
}: {
  project: { id: number; currency: string; quotations: { id: number; label: string; net: string; status: string }[] }
  onClose: () => void
}) {
  const router = useRouter()
  const issued = project.quotations.filter((q) => q.status === 'issued' || q.status === 'superseded')
  const [v, setV] = useState({
    poNumber: '',
    amount: '',
    poDate: todayIso() as string | null,
    sourceQuotationId: (issued[0]?.id ?? null) as number | null,
  })
  const [dateText, setDateText] = useState<string | null>(null)
  const { dirty } = useDirtyGuard(v)
  const amount = cleanAmount(v.amount)
  const { errors, formError, pending, run } = useSubmit<{ id: number }>('po', () => {
    onClose()
    router.refresh()
  })
  function submit() {
    run(
      {
        poNumber: !v.poNumber.trim() && 'Enter the customer’s PO number',
        amount: !amount ? 'Enter the PO amount' : !AMOUNT_RE.test(amount) ? 'An amount, e.g. 125000 or 125000.50' : Number(amount) <= 0 && 'Enter an amount above zero',
        poDate: dateText ?? (!v.poDate && 'Choose the PO date'),
      },
      () =>
        logOrderAction({
          projectId: project.id,
          poNumber: v.poNumber.trim(),
          amount,
          poDate: v.poDate,
          sourceQuotationId: v.sourceQuotationId,
        }),
    )
  }
  return (
    <Overlay open title="Log PO" phone="sheet" dirty={dirty} onClose={onClose} action={{ label: 'Log PO', onClick: submit, loading: pending }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <FormError message={formError} />
        <Field label="PO number" fieldId="po-poNumber" required error={errors.poNumber} hint="The customer’s number, not ours">
          <TextInput id="po-poNumber" value={v.poNumber} onChange={(x) => setV((o) => ({ ...o, poNumber: x }))} ariaInvalid={Boolean(errors.poNumber)} />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 'var(--space-3)' }}>
          <Field label="Amount" fieldId="po-amount" required error={errors.amount}>
            <TextInput id="po-amount" inputMode="decimal" value={v.amount} onChange={(x) => setV((o) => ({ ...o, amount: x }))} prefix={symbol(project.currency)} ariaInvalid={Boolean(errors.amount)} />
          </Field>
          <Field label="PO date" fieldId="po-poDate" required error={errors.poDate}>
            <DateField id="po-poDate" value={v.poDate} onChange={(x) => setV((o) => ({ ...o, poDate: x }))} onTextError={setDateText} invalid={Boolean(errors.poDate)} />
          </Field>
        </div>
        <Field label="From quotation" fieldId="po-sourceQuotationId" error={errors.sourceQuotationId}>
          <Select
            id="po-sourceQuotationId"
            value={v.sourceQuotationId ? String(v.sourceQuotationId) : ''}
            onChange={(x) => setV((o) => ({ ...o, sourceQuotationId: x ? Number(x) : null }))}
            placeholder="None"
            options={issued.map((q) => ({ value: String(q.id), label: `${q.label} · ${formatCurrency(q.net, project.currency, { whole: true })}` }))}
          />
        </Field>
      </div>
    </Overlay>
  )
}

/* ---------- Void PO ---------- */

export function VoidPoDialog({ projectId, order, onClose }: { projectId: number; order: { id: number; poNumber: string }; onClose: () => void }) {
  const router = useRouter()
  const [reason, setReason] = useState('')
  const { dirty } = useDirtyGuard(reason)
  const { errors, formError, pending, run } = useSubmit<void>('void', () => {
    onClose()
    router.refresh()
  })
  return (
    <Overlay
      open
      title={`Void PO ${order.poNumber}`}
      phone="sheet"
      dirty={dirty}
      onClose={onClose}
      action={{
        label: 'Void PO',
        danger: true,
        loading: pending,
        onClick: () => run({ reason: !reason.trim() && 'Say why the PO is void' }, () => voidOrderAction({ projectId, orderId: order.id, reason: reason.trim() })),
      }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <Lead>The PO stays on record, marked void. Its amount leaves Ordered.</Lead>
        <FormError message={formError} />
        <Field label="Reason" fieldId="void-reason" required error={errors.reason}>
          <TextInput id="void-reason" value={reason} onChange={setReason} placeholder="e.g. Customer cancelled, wrong amount" ariaInvalid={Boolean(errors.reason)} />
        </Field>
      </div>
    </Overlay>
  )
}
