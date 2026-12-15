// My Tasks (design 3.4, 07-api §3.1). Desktop: tasks on the left (Late,
// Today, This week), Quotations awaiting client and Projects gone quiet on the
// right; below 1024 px they stack in that order. Phone: jump chips under
// Mine / Everyone. Later and done tasks are one link at the end.

import Link from 'next/link'
import { requireSessionOrRedirect } from '@/lib/session'
import { bangkokToday, getMyTasks, type MyTaskRow } from '@/lib/data/tasks'
import { loadTaskFormOptions } from '@/lib/data/options'
import { parseOwnerParam, resolveOwner } from '@/lib/data/scope'
import { restoreListState } from '@/lib/list-state'
import { ListRow, ListStateSaver, Money, ScopeSwitch, SectionPanel, Tag } from '@/components/vcs'
import { TaskTickRow } from './task-check-form'
import { NewTaskLauncher } from './new-task-launcher'
import { formatDate } from '@/lib/format/date'

export const dynamic = 'force-dynamic'

const COLLAPSE_AT = 3 // show N tasks per section, with "Show M more" when more exist

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string; owner?: string; clear?: string; new?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const sp = await searchParams
  await restoreListState(session.userId, 'tasks', sp, '/tasks')
  const expandAll = sp.all === '1'
  const owner = parseOwnerParam(sp.owner)
  const everyone = resolveOwner(session, owner) === null

  const [result, options] = await Promise.all([getMyTasks(session, { owner }), loadTaskFormOptions()])
  const today = bangkokToday()
  const dateLine = `${formatDate(today, 'weekday').split(' ')[0]} ${formatDate(today, 'long')}`
  const jumps = [
    { id: 's-late', label: 'Late', n: result.counts.late, tone: 'alert' },
    { id: 's-today', label: 'Today', n: result.counts.today },
    { id: 's-this-week', label: 'This week', n: result.counts.week },
    { id: 's-waiting', label: 'Quotations', n: result.waitingQuotes.length },
  ]

  return (
    <div className="vcs-page">
      <ListStateSaver list="tasks" />
      <header className="vcs-page__head">
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <h1 className="vcs-page__title vcs-page__title--main">My Tasks</h1>
          <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>{dateLine}</div>
        </div>
        <NewTaskLauncher options={options} me={session.userId} openOnLoad={sp.new === '1'} />
      </header>

      <div className="vcs-toolbar">
        <ScopeSwitch value={everyone ? 'all' : 'mine'} mineHref="/tasks?owner=me" allHref="/tasks?owner=all" />
      </div>
      <nav className="vcs-jumps" aria-label="Jump to section">
        {jumps.map((j) => (
          <a key={j.id} className="vcs-chip" href={`#${j.id}`}>
            {j.label}{' '}
            <span className={`vcs-count ${j.tone === 'alert' && j.n ? 'vcs-count--red' : 'vcs-count--blue'}`}>{j.n}</span>
          </a>
        ))}
      </nav>

      <div className="vcs-mytasks">
        <div className="vcs-mytasks__tasks">
          <TaskSection owner={owner} title="Late" tone="alert" rows={result.late} expandAll={expandAll} emptyLabel="Nothing late." overdue />
          <TaskSection owner={owner} title="Today" tone="warn" rows={result.today} expandAll={expandAll} emptyLabel="Nothing due today." dueTone="warn" />
          <TaskSection owner={owner} title="This week" rows={result.week} expandAll={expandAll} emptyLabel="Nothing else this week." aside="Earliest first" />
          <Link className="vcs-more" href={`/tasks/list${owner ? `?owner=${encodeURIComponent(owner)}` : ''}`}>
            Later and done tasks<span>{result.counts.later ? `${result.counts.later} later` : ''}</span>
          </Link>
        </div>
        <div className="vcs-mytasks__side">
          <WaitingQuotesPanel rows={result.waitingQuotes} />
          <GoneQuietPanel rows={result.goneQuiet} />
        </div>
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
        shown.map((t) => <TaskTickRow key={t.id} row={t} overdue={overdue} dueTone={dueTone} />)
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
