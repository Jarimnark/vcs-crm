'use client'

// The project's buttons (design 3.2): at most three and the ⋯ menu, one
// primary. Rare and final actions (Mark won / lost, Reopen, Reassign, pause
// the follow-up) live in the menu. Only actions the reader may take are
// shown (ADR-0053); Log meeting stays for everyone.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ActionMenu, Button, ConfirmDialog, useToast, type MenuAction } from '@/components/vcs'
import type { MeetingFormOptions, ProjectFormOptions } from '@/lib/data/options'
import type { ProjectStatus, ProjectType } from '@/db/schema'
import { LogMeetingLauncher } from '../../meetings/log-meeting-launcher'
import { EditProjectDialog, LostDialog, ReassignDialog, WonDialog, type EditableProject } from '../project-dialogs'
import { reopenProjectAction, setFollowupAction } from './actions'

type Dialog = 'edit' | 'won' | 'lost' | 'reopen' | 'reassign' | null

export function ProjectActions({
  project,
  canEdit,
  isManager,
  projectOptions,
  meetingOptions,
  openEdit,
}: {
  project: EditableProject & {
    status: ProjectStatus
    type: ProjectType
    progress: number
    ownerId: string
    ownerName: string
    followup: { intervalDays: number | null; paused: boolean } | null
    suggestedWon: { amount: string; from: string } | null
  }
  canEdit: boolean
  isManager: boolean
  projectOptions: ProjectFormOptions | null
  meetingOptions: MeetingFormOptions
  openEdit?: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const [dialog, setDialog] = useState<Dialog>(openEdit && canEdit ? 'edit' : null)
  const [pending, start] = useTransition()
  const close = () => {
    if (dialog === 'edit' && openEdit) router.replace(window.location.pathname)
    setDialog(null)
  }

  function followup(paused: boolean, undoable: boolean) {
    start(async () => {
      const r = await setFollowupAction({ projectId: project.id, intervalDays: project.followup?.intervalDays ?? null, paused })
      if (!r.ok) return toast.show(r.error.message)
      router.refresh()
      toast.show(r.toast ?? 'Saved', undoable ? { onUndo: () => followup(!paused, false) } : undefined)
    })
  }

  const menu: MenuAction[] = []
  if (canEdit) {
    if (project.status === 'open') {
      menu.push({ label: 'Mark as won', icon: 'check', onSelect: () => setDialog('won') })
      menu.push({ label: 'Mark as lost', icon: 'x', onSelect: () => setDialog('lost'), danger: true })
    } else {
      menu.push({ label: 'Reopen project', icon: 'back', onSelect: () => setDialog('reopen'), hint: `${project.status === 'won' ? 'Won' : 'Lost'} back to Open` })
    }
    if (project.status === 'won' && project.followup?.intervalDays) {
      menu.push(
        project.followup.paused
          ? { label: 'Resume follow-up', icon: 'calendar', onSelect: () => followup(false, true), hint: `Every ${project.followup.intervalDays} days` }
          : { label: 'Pause follow-up', icon: 'calendar', onSelect: () => followup(true, true), hint: 'The reorder reminder stops until resumed' },
      )
    }
  }
  if (isManager) menu.push({ label: 'Reassign owner', icon: 'repeat', onSelect: () => setDialog('reassign') })

  return (
    <div className="vcs-rec__acts">
      <span className="vcs-only-wide">
        <LogMeetingLauncher options={meetingOptions} preset={{ accountId: project.accountId, projectIds: [project.id] }} />
      </span>
      {canEdit ? (
        <Button variant="secondary" icon="edit" onClick={() => setDialog('edit')}>
          Edit
        </Button>
      ) : null}
      <ActionMenu actions={menu} label="More project actions" />

      {dialog === 'edit' && projectOptions ? <EditProjectDialog project={project} options={projectOptions} onClose={close} /> : null}
      {dialog === 'won' ? (
        <WonDialog
          project={{
            id: project.id,
            type: project.type,
            progress: project.progress,
            currency: project.currency,
            followupIntervalDays: project.followup?.intervalDays ?? null,
            suggested: project.suggestedWon,
          }}
          onClose={close}
        />
      ) : null}
      {dialog === 'lost' ? <LostDialog project={{ id: project.id, progress: project.progress, type: project.type }} onClose={close} /> : null}
      {dialog === 'reassign' && projectOptions ? (
        <ReassignDialog project={{ id: project.id, ownerId: project.ownerId, ownerName: project.ownerName }} users={projectOptions.users} onClose={close} />
      ) : null}
      <ConfirmDialog
        open={dialog === 'reopen'}
        title={`Reopen ${project.name}?`}
        confirmLabel="Reopen project"
        loading={pending}
        onCancel={close}
        onConfirm={() =>
          start(async () => {
            const r = await reopenProjectAction(project.id)
            if (!r.ok) return toast.show(r.error.message)
            setDialog(null)
            router.refresh()
            toast.show(r.toast ?? 'Project reopened')
          })
        }
      >
        <p>The status goes back to Open. Progress stays at {project.progress}%.</p>
      </ConfirmDialog>
    </div>
  )
}
