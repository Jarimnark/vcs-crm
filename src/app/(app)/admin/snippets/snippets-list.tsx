'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  Button,
  EmptyState,
  Field,
  FormError,
  ListRow,
  Overlay,
  SectionPanel,
  Segmented,
  Tag,
  TextArea,
  TextInput,
  useDirtyGuard,
  useSubmit,
  useToast,
} from '@/components/vcs'
import type { NoteSnippetDto } from '@/lib/data/admin'
import type { SnippetCategory } from '@/db/schema'
import { saveSnippetAction, setSnippetActiveAction } from '../actions'

const CATEGORY_LABEL: Record<SnippetCategory, string> = {
  lead_time: 'Lead time',
  regulatory: 'Regulatory',
  terms: 'Terms',
  other: 'Other',
}
const CATEGORIES = Object.keys(CATEGORY_LABEL) as SnippetCategory[]

export function SnippetsList({ snippets }: { snippets: NoteSnippetDto[] }) {
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState<NoteSnippetDto | 'new' | null>(null)
  const [, start] = useTransition()

  function setActive(s: NoteSnippetDto) {
    start(async () => {
      const r = await setSnippetActiveAction({ id: s.id, active: !s.isActive })
      if (!r.ok) return toast.show(r.error.message)
      toast.show(r.toast ?? 'Saved')
      router.refresh()
    })
  }

  return (
    <>
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Note snippets</h1>
        <Button icon="plus" onClick={() => setEditing('new')}>
          Add snippet
        </Button>
      </header>
      <SectionPanel title="Snippets" count={snippets.filter((s) => s.isActive).length || undefined}>
        {snippets.length === 0 ? (
          <EmptyState icon="doc" title="No snippets yet">
            Add the paragraphs you paste into quotations again and again: lead times, regulatory notes, terms.
          </EmptyState>
        ) : (
          snippets.map((s) => (
            <ListRow key={s.id} title={s.title} context={`${CATEGORY_LABEL[s.category]} · ${s.body.replace(/\s+/g, ' ').slice(0, 90)}${s.body.length > 90 ? '…' : ''}`}>
              {!s.isActive ? <Tag tone="grey">Retired</Tag> : null}
              <Button variant="ghost" onClick={() => setEditing(s)}>
                Edit
              </Button>
              <Button variant="ghost" onClick={() => setActive(s)}>
                {s.isActive ? 'Retire' : 'Restore'}
              </Button>
            </ListRow>
          ))
        )}
      </SectionPanel>
      {editing ? <SnippetDialog snippet={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

function SnippetDialog({ snippet, onClose }: { snippet: NoteSnippetDto | null; onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState({ title: snippet?.title ?? '', category: snippet?.category ?? ('lead_time' as SnippetCategory), body: snippet?.body ?? '' })
  const { dirty } = useDirtyGuard(v)
  const { errors, formError, pending, run } = useSubmit<unknown>('sn', () => {
    onClose()
    router.refresh()
  })
  function submit() {
    run({ title: !v.title.trim() && 'Give it a title', body: !v.body.trim() && 'Type the text' }, () => saveSnippetAction({ id: snippet?.id ?? null, ...v }))
  }
  return (
    <Overlay open wide title={snippet ? 'Edit snippet' : 'Add snippet'} phone="full" dirty={dirty} onClose={onClose} action={{ label: snippet ? 'Save snippet' : 'Add snippet', onClick: submit, loading: pending }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <FormError message={formError} />
        <Field label="Title" fieldId="sn-title" required error={errors.title}>
          <TextInput id="sn-title" value={v.title} onChange={(x) => setV((o) => ({ ...o, title: x }))} placeholder="e.g. Standard lead time, imported equipment" ariaInvalid={Boolean(errors.title)} />
        </Field>
        <Field label="Category" fieldId="sn-category" required group>
          <Segmented id="sn-category" value={v.category} wrap onChange={(x) => setV((o) => ({ ...o, category: x as SnippetCategory }))} options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
        </Field>
        <Field label="Text" fieldId="sn-body" required error={errors.body} hint="Pasted into the quotation as it is">
          <TextArea id="sn-body" value={v.body} onChange={(x) => setV((o) => ({ ...o, body: x }))} rows={8} />
        </Field>
      </div>
    </Overlay>
  )
}
