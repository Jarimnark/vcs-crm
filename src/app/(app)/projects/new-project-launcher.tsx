'use client'

// "New project": the Projects page's one main action. + New and the account
// page reach it through /projects/new (→ ?new=1, keeping ?account=).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/vcs'
import type { ProjectFormOptions } from '@/lib/data/options'
import { NewProjectDialog } from './project-dialogs'

export function NewProjectLauncher({
  options,
  openOnLoad,
  presetAccountId,
}: {
  options: ProjectFormOptions
  openOnLoad?: boolean
  presetAccountId?: number | null
}) {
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
        New project
      </Button>
      {open ? (
        <NewProjectDialog
          key={seq}
          options={options}
          presetAccountId={openOnLoad ? presetAccountId : null}
          onClose={() => {
            setOpen(false)
            if (openOnLoad) router.replace(window.location.pathname)
          }}
        />
      ) : null}
    </>
  )
}
