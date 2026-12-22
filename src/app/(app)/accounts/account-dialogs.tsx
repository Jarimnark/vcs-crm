'use client'

// The account forms (design 3.3): New account, Edit account, New / edit
// contact. Dialog on desktop and tablet; on phone the account forms open
// full screen and the contact form in a bottom sheet. Anyone may create or
// edit an account or a contact (07-api §2).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Button,
  Check,
  Field,
  FormError,
  FormLead,
  MoreDetails,
  Overlay,
  Select,
  TextArea,
  TextInput,
  useDirtyGuard,
  useSubmit,
} from '@/components/vcs'
import { PROJECT_CURRENCIES } from '@/lib/projects/labels'
import { createAccountAction, createPersonAction, updateAccountAction, updatePersonAction } from './actions'

const twoCols = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--space-3)' } as const
const stack = { display: 'grid', gap: 'var(--space-4)' } as const

/* ---------- New account ---------- */

export function NewAccountDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState({
    name: '',
    province: '',
    address: '',
    mapUrl: '',
    taxId: '',
    taxBranch: '',
    contactName: '',
    contactPosition: '',
    contactPhone: '',
  })
  const { dirty } = useDirtyGuard(v)
  const set = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x }))
  const { errors, formError, pending, run } = useSubmit<{ id: number }>('na', (r) => router.push(`/accounts/${r.data.id}`))

  function submit() {
    run({ name: !v.name.trim() && 'Give the account a name' }, () => createAccountAction(v))
  }

  return (
    <Overlay open title="New account" phone="full" dirty={dirty} onClose={onClose} action={{ label: 'Create account', onClick: submit, loading: pending }}>
      <div style={stack}>
        <FormError message={formError} />
        <Field label="Account name" fieldId="na-name" required error={errors.name}>
          <TextInput id="na-name" value={v.name} onChange={(x) => set('name', x)} placeholder="e.g. Thai Poly Chem" ariaInvalid={Boolean(errors.name)} />
        </Field>
        <Field label="Province" fieldId="na-province">
          <TextInput id="na-province" value={v.province} onChange={(x) => set('province', x)} placeholder="e.g. Rayong" />
        </Field>
        <MoreDetails summary="address, map link, tax ID, first contact">
          <Field label="Address" fieldId="na-address" hint="Needed before the first quotation">
            <TextArea id="na-address" value={v.address} onChange={(x) => set('address', x)} rows={3} />
          </Field>
          <Field label="Map link" fieldId="na-mapUrl" error={errors.mapUrl}>
            <TextInput id="na-mapUrl" type="url" inputMode="url" value={v.mapUrl} onChange={(x) => set('mapUrl', x)} placeholder="https://maps.app.goo.gl/…" ariaInvalid={Boolean(errors.mapUrl)} />
          </Field>
          <div style={twoCols}>
            <Field label="Tax ID" fieldId="na-taxId" error={errors.taxId}>
              <TextInput id="na-taxId" inputMode="numeric" value={v.taxId} onChange={(x) => set('taxId', x)} ariaInvalid={Boolean(errors.taxId)} />
            </Field>
            <Field label="Branch" fieldId="na-taxBranch">
              <TextInput id="na-taxBranch" value={v.taxBranch} onChange={(x) => set('taxBranch', x)} placeholder="Head office" />
            </Field>
          </div>
          <Field label="First contact" fieldId="na-contactName" hint="Becomes the account's main contact">
            <TextInput id="na-contactName" value={v.contactName} onChange={(x) => set('contactName', x)} placeholder="Name" />
          </Field>
          <div style={twoCols}>
            <Field label="Position" fieldId="na-contactPosition">
              <TextInput id="na-contactPosition" value={v.contactPosition} onChange={(x) => set('contactPosition', x)} />
            </Field>
            <Field label="Phone" fieldId="na-contactPhone">
              <TextInput id="na-contactPhone" type="tel" inputMode="tel" value={v.contactPhone} onChange={(x) => set('contactPhone', x)} />
            </Field>
          </div>
        </MoreDetails>
      </div>
    </Overlay>
  )
}

