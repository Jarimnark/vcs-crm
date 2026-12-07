'use client'

// Fitting room for the form DS — Sheet, Field, TextInput, TextArea,
// Segmented, Select, Stepper, FieldList, Banner. The sheet opens on a
// query param so the smoke script can screenshot it: /dev/forms?open=1.

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  ActionBar,
  Banner,
  Button,
  Field,
  FieldList,
  Segmented,
  Select,
  Sheet,
  Stepper,
  TextArea,
  TextInput,
} from '@/components/vcs'

export default function DevFormsPage() {
  return (
    <Suspense>
      <DevFormsInner />
    </Suspense>
  )
}

function DevFormsInner() {
  const sp = useSearchParams()
  const initialOpen = sp?.get('open') === '1'
  const [open, setOpen] = useState(initialOpen)
  const [when, setWhen] = useState<'today' | 'tomorrow' | 'pick'>('today')
  const [duration, setDuration] = useState(1)
  const [title, setTitle] = useState('')

  return (
    <div className="vcs-root" style={{ background: 'var(--surface-page)', minHeight: '100vh', padding: 24 }}>
      <h1 style={{ font: 'var(--text-page-title)', margin: '0 0 24px' }}>Form DS — fitting room</h1>

      <section style={{ display: 'grid', gap: 16, maxWidth: 560, marginBottom: 32 }}>
        <Banner tone="alert" title="Not saved — no connection" actionLabel="Retry">
          Everything you typed is kept on this screen.
        </Banner>
        <Banner tone="info">Tip: hit ⌘K to search anywhere.</Banner>
        <Banner tone="success">Task added · due Thu 5 Nov.</Banner>
      </section>

      <section style={{ display: 'grid', gap: 16, maxWidth: 560, marginBottom: 32 }}>
        <Field label="Title" fieldId="x-title" required>
          <TextInput id="x-title" value={title} onChange={setTitle} placeholder="e.g. Call K. Anan about the PO" />
        </Field>

        <Field label="Description" fieldId="x-desc" hint="Freeform notes.">
          <TextArea id="x-desc" rows={3} placeholder="What exactly needs doing, for whom, any details to remember" />
        </Field>

        <Field label="When" fieldId="x-when" group>
          <Segmented<'today' | 'tomorrow' | 'pick'>
            id="x-when"
            value={when}
            onChange={setWhen}
            options={[
              { value: 'today', label: 'Today' },
              { value: 'tomorrow', label: 'Tomorrow' },
              { value: 'pick', label: 'Pick date' },
            ]}
          />
        </Field>

        <Field label="Account" fieldId="x-acc">
          <Select
            id="x-acc"
            defaultValue=""
            placeholder="No account"
            options={[
              { value: '1', label: 'Bangkok Glass Co., Ltd.' },
              { value: '2', label: 'Thai Plastic Co.' },
              { value: '3', label: 'SCG Chemicals' },
            ]}
          />
        </Field>

        <Field label="Duration" fieldId="x-dur" group>
          <Stepper id="x-dur" value={duration} step={0.5} min={0.5} max={12} unit="h" onChange={setDuration} />
        </Field>

        <FieldList
          items={[
            { label: 'Owner', value: 'Jarim Krailuk' },
            { label: 'Account', value: 'Bangkok Glass Co., Ltd.' },
            { label: 'Project type', value: 'Equipment' },
            { label: 'Expected close', value: '31 Jan 2027' },
          ]}
        />

        <ActionBar>
          <Button variant="ghost">Cancel</Button>
          <Button icon="plus" onClick={() => setOpen(true)}>
            Open the new-task sheet
          </Button>
        </ActionBar>
      </section>

      {open ? (
        <Sheet
          open
          onClose={() => setOpen(false)}
          title="New task"
          variant="dialog"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button icon="plus">Add task</Button>
            </>
          }
        >
          <div style={{ display: 'grid', gap: 16 }}>
            <Field label="Title" fieldId="sh-title" required>
              <TextInput id="sh-title" placeholder="e.g. Call K. Anan about the PO" />
            </Field>
            <Field label="Description" fieldId="sh-desc">
              <TextArea id="sh-desc" rows={3} placeholder="What exactly needs doing…" />
            </Field>
            <Field label="When" fieldId="sh-when" group>
              <Segmented<'today' | 'tomorrow' | 'pick'>
                id="sh-when"
                value={when}
                onChange={setWhen}
                options={[
                  { value: 'today', label: 'Today' },
                  { value: 'tomorrow', label: 'Tomorrow' },
                  { value: 'pick', label: 'Pick date' },
                ]}
              />
            </Field>
            {when === 'pick' ? (
              <Field label="Date" fieldId="sh-date" required>
                <TextInput id="sh-date" type="date" defaultValue="" />
              </Field>
            ) : null}
            <Field label="Account" fieldId="sh-acc">
              <Select
                id="sh-acc"
                defaultValue=""
                placeholder="No account"
                options={[
                  { value: '1', label: 'Bangkok Glass Co., Ltd.' },
                  { value: '2', label: 'Thai Plastic Co.' },
                ]}
              />
            </Field>
            <Field label="Contact" fieldId="sh-person" hint="Choose an account first to pick one of its people.">
              <Select id="sh-person" defaultValue="" placeholder="No contact" disabled options={[]} />
            </Field>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
