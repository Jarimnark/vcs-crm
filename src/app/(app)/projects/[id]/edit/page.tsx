// Edit project page — all editable project state lives here.
// Sections: Details, Progress, Status, Reorder follow-up. Each posts to its
// own server action; nothing is grouped under one giant submit so partial
// edits save immediately.

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { canEditProject } from '@/lib/permissions'
import { requireSessionOrRedirect } from '@/lib/session'
import { getProject, progressDefinition } from '@/lib/data/projects'
import { listPeople } from '@/lib/data/accounts'
import { Button, Field, Select, TextInput } from '@/components/vcs'
import { ProgressLadderForm } from '../progress-ladder-form'
import { StatusSection } from './status-section'
import { setFollowupAction, updateProjectAction } from '../actions'

export const dynamic = 'force-dynamic'

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect()
  const { id } = await params
  const projectId = Number(id)
  if (!Number.isInteger(projectId)) notFound()
  const project = await getProject(projectId)
  if (!project) notFound()
  // Read-only for everyone but the owner and managers (07-api §2).
  if (!canEditProject(session, project)) redirect(`/projects/${project.id}`)
  const contacts = await listPeople(project.accountId)

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 720 }}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 13 }}>
          <Link href="/projects" style={{ fontWeight: 500, textDecoration: 'none' }}>
            Projects
          </Link>{' '}
          <span style={{ color: 'var(--ink-muted)' }}>/</span>{' '}
          <Link href={`/projects/${project.id}`} style={{ fontWeight: 500, textDecoration: 'none' }}>
            {project.name}
          </Link>
        </div>
        <h1 style={{ margin: 0, font: 'var(--text-page-title)' }}>Edit project</h1>
      </header>

      <Card title="Details">
        <form action={updateProjectAction} style={{ display: 'grid', gap: 16, maxWidth: 560 }}>
          <input type="hidden" name="projectId" value={project.id} />

          <Field label="Name" fieldId="ep-name" required>
            <TextInput id="ep-name" name="name" required defaultValue={project.name} />
          </Field>

          <Field label="Primary contact" fieldId="ep-contact">
            <Select
              id="ep-contact"
              name="primaryPersonId"
              defaultValue=""
              placeholder="— None —"
              options={contacts.map((c) => ({ value: String(c.id), label: c.name }))}
            />
          </Field>

          <Field label={`Expected amount (${project.currency})`} fieldId="ep-amount">
            <TextInput
              id="ep-amount"
              name="expectedAmount"
              inputMode="decimal"
              defaultValue={project.expectedAmount ?? ''}
            />
          </Field>

          <Field label="Expected close date" fieldId="ep-close">
            <TextInput
              id="ep-close"
              name="expectedCloseDate"
              type="date"
              defaultValue={project.expectedCloseDate ?? ''}
            />
          </Field>

          <div>
            <Button type="submit">Save changes</Button>
          </div>
        </form>
      </Card>

      <Card title="Progress">
        <ProgressLadderForm
          projectId={project.id}
          value={project.progress}
          label={progressDefinition(project.progress, project.type)}
          disabled={project.status === 'lost'}
        />
      </Card>

      <Card title="Status">
        <StatusSection
          projectId={project.id}
          currentStatus={project.status}
          projectType={project.type}
          lostReason={project.lostReason}
          competitor={project.competitor}
        />
      </Card>

      {project.type === 'consumable' ? (
        <Card title="Reorder follow-up">
          <form action={setFollowupAction} style={{ display: 'grid', gap: 16, maxWidth: 560 }}>
            <input type="hidden" name="projectId" value={project.id} />
            <Field
              label="Follow-up interval (days)"
              fieldId="ep-interval"
              hint="Follow-up tasks only generate once the project is Won."
            >
              <TextInput
                id="ep-interval"
                name="intervalDays"
                type="number"
                defaultValue={project.followupIntervalDays != null ? String(project.followupIntervalDays) : ''}
              />
            </Field>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 14,
                color: 'var(--ink)',
              }}
            >
              <input type="checkbox" name="paused" defaultChecked={project.followupPaused} />
              Pause recurrence (account dormant)
            </label>
            <div>
              <Button type="submit">Save follow-up settings</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <p style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
        Type and account cannot change after creation.
      </p>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        background: 'var(--surface-card)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: 20,
        display: 'grid',
        gap: 12,
      }}
    >
      <h2
        style={{
          margin: 0,
          font: 'var(--text-section-label)',
          textTransform: 'uppercase',
          color: 'var(--ink-muted)',
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  )
}