export function NewAccountLauncher({ openOnLoad }: { openOnLoad?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(Boolean(openOnLoad))
  const [seq, setSeq] = useState(0)
  return (
    <>
      <Button
        icon="plus"
        onClick={() => {
          setSeq((n) => n + 1)
          setOpen(true)
        }}
      >
        New account
      </Button>
      {open ? (
        <NewAccountDialog
          key={seq}
          onClose={() => {
            setOpen(false)
            if (openOnLoad) router.replace(window.location.pathname)
          }}
        />
      ) : null}
    </>
  )
}

/* ---------- Edit account ---------- */

export type EditableAccount = {
  id: number
  updatedAt: string
  name: string
  province: string | null
  address: string | null
  mapUrl: string | null
  phone: string | null
  taxId: string | null
  taxBranch: string | null
  defaultCurrency: string
  defaultPaymentTerm: string | null
}

export function EditAccountDialog({ account, onClose }: { account: EditableAccount; onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState({
    name: account.name,
    province: account.province ?? '',
    address: account.address ?? '',
    mapUrl: account.mapUrl ?? '',
    phone: account.phone ?? '',
    taxId: account.taxId ?? '',
    taxBranch: account.taxBranch ?? '',
    defaultCurrency: account.defaultCurrency,
    defaultPaymentTerm: account.defaultPaymentTerm ?? '',
  })
  const { dirty } = useDirtyGuard(v)
  const set = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x }))
  const { errors, formError, stale, pending, run } = useSubmit<void>('ea', () => {
    onClose()
    router.refresh()
  })

  function submit() {
    run({ name: !v.name.trim() && 'Give the account a name' }, () =>
      updateAccountAction({ accountId: account.id, expectedUpdatedAt: account.updatedAt, ...v }),
    )
  }

  return (
    <Overlay open wide title="Edit account" phone="full" dirty={dirty} onClose={onClose} action={{ label: 'Save changes', onClick: submit, loading: pending }}>
      <div style={stack}>
        <FormError message={formError} stale={stale} />
        <FormLead>Issued quotations keep their own copy of the name and address; only new ones change.</FormLead>
        <Field label="Account name" fieldId="ea-name" required error={errors.name}>
          <TextInput id="ea-name" value={v.name} onChange={(x) => set('name', x)} ariaInvalid={Boolean(errors.name)} />
        </Field>
        <div style={twoCols}>
          <Field label="Province" fieldId="ea-province">
            <TextInput id="ea-province" value={v.province} onChange={(x) => set('province', x)} />
          </Field>
          <Field label="Phone" fieldId="ea-phone">
            <TextInput id="ea-phone" type="tel" inputMode="tel" value={v.phone} onChange={(x) => set('phone', x)} />
          </Field>
        </div>
        <Field label="Address" fieldId="ea-address">
          <TextArea id="ea-address" value={v.address} onChange={(x) => set('address', x)} rows={3} />
        </Field>
        <Field label="Map link" fieldId="ea-mapUrl" error={errors.mapUrl}>
          <TextInput id="ea-mapUrl" type="url" inputMode="url" value={v.mapUrl} onChange={(x) => set('mapUrl', x)} placeholder="https://maps.app.goo.gl/…" ariaInvalid={Boolean(errors.mapUrl)} />
        </Field>
        <div style={twoCols}>
          <Field label="Tax ID" fieldId="ea-taxId" error={errors.taxId}>
            <TextInput id="ea-taxId" inputMode="numeric" value={v.taxId} onChange={(x) => set('taxId', x)} ariaInvalid={Boolean(errors.taxId)} />
          </Field>
          <Field label="Branch" fieldId="ea-taxBranch">
            <TextInput id="ea-taxBranch" value={v.taxBranch} onChange={(x) => set('taxBranch', x)} placeholder="Head office" />
          </Field>
        </div>
        <div style={twoCols}>
          <Field label="Default currency" fieldId="ea-defaultCurrency">
            <Select id="ea-defaultCurrency" value={v.defaultCurrency} onChange={(x) => set('defaultCurrency', x)} options={PROJECT_CURRENCIES.map((c) => ({ value: c, label: c }))} />
          </Field>
          <Field label="Payment term" fieldId="ea-defaultPaymentTerm">
            <TextInput id="ea-defaultPaymentTerm" value={v.defaultPaymentTerm} onChange={(x) => set('defaultPaymentTerm', x)} placeholder="e.g. 30 days after delivery" />
          </Field>
        </div>
      </div>
    </Overlay>
  )
}

/* ---------- New / edit contact ---------- */

export type EditablePerson = {
  id: number
  name: string
  position: string | null
  phone: string | null
  email: string | null
  isPrimary: boolean
}

export function PersonDialog({ accountId, person, onClose }: { accountId: number; person?: EditablePerson; onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState({
    name: person?.name ?? '',
    position: person?.position ?? '',
    phone: person?.phone ?? '',
    email: person?.email ?? '',
    isPrimary: person?.isPrimary ?? false,
  })
  const { dirty } = useDirtyGuard(v)
  const { errors, formError, pending, run } = useSubmit<unknown>('pd', () => {
    onClose()
    router.refresh()
  })

  function submit() {
    run({ name: !v.name.trim() && 'Give the contact a name' }, () =>
      person ? updatePersonAction({ personId: person.id, accountId, ...v }) : createPersonAction({ accountId, ...v }),
    )
  }

  return (
    <Overlay
      open
      title={person ? 'Edit contact' : 'New contact'}
      phone="sheet"
      dirty={dirty}
      onClose={onClose}
      action={{ label: person ? 'Save contact' : 'Add contact', onClick: submit, loading: pending }}
    >
      <div style={stack}>
        <FormError message={formError} />
        <Field label="Name" fieldId="pd-name" required error={errors.name}>
          <TextInput id="pd-name" value={v.name} onChange={(x) => setV((o) => ({ ...o, name: x }))} placeholder="e.g. K.Somchai" ariaInvalid={Boolean(errors.name)} />
        </Field>
        <Field label="Position" fieldId="pd-position">
          <TextInput id="pd-position" value={v.position} onChange={(x) => setV((o) => ({ ...o, position: x }))} />
        </Field>
        <div style={twoCols}>
          <Field label="Phone" fieldId="pd-phone">
            <TextInput id="pd-phone" type="tel" inputMode="tel" value={v.phone} onChange={(x) => setV((o) => ({ ...o, phone: x }))} />
          </Field>
          <Field label="Email" fieldId="pd-email" error={errors.email}>
            <TextInput id="pd-email" type="email" inputMode="email" value={v.email} onChange={(x) => setV((o) => ({ ...o, email: x }))} ariaInvalid={Boolean(errors.email)} />
          </Field>
        </div>
        <Check label="Main contact" hint="Quotations address this person by default" checked={v.isPrimary} onChange={(x) => setV((o) => ({ ...o, isPrimary: x }))} />
      </div>
    </Overlay>
  )
}
