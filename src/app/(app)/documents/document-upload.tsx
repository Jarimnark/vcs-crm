'use client'

// Remove a filed document: a confirm (design 2.3), then a toast. Only the
// uploader, the project owner or a manager sees the button (ADR-0056).
// Uploading is the Upload dialog (upload-dialog.tsx).
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button, ConfirmDialog, useToast } from '@/components/vcs'
import { removeDocumentAction } from './actions'

export function RemoveDocumentButton({
  id,
  accountId,
  projectId,
  title,
}: {
  id: number
  accountId: number
  projectId?: number | null
  title?: string
}) {
  const router = useRouter()
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const [pending, start] = useTransition()
  return (
    <>
      <Button variant="ghost" onClick={() => setAsking(true)}>
        Remove
      </Button>
      <ConfirmDialog
        open={asking}
        title="Remove this document?"
        confirmLabel="Remove"
        danger
        loading={pending}
        onCancel={() => setAsking(false)}
        onConfirm={() =>
          start(async () => {
            const r = await removeDocumentAction({ id, accountId, projectId: projectId ?? null })
            setAsking(false)
            if (!r.ok) return toast.show(r.error.message)
            toast.show(r.toast ?? 'Document removed')
            router.refresh()
          })
        }
      >
        <p style={{ margin: 0 }}>{title ? <b>{title}</b> : 'The file'} is taken off the record. This cannot be undone.</p>
      </ConfirmDialog>
    </>
  )
}
