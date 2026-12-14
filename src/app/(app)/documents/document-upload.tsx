'use client'

// Interim "File documents" form (phase 4) so documents can be filed before
// the Upload dialog lands (design 3.4, phase 9). Two steps per 07-api §4.5:
// each file goes to /api/upload, then fileDocumentsAction files them all.
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Banner, Button, Field, Select, TextInput } from '@/components/vcs'
import { fileDocumentsAction, removeDocumentAction } from './actions'

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,.heif,.xlsx,.docx'

export function DocumentUpload({
  accountId,
  projectId,
  types,
}: {
  accountId: number
  projectId?: number | null
  types: { id: number; label: string }[]
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [typeId, setTypeId] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit() {
    setError(null)
    setDone(null)
    const files = Array.from(input.current?.files ?? [])
    if (files.length === 0) return setError('Choose at least one file.')
    if (!typeId) return setError('Choose a document type.')
    // Same cap as /api/upload, checked here first so a phone does not send 10 MB for nothing.
    const tooBig = files.find((f) => f.size > 10 * 1024 * 1024)
    if (tooBig) return setError(`${tooBig.name}: File too large (10 MB max).`)
    start(async () => {
      const uploadIds: string[] = []
      for (const f of files) {
        const body = new FormData()
        body.set('file', f)
        const res = await fetch('/api/upload', { method: 'POST', body })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) return setError(`${f.name}: ${json.error ?? 'upload failed'}`)
        uploadIds.push(json.uploadId)
      }
      const r = await fileDocumentsAction({
        accountId,
        projectId: projectId ?? null,
        typeId: Number(typeId),
        issueDate: issueDate || null,
        uploadIds,
      })
      if (!r.ok) return setError(r.error.message)
      setDone(r.toast ?? 'Filed')
      if (input.current) input.current.value = ''
      router.refresh()
    })
  }

  return (
    <div style={{ display: 'grid', gap: 12, padding: 16, borderTop: '1px solid var(--divider)' }}>
      <strong>File documents{projectId ? ' to this project' : ' to this account'}</strong>
      {error ? <Banner tone="alert">{error}</Banner> : null}
      {done ? <Banner tone="success">{done}</Banner> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <label style={{ display: 'grid', gap: 4 }}>
          Files <span style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>PDF, JPG, PNG, HEIC, Excel, Word · 10 MB each</span>
          <input ref={input} type="file" name="files" multiple accept={ACCEPT} aria-label="Files" />
        </label>
        <Field label="Type" fieldId={`doc-type-${projectId ?? accountId}`}>
          <Select
            id={`doc-type-${projectId ?? accountId}`}
            value={typeId}
            onChange={setTypeId}
            placeholder="Choose…"
            options={types.map((t) => ({ value: String(t.id), label: t.label }))}
          />
        </Field>
        <Field label="Date on the document" fieldId={`doc-date-${projectId ?? accountId}`}>
          <TextInput id={`doc-date-${projectId ?? accountId}`} type="date" value={issueDate} onChange={setIssueDate} />
        </Field>
        <Button icon="plus" onClick={submit} disabled={pending}>
          {pending ? 'Filing…' : 'File documents'}
        </Button>
      </div>
    </div>
  )
}

/** Two-step remove (no browser confirm dialog): Remove → Confirm remove. */
export function RemoveDocumentButton({ id, accountId, projectId }: { id: number; accountId: number; projectId?: number | null }) {
  const router = useRouter()
  const [armed, setArmed] = useState(false)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      {error ? <span style={{ color: 'var(--alert)' }}>{error}</span> : null}
      <Button
        variant={armed ? 'danger' : 'ghost'}
        disabled={pending}
        onClick={() => {
          if (!armed) return setArmed(true)
          start(async () => {
            const r = await removeDocumentAction({ id, accountId, projectId: projectId ?? null })
            if (!r.ok) {
              setError(r.error.message)
              setArmed(false)
              return
            }
            router.refresh()
          })
        }}
      >
        {armed ? 'Confirm remove' : 'Remove'}
      </Button>
    </span>
  )
}
