// My Tasks — sectioned layout (docs/07-api.md §3.1).
// Default view: Late + Today + This week, plus the two supplementary strips
// (Quotations awaiting client, Open projects gone quiet).
// Full filter set (due/status/type/account/owner) is added in Slice 6.

import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { bangkokToday, getMyTasks, type MyTaskRow } from '@/lib/data/tasks'
import { parseOwnerParam, resolveOwner } from '@/lib/data/scope'
import { restoreListState } from '@/lib/list-state'
import {
  listAccountOptions,
  listPersonOptions,
  listPicklistOptions,
  listProjectOptions,
} from '@/lib/data/options'
import { Button, ListRow, ListStateSaver, Money, SectionPanel, Tag } from '@/components/vcs'
import { TaskCheckRow } from './task-check-form'
import { NewTaskButton } from './new-task-sheet'
import { formatDate } from '@/lib/format/date'

export const dynamic = 'force-dynamic'

const COLLAPSE_AT = 3 // show N tasks per section, with "Show M more" when more exist

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string; owner?: string; clear?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  await restoreListState(session.userId, 'tasks', sp, '/tasks')
  const expandAll = sp.all === '1'
  const owner = parseOwnerParam(sp.owner)
  const everyone = resolveOwner(session, owner) === null

  const [result, accounts, projects, people, taskTypes] = await Promise.all([
    getMyTasks(session, { owner }),
    listAccountOptions(),
    listProjectOptions(),
    listPersonOptions(),
    listPicklistOptions('task_type'),
  ])
  const today = bangkokToday()

  const dateLine = `${formatDate(today, 'weekday').split(' ')[0]} ${formatDate(today, 'long')}`

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1200 }}>
      <ListStateSaver list="tasks" />
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div style={{ flex: '1 1 240px' }}>
          <h1 style={{ margin: 0, font: 'var(--text-page-title)' }}>My Tasks</h1>
          <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
            {dateLine} ·{' '}
            {/* Mine / Everyone — a default, not a permission (07-api §2). Scope switch in phase 6. */}
            {everyone ? (
              <>
                Everyone · <Link href="/tasks?owner=me">Show mine</Link>
              </>
            ) : (
              <>
                Mine · <Link href="/tasks?owner=all">Show everyone</Link>
              </>
            )}
          </div>
        </div>
        <Button variant="secondary" icon="calendar" href="/meetings/new">
          Log meeting
        </Button>
        <NewTaskButton accounts={accounts} projects={projects} people={people} taskTypes={taskTypes} />
      </header>

      <TaskSection
        owner={owner}
        title="Late"
        tone="alert"
        rows={result.late}
        expandAll={expandAll}
        emptyLabel="Nothing late."
        overdue
      />
      <TaskSection
        owner={owner}
        title="Today"
        tone="warn"
        rows={result.today}
        expandAll={expandAll}
        emptyLabel="Nothing due today."
        dueTone="warn"
      />
      <TaskSection
        owner={owner}
        title="This week"
        rows={result.week}
        expandAll={expandAll}
        emptyLabel="Nothing else this week."
        aside="Earliest first"
      />

      <div
        style={{
          display: 'grid',
          gap: 16,
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))',
          alignItems: 'start',
        }}
      >
        <WaitingQuotesPanel rows={result.waitingQuotes} />
        <GoneQuietPanel rows={result.goneQuiet} />
      </div>
    </div>
  )
}

function TaskSection({
  title,
  tone,
  rows,
  expandAll,
  emptyLabel,
  aside,
  overdue,
  dueTone,
  owner,
}: {
  owner?: string
  title: string
  tone?: 'alert' | 'warn'
  rows: MyTaskRow[]
  expandAll: boolean
  emptyLabel: string
  aside?: string
  overdue?: boolean
  dueTone?: 'alert' | 'warn' | 'neutral'
}) {
  const shown = expandAll ? rows : rows.slice(0, COLLAPSE_AT)
  const hidden = rows.length - shown.length

  return (
    <SectionPanel
      title={title}
      count={rows.length}
      tone={tone}
      aside={aside}
      id={`s-${title.toLowerCase().replace(/\s+/g, '-')}`}
      footer={
        hidden > 0 ? (
          <Link
            href={`/tasks?all=1${owner ? `&owner=${encodeURIComponent(owner)}` : ''}#s-${title.toLowerCase().replace(/\s+/g, '-')}`}
            style={{ color: 'var(--brand-blue)', fontWeight: 500, textDecoration: 'none' }}
          >
            Show {hidden} more
          </Link>
        ) : null
      }
    >
      {shown.length === 0 ? (
        <EmptyRow>{emptyLabel}</EmptyRow>
      ) : (
        shown.map((t) => (
          <TaskCheckRow
            key={t.id}
            id={t.id}
            title={t.title}
            context={t.context}
            dueDate={t.dueDate}
            dueLabel={t.dueLabel}
            overdue={overdue}
            dueTone={dueTone}
            isReorder={t.isReorder}
          />
        ))
      )}
    </SectionPanel>
  )
}

function WaitingQuotesPanel({ rows }: { rows: Awaited<ReturnType<typeof getMyTasks>>['waitingQuotes'] }) {
  return (
    <SectionPanel
      title="Quotations awaiting client"
      count={rows.length}
      aside="Net, excl. VAT"
      id="s-waiting"
    >
      {rows.length === 0 ? (
        <EmptyRow>None waiting more than 7 days.</EmptyRow>
      ) : (
        rows.map((q) => {
          const tone = q.waitingDays > 14 ? 'alert' : 'warn'
          const label = q.revision > 1 ? `${q.quotationNo}-R${q.revision}` : q.quotationNo
          return (
            <ListRow key={`${q.projectId}-${q.quotationNo}`} title={label} context={q.accountShort} href={`/projects/${q.projectId}`}>
              <Money amount={q.netAmount} currency={q.currency} />
              <Tag tone={tone}>{q.waitingDays} days</Tag>
            </ListRow>
          )
        })
      )}
    </SectionPanel>
  )
}

function GoneQuietPanel({ rows }: { rows: Awaited<ReturnType<typeof getMyTasks>>['goneQuiet'] }) {
  return (
    <SectionPanel title="Open projects gone quiet" count={rows.length} aside="No activity 14+ days" id="s-quiet">
      {rows.length === 0 ? (
        <EmptyRow>No open projects are quiet.</EmptyRow>
      ) : (
        rows.map((p) => (
          <ListRow
            key={p.projectId}
            title={p.name}
            context={`${p.accountShort} · ${p.quietDays} days quiet · ${p.progress}% ${p.progressLabel}`}
            href={`/projects/${p.projectId}`}
          >
            {p.expected ? <Money amount={p.expected} currency={p.currency} /> : null}
          </ListRow>
        ))
      )}
    </SectionPanel>
  )
}

function EmptyRow({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        padding: '14px 16px',
        color: 'var(--ink-muted)',
        font: 'var(--text-meta)',
      }}
    >
      {children}
    </div>
  )
}
