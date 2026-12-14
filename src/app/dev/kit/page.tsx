'use client'

// Fitting room for the phase 6 kit: Overlay (dialog / sheet / full screen),
// confirm, DateField, Combo, toast, and the small parts. Opens a container
// from the address so the smoke run can screenshot it:
// /dev/kit?open=sheet | full | wide | confirm
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  ActionMenu,
  Backlink,
  Banner,
  Button,
  Check,
  Combo,
  ConfirmDialog,
  DateField,
  DropZone,
  EmptyState,
  Field,
  FileList,
  LinkedChip,
  MoreDetails,
  OwnerLine,
  Overlay,
  ReadOnlyBanner,
  ScopeSwitch,
  Select,
  SkeletonRows,
  Stats,
  TextInput,
  ToastProvider,
  Toolbar,
  useDirtyGuard,
  useToast,
  type ComboOption,
} from '@/components/vcs'

const ACCOUNTS: ComboOption[] = [
  { value: '1', label: 'Thai Poly Chem', hint: 'Rayong' },
  { value: '2', label: 'Bangkok Glass', hint: 'Pathum Thani' },
  { value: '3', label: 'Siam Cement', hint: 'Bangkok' },
  { value: '4', label: 'SCG Chemicals', hint: 'Rayong' },
  { value: '5', label: 'UTAB', hint: 'Chonburi' },
]

export default function DevKitPage() {
  return (
    <Suspense>
      <ToastProvider>
        <Kit />
      </ToastProvider>
    </Suspense>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 6, padding: 16, display: 'grid', gap: 12 }}>
      <h2 style={{ margin: 0, font: 'var(--text-section-label)', textTransform: 'uppercase', color: 'var(--ink-muted)' }}>{title}</h2>
      {children}
    </section>
  )
}

