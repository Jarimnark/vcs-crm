'use client'

// Upload documents (design 3.3, ADR-0056): files always go to an account and,
// optionally, one of its projects. From a project both are set. Two steps
// (07-api §4.5): each file goes to /api/upload, then fileDocumentsAction
// files them all. Quotation PDFs are never uploaded; they file themselves.
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  Banner,
  Combo,
  DateField,
  DropZone,
  Field,
  FileList,
  LinkedChip,
  Overlay,
  Select,
  useDirtyGuard,
  useToast,
} from '@/components/vcs'
import { fileDocumentsAction } from './actions'

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,.heif,.xlsx,.docx'
const MAX = 10 * 1024 * 1024

export type UploadTarget = {
  /** null when opened from + New: the dialog asks for the account first. */
  account: { id: number; name: string } | null
  /** Projects the reader may file to (owner or manager), for the optional Project field. */
  projects: { id: number; name: string; projectNo: string; accountId?: number }[]
  projectId?: number | null
  /** + New only: every account, for the Account picker. */
  accounts?: { id: number; name: string }[]
}

export function UploadDialog({
  target,
  types,
  onClose,
}: {
  target: UploadTarget
  types: { id: number; label: string }[]
  onClose: () => void
}) {
  const router = useRouter()
  const toast = useToast()
  const [files, setFiles] = useState<File[]>([])
  const [account, setAccount] = useState(target.account)
  const [projectId, setProjectId] = useState<number | null>(target.projectId ?? null)
  const [typeId, setTypeId] = useState('')
  const [issueDate, setIssueDate] = useState<string | null>(null)
  const [dateText, setDateText] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const { dirty } = useDirtyGuard({ n: files.length, account: account?.id ?? null, projectId, typeId, issueDate })
  const project = target.projects.find((p) => p.id === projectId) ?? null
  const projectChoices = target.account ? target.projects : target.projects.filter((p) => account && p.accountId === account.id)
  const accountOptions = useMemo(() => (target.accounts ?? []).map((a) => ({ value: String(a.id), label: a.name })), [target.accounts])

  function add(list: File[]) {
    const big = list.find((f) => f.size > MAX)
    setErrors((e) => ({ ...e, files: big ? `${big.name} is over 10 MB` : '' }))
    setFiles((cur) => [...cur, ...list.filter((f) => f.size <= MAX)].slice(0, 20))
  }

  function submit() {
    const e: Record<string, string> = {}
    if (!account) e.accountId = 'Choose the account'
    if (files.length === 0) e.files = 'Add at least one file'
    if (!typeId) e.typeId = 'Choose the document type'
    if (dateText) e.issueDate = dateText
    setErrors(e)
    setFormError(null)
    if (Object.keys(e).length) {
      document.getElementById(`up-${Object.keys(e)[0]}`)?.focus()
      return
    }
    if (!account) return
    start(async () => {
      const uploadIds: string[] = []
      for (const [i, f] of files.entries()) {
        setProgress(`Uploading ${i + 1} of ${files.length}…`)
        const body = new FormData()
        body.set('file', f)
        const res = await fetch('/api/upload', { method: 'POST', body })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          setProgress(null)
          setFormError(`${f.name}: ${json.error ?? 'upload failed'}`)
          return
        }
        uploadIds.push(json.uploadId)
      }
      setProgress(null)
      const r = await fileDocumentsAction({
        accountId: account.id,
        projectId,
        typeId: Number(typeId),
        issueDate,
        uploadIds,
      })
      if (!r.ok) {
        setErrors(r.error.fields ?? {})
        setFormError(r.error.message)
        return
      }
      toast.show(r.toast ?? 'Filed')
      onClose()
      router.refresh()
    })
  }

  const n = files.length
  return (
    <Overlay
      open
      title="Upload documents"
      phone="sheet"
      dirty={dirty}
      onClose={onClose}
      footNote={progress}
      action={{ label: n > 1 ? `File ${n} documents` : 'File document', onClick: submit, loading: pending }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        {formError ? <Banner tone="alert">{formError}</Banner> : null}
        {target.account ? (
          <LinkedChip icon="building">
            Filing to <b>{target.account.name}</b>
            {target.projectId && project ? ` · ${project.name}` : ''}
          </LinkedChip>
        ) : (
          <Field label="Account" fieldId="up-accountId" required error={errors.accountId}>
            <Combo
              id="up-accountId"
              options={accountOptions}
              value={account ? String(account.id) : null}
              onChange={(x) => {
                const a = (target.accounts ?? []).find((y) => String(y.id) === x) ?? null
                setAccount(a)
                setProjectId(null)
              }}
              invalid={Boolean(errors.accountId)}
              placeholder="Search accounts"
            />
          </Field>
        )}
        {target.projectId || !account ? null : (
          <Field label="Project" fieldId="up-projectId" hint="Leave empty for papers about the customer, not a deal. They show on the account page.">
            <Select
              id="up-projectId"
              value={projectId ? String(projectId) : ''}
              onChange={(x) => setProjectId(x ? Number(x) : null)}
              placeholder="None, account only"
              options={projectChoices.map((p) => ({ value: String(p.id), label: `${p.name} · ${p.projectNo}` }))}
            />
          </Field>
        )}
        <Field label="Files" fieldId="up-files" required error={errors.files || undefined}>
          <div id="up-files" tabIndex={-1} style={{ display: 'grid', gap: 8 }}>
            <DropZone accept={ACCEPT} onFiles={add} hint="PDF, JPG, PNG, HEIC, Excel, Word · up to 10 MB each" />
            <FileList files={files} onRemove={(i) => setFiles((cur) => cur.filter((_, j) => j !== i))} />
          </div>
        </Field>
        <Field label="Document type" fieldId="up-typeId" required error={errors.typeId}>
          <Select
            id="up-typeId"
            value={typeId}
            onChange={setTypeId}
            placeholder="Choose…"
            options={types.map((t) => ({ value: String(t.id), label: t.label }))}
          />
        </Field>
        <Field label="Issue date" fieldId="up-issueDate" error={errors.issueDate} hint="The date on the document, if it has one">
          <DateField id="up-issueDate" value={issueDate} onChange={setIssueDate} onTextError={setDateText} invalid={Boolean(errors.issueDate)} />
        </Field>
      </div>
    </Overlay>
  )
}

/** "+ Upload" (design 3.2): the add link on a Documents tab. */
export function UploadLauncher({
  target,
  types,
  label = '+ Upload',
  openOnLoad,
  hidden,
}: {
  target: UploadTarget
  types: { id: number; label: string }[]
  label?: string
  /** Opened by + New → Document (?upload=1). */
  openOnLoad?: boolean
  /** No button of its own: only the dialog, for + New. */
  hidden?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(Boolean(openOnLoad))
  const [seq, setSeq] = useState(0)
  return (
    <>
      {hidden ? null : (
        <button
          type="button"
          className="vcs-add"
          onClick={() => {
            setSeq((x) => x + 1)
            setOpen(true)
          }}
        >
          {label}
        </button>
      )}
      {open ? (
        <UploadDialog
          key={seq}
          target={target}
          types={types}
          onClose={() => {
            setOpen(false)
            if (openOnLoad) router.replace(window.location.pathname)
          }}
        />
      ) : null}
    </>
  )
}