function Kit() {
  const sp = useSearchParams()
  const initial = sp?.get('open') ?? null
  const [open, setOpen] = useState<string | null>(initial)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState<string | null>('2026-12-09')
  const [dateErr, setDateErr] = useState<string | null>(null)
  const [account, setAccount] = useState<string | null>(null)
  const [created, setCreated] = useState<string | null>(null)
  const [agree, setAgree] = useState(true)
  const [files, setFiles] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const toast = useToast()
  const { dirty, reset } = useDirtyGuard({ title, due })

  const form = (
    <div style={{ display: 'grid', gap: 16 }}>
      <LinkedChip onChange={() => toast.show('Change the linked record')}>
        For <b>AD4950 trial</b> · Thai Poly Chem
      </LinkedChip>
      <Field label="Title" fieldId="k-title" required>
        <TextInput id="k-title" value={title} onChange={setTitle} placeholder="e.g. Call K.Somchai about the trial result" />
      </Field>
      <Field label="Due date" fieldId="k-due" required error={dateErr ?? undefined}>
        <DateField id="k-due" name="dueDate" value={due} onChange={setDue} onTextError={setDateErr} invalid={Boolean(dateErr)} />
      </Field>
      <MoreDetails summary="contact, description">
        <Field label="Account" fieldId="k-acc">
          <Combo id="k-acc" options={ACCOUNTS} value={account} onChange={(v) => setAccount(v)} placeholder="Search or type a new name" onCreate={(t) => setCreated(t)} />
        </Field>
      </MoreDetails>
    </div>
  )

  return (
    <div className="vcs-root" style={{ background: 'var(--surface-page)', minHeight: '100vh', padding: 16 }}>
      <div className="vcs-page">
        <Backlink href="/dev/showcase">Showcase</Backlink>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)' }}>Kit — phase 6</h1>

        <Section title="Containers (3.3)">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button onClick={() => setOpen('sheet')}>Dialog · phone sheet</Button>
            <Button variant="secondary" onClick={() => setOpen('full')}>Dialog · phone full screen</Button>
            <Button variant="secondary" onClick={() => setOpen('wide')}>Wide dialog (720)</Button>
            <Button variant="danger" onClick={() => setOpen('confirm')}>Void QUO69054</Button>
          </div>
        </Section>

        <Section title="Date field and picker (2.2)">
          <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
            {form}
            <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
              Posts dueDate={due ?? '(empty)'} · account={account ?? '(none)'}
              {created ? ` · would create “${created}”` : ''} · {dirty ? 'unsaved changes' : 'no changes'}
            </div>
            <Field label="Project type" fieldId="k-type">
              <Select id="k-type" defaultValue="equipment" options={[{ value: 'equipment', label: 'Equipment' }, { value: 'consumable', label: 'Consumable' }]} />
            </Field>
            <Check label="Send me a copy" hint="As a PDF to your email" checked={agree} onChange={setAgree} />
          </div>
        </Section>

        <Section title="Feedback (2.1, 2.3)">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button onClick={() => toast.show('Task added · due Wed 9 Dec')}>Show toast</Button>
            <Button variant="secondary" onClick={() => toast.show('Task done', { onUndo: () => toast.show('Task reopened') })}>
              Toast with Undo
            </Button>
            <Button
              loading={saving}
              onClick={() => {
                setSaving(true)
                window.setTimeout(() => setSaving(false), 1500)
              }}
            >
              Save
            </Button>
          </div>
          <Banner tone="warn" title="Add the account address before issuing">
            Thai Poly Chem has no billing address yet. It prints on the quotation.
          </Banner>
          <ReadOnlyBanner owner="K.Ploy" what="project" />
        </Section>

        <Section title="Record parts (2.4)">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <OwnerLine name="K.Anan" canEdit />
            <OwnerLine name="K.Ploy" canEdit={false} />
            <span style={{ marginLeft: 'auto' }}>
              <ActionMenu
                actions={[
                  { label: 'Mark as won', icon: 'check', onSelect: () => toast.show('Won') },
                  { label: 'Mark as lost', icon: 'x', onSelect: () => setOpen('confirm'), danger: true },
                  { label: 'Reassign', icon: 'sliders', hint: 'Managers only', onSelect: () => toast.show('Reassign') },
                ]}
              />
            </span>
          </div>
          <Stats
            items={[
              { label: 'Expected', value: '฿1,250,000', basis: 'Weighted ฿625,000 at 50%' },
              { label: 'Quoted', value: '฿1,217,703', basis: 'QUO69054-R2 · net, excl. VAT' },
              { label: 'Ordered', value: '฿0', basis: 'No PO yet', tone: 'muted' },
              { label: 'Margin', value: '12.4%', basis: 'Below the 15% warning', tone: 'warn' },
            ]}
          />
          <EmptyState title="No projects yet" action={<Button icon="plus">New project</Button>}>
            Start one from a phone call: account, name and type are enough.
          </EmptyState>
          <SkeletonRows rows={2} />
        </Section>

        <Section title="List toolbar (2.5)">
          <Toolbar count="12 projects" clearHref="/dev/kit?clear=1">
            <ScopeSwitch value="mine" mineHref="/dev/kit" allHref="/dev/kit?owner=all" />
          </Toolbar>
        </Section>

        <Section title="Files (3.4)">
          <DropZone accept=".pdf,.jpg,.png" hint="PDF, JPG, PNG, HEIC, Excel, Word · up to 10 MB each" onFiles={(f) => setFiles((x) => [...x, ...f])} />
          <FileList files={files} onRemove={(i) => setFiles((x) => x.filter((_, j) => j !== i))} />
        </Section>
      </div>

      <Overlay
        open={open === 'sheet' || open === 'full' || open === 'wide'}
        title={open === 'wide' ? 'Log meeting' : 'New task'}
        phone={open === 'sheet' ? 'sheet' : 'full'}
        wide={open === 'wide'}
        dirty={dirty}
        onClose={() => {
          setOpen(null)
          reset()
        }}
        action={{
          label: open === 'wide' ? 'Log meeting' : 'Add task',
          onClick: () => {
            setOpen(null)
            reset()
            toast.show('Task added · due Wed 9 Dec')
          },
        }}
      >
        {open === 'wide' ? (
          <div className="vcs-grid2">
            {form}
            <Field label="Location" fieldId="k-loc">
              <TextInput id="k-loc" placeholder="e.g. Rayong plant" />
            </Field>
          </div>
        ) : (
          form
        )}
      </Overlay>

      <ConfirmDialog
        open={open === 'confirm'}
        title="Void QUO69054?"
        confirmLabel="Void QUO69054"
        danger
        onCancel={() => setOpen(null)}
        onConfirm={() => {
          setOpen(null)
          toast.show('QUO69054 voided')
        }}
      >
        <p>It stays on the project, struck through, and no longer counts in the forecast. This cannot be undone.</p>
      </ConfirmDialog>
    </div>
  )
}
