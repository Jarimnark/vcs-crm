// A project (design 3.2 record page, 07-api §3.3). Back link, name and
// status, one identity line (number · account · type), the owner line; the
// buttons on the right (one primary, rare actions in ⋯). Then the figures
// (Expected, Quoted, Ordered, Margin from 600 px for the owner or a manager),
// Details and Contacts side by side, and the tabs in the address:
// Overview · Quotations · Tasks · Meetings · Documents · Orders · History.
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireSessionOrRedirect } from '@/lib/session'
import { isManagerRole } from '@/lib/permissions'
import { getProjectActivity, getProjectDetail, getProjectMargin } from '@/lib/data/projects'
import { listMeetings } from '@/lib/data/meetings'
import { listFileableTypes } from '@/lib/data/documents'
import { loadMeetingFormOptions, loadProjectFormOptions, loadTaskFormOptions } from '@/lib/data/options'
import {
  Backlink,
  Banner,
  ContactCard,
  EmptyState,
  FieldList,
  ListRow,
  Money,
  OwnerLine,
  ProgressLadder,
  ReadOnlyBanner,
  SectionPanel,
  Stats,
  Tabs,
  Tag,
  Timeline,
  type StatItem,
} from '@/components/vcs'
import { formatCurrency } from '@/lib/format/money'
import { formatDate } from '@/lib/format/date'
import { PROJECT_STATUS_LABEL, PROJECT_TYPE_LABEL, progressDefinition } from '@/lib/projects/labels'
import { TaskTickRow } from '../../tasks/task-check-form'
import { NewTaskLauncher } from '../../tasks/new-task-launcher'
import { LogMeetingLauncher } from '../../meetings/log-meeting-launcher'
import { RemoveDocumentButton } from '../../documents/document-upload'
import { UploadLauncher } from '../../documents/upload-dialog'
import { ProgressLadderForm } from './progress-ladder-form'
import { ProjectActions } from './project-actions'
import { OrdersPanel } from './orders-panel'

export const dynamic = 'force-dynamic'

const TABS = ['overview', 'quotations', 'tasks', 'meetings', 'documents', 'orders', 'history'] as const
type Tab = (typeof TABS)[number]
const TAB_LABEL: Record<Tab, string> = {
  overview: 'Overview',
  quotations: 'Quotations',
  tasks: 'Tasks',
  meetings: 'Meetings',
  documents: 'Documents',
  orders: 'Orders',
  history: 'History',
}
const MEETING_STATUS = { planned: 'Planned', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show' } as const

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string; page?: string; edit?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const { id } = await params
  const projectId = Number(id)
  if (!Number.isInteger(projectId) || projectId <= 0) notFound()
  const sp = await searchParams
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : 'overview'

  const p = await getProjectDetail(projectId, session)
  if (!p) notFound()
  const manager = isManagerRole(session.role)
  const historyPage = tab === 'history' ? Math.max(1, Number(sp.page) || 1) : 1
  const [margin, meetingOptions, taskOptions, projectOptions, activity, meetings, docTypes] = await Promise.all([
    getProjectMargin(projectId, session),
    loadMeetingFormOptions(session.userId),
    loadTaskFormOptions(),
    p.canEdit || manager ? loadProjectFormOptions() : null,
    getProjectActivity(projectId, { page: historyPage }),
    listMeetings(session, { projectId, when: 'all', scope: 'all', size: 50 }),
    tab === 'documents' && p.canEdit ? listFileableTypes() : Promise.resolve([]),
  ])

  const latestIssued = p.quotations.find((q) => q.status === 'issued') ?? null
  const counts: Partial<Record<Tab, number>> = {
    quotations: p.quotations.length,
    tasks: p.tasks.openCount,
    meetings: meetings.total,
    documents: p.documents.length,
    orders: p.orders.length,
  }
  const tabHref = (t: Tab) => (t === 'overview' ? `/projects/${p.id}` : `/projects/${p.id}?tab=${t}`)
  const openTasks = [
    ...p.tasks.late.map((t) => ({ t, overdue: true, tone: undefined })),
    ...p.tasks.today.map((t) => ({ t, overdue: false, tone: 'warn' as const })),
    ...[...p.tasks.week, ...p.tasks.later].map((t) => ({ t, overdue: false, tone: undefined })),
  ]
  const taskLink = { projectId: p.id, accountId: p.account.id }
  const contactName = p.people.find((x) => x.id === p.edit.primaryPersonId)?.name

  const stats: StatItem[] = [
    p.money.expected
      ? {
          label: 'Expected',
          value: <Money amount={p.money.expected.amount} currency={p.currency} whole inline />,
          basis:
            p.status === 'open'
              ? `Weighted ${formatCurrency(p.money.expected.weighted, p.currency, { whole: true })} at ${p.progress}%`
              : p.status === 'won'
                ? 'Won: no longer a forecast'
                : 'Lost: not in the forecast',
        }
      : { label: 'Expected', value: '—', basis: 'Not set yet', tone: 'muted' },
    p.money.quoted
      ? {
          label: 'Quoted',
          value: <Money amount={p.money.quoted.amount} currency={p.currency} whole inline />,
          basis: p.money.quoted.basis ? `${p.money.quoted.basis}, excl. VAT` : 'Latest issued',
        }
      : { label: 'Quoted', value: '—', basis: 'No quotation yet', tone: 'muted' },
    {
      label: 'Ordered',
      value: <Money amount={p.money.ordered.amount} currency={p.currency} whole inline />,
      basis: p.money.ordered.poCount === 0 ? 'No PO yet' : `${p.money.ordered.poCount} PO${p.money.ordered.poCount === 1 ? '' : 's'}`,
      tone: p.money.ordered.poCount === 0 ? 'muted' : undefined,
    },
  ]
  if (margin) {
    stats.push({
      label: 'Margin',
      value: `${margin.pct}%`,
      basis: margin.warn ? `Below the ${margin.warnPct}% warning` : `${margin.quotation} · net`,
      tone: margin.warn ? 'warn' : undefined,
      wideOnly: true,
    })
  }

  return (
    <div className="vcs-page vcs-rec">
      <Backlink href="/projects">Projects</Backlink>
      <header className="vcs-rec__head">
        <div className="vcs-rec__titles">
          <div className="vcs-rec__tline">
            <h1 className="vcs-page__title">{p.name}</h1>
            <Tag tone={p.status === 'won' ? 'success' : p.status === 'lost' ? 'grey' : 'outline'}>{PROJECT_STATUS_LABEL[p.status]}</Tag>
          </div>
          <div className="vcs-rec__ident">
            <span className="vcs-num">{p.projectNo}</span> ·{' '}
            <Link className="vcs-link" href={`/accounts/${p.account.id}`}>
              {p.account.name}
            </Link>{' '}
            · {PROJECT_TYPE_LABEL[p.type]}
          </div>
          <OwnerLine name={p.owner.name} canEdit={p.canEdit} />
        </div>
        <ProjectActions
          project={{
            id: p.id,
            accountId: p.account.id,
            updatedAt: p.updatedAt,
            name: p.name,
            type: p.type,
            description: p.description,
            primaryPersonId: p.edit.primaryPersonId,
            leadSourceId: p.edit.leadSourceId,
            expectedAmount: p.edit.expectedAmount,
            currency: p.currency,
            expectedCloseDate: p.expectedCloseDate,
            status: p.status,
            progress: p.progress,
            ownerId: p.owner.id,
            ownerName: p.owner.name,
            followup: p.followup ? { intervalDays: p.followup.intervalDays, paused: p.followup.paused } : null,
            suggestedWon: latestIssued
              ? { amount: latestIssued.net, from: latestIssued.label }
              : p.edit.expectedAmount
                ? { amount: p.edit.expectedAmount, from: 'the expected amount' }
                : null,
          }}
          canEdit={p.canEdit}
          isManager={manager}
          projectOptions={projectOptions}
          meetingOptions={meetingOptions}
          openEdit={sp.edit === '1'}
        />
      </header>

      {/* Phone: the two jobs done on site, big (3.2). */}
      <div className="vcs-rec__qa vcs-only-phone">
        <LogMeetingLauncher options={meetingOptions} preset={{ accountId: p.account.id, projectIds: [p.id] }} />
        <NewTaskLauncher options={taskOptions} me={session.userId} link={taskLink} label="Add task" variant="secondary" />
      </div>

      {!p.canEdit ? <ReadOnlyBanner owner={p.owner.name} what="project" /> : null}
      {p.lost ? (
        <Banner tone="info" icon="flag" title={`Lost at ${p.lost.atProgress}%: ${p.lost.reason}`}>
          {[p.lost.competitor ? `Went to ${p.lost.competitor}` : null, p.lost.note].filter(Boolean).join(' · ') || 'No note.'}
        </Banner>
      ) : null}

      <Stats items={stats} />

      <div className="vcs-rec__info">
        <SectionPanel title="Details">
          <div style={{ padding: '12px 16px' }}>
            <FieldList
              items={[
                { label: 'Account', value: p.account.name, href: `/accounts/${p.account.id}` },
                { label: 'Type', value: PROJECT_TYPE_LABEL[p.type] },
                { label: 'Currency', value: p.currency },
                { label: 'Expected close', value: p.expectedCloseDate ? formatDate(p.expectedCloseDate) : 'Not set' },
                ...(p.followup
                  ? [
                      {
                        label: 'Reorder every',
                        value: p.followup.intervalDays
                          ? `${p.followup.intervalDays} days${p.followup.paused ? ' · paused' : p.followup.nextDue ? ` · next ${formatDate(p.followup.nextDue)}` : ''}`
                          : 'Set when won',
                      },
                    ]
                  : []),
                { label: 'Lead source', value: p.leadSource ?? 'Not set' },
                ...(contactName ? [{ label: 'Main contact', value: contactName }] : []),
                ...(p.status === 'won' && p.edit.wonAmount ? [{ label: 'Won amount', value: formatCurrency(p.edit.wonAmount, p.currency) }] : []),
                ...(p.description ? [{ label: 'Description', value: <span style={{ whiteSpace: 'pre-wrap' }}>{p.description}</span> }] : []),
              ]}
            />
          </div>
        </SectionPanel>
        <SectionPanel title="Contacts" count={p.people.length || undefined} className="vcs-rec__contacts">
          {p.people.length === 0 ? (
            <EmptyState icon="building" title="No contacts yet">
              Add people on the account page.
            </EmptyState>
          ) : (
            p.people.map((x) => (
              <ContactCard key={x.id} compact name={x.name} role={x.role} badge={x.isMain ? 'Main contact' : null} phone={x.phone} email={x.email} />
            ))
          )}
        </SectionPanel>
      </div>

      <div className="vcs-rec__tabs">
        <Tabs
          label="Project sections"
          items={TABS.map((t) => ({ label: TAB_LABEL[t], href: tabHref(t), active: t === tab, count: counts[t] || undefined }))}
        />
      </div>

      {tab === 'overview' ? (
        <div className="vcs-rec__stack">
          <SectionPanel title="Progress">
            <div style={{ padding: 16 }}>
              {p.canEdit && p.status !== 'lost' ? (
                <ProgressLadderForm projectId={p.id} value={p.progress} type={p.type} />
              ) : (
                <ProgressLadder value={p.progress} label={progressDefinition(p.progress, p.type)} disabled ariaLabel="Project progress" />
              )}
            </div>
          </SectionPanel>
          {openTasks.length ? (
            <SectionPanel
              title="Open tasks"
              count={openTasks.length}
              aside={
                <span className="vcs-rec__asides">
                  <NewTaskLauncher options={taskOptions} me={session.userId} link={taskLink} label="Add task" look="add" />
                  <Link className="vcs-link" href={tabHref('tasks')}>
                    See all
                  </Link>
                </span>
              }
            >
              {openTasks.slice(0, 5).map(({ t, overdue, tone }) => (
                <TaskTickRow key={t.id} row={t} overdue={overdue} dueTone={tone} />
              ))}
            </SectionPanel>
          ) : null}
          {activity.rows.length ? (
            <SectionPanel
              title="Latest activity"
              aside={
                <Link className="vcs-link" href={tabHref('history')}>
                  See all
                </Link>
              }
            >
              <div style={{ padding: 16 }}>
                <Timeline items={activity.rows.slice(0, 3).map(timelineItem)} />
              </div>
            </SectionPanel>
          ) : null}
        </div>
      ) : (
        <section className="vcs-panel">
          {tab === 'quotations' ? (
            p.quotations.length === 0 ? (
              <EmptyState icon="quote" title="No quotations yet">
                Quotations made for this project show here, newest first.
              </EmptyState>
            ) : (
              p.quotations.map((q) => (
                <ListRow
                  key={q.id}
                  title={q.label}
                  href={`/quotations/${q.id}`}
                  context={[
                    q.status === 'draft' ? 'Draft' : q.status.charAt(0).toUpperCase() + q.status.slice(1),
                    q.issuedAt ? `issued ${formatDate(q.issuedAt.slice(0, 10))}` : null,
                    q.validityText,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  <Money amount={q.net} currency={q.currency} inline />
                  {q.waitingDays != null ? (
                    <Tag tone={q.waitingDays > 14 ? 'alert' : q.waitingDays > 7 ? 'warn' : 'grey'}>{q.waitingDays} days waiting</Tag>
                  ) : null}
                </ListRow>
              ))
            )
          ) : tab === 'tasks' ? (
            <>
              <div className="vcs-rec__tabhead">
                <NewTaskLauncher options={taskOptions} me={session.userId} link={taskLink} label="Add task" look="add" />
              </div>
              {openTasks.length === 0 ? (
                <EmptyState icon="tasks" title="No open tasks">
                  Add the next step so it shows on My Tasks.
                </EmptyState>
              ) : (
                openTasks.map(({ t, overdue, tone }) => <TaskTickRow key={t.id} row={t} overdue={overdue} dueTone={tone} />)
              )}
            </>
          ) : tab === 'meetings' ? (
            meetings.rows.length === 0 ? (
              <EmptyState icon="calendar" title="No meetings yet">
                Meetings linked to this project show here.
              </EmptyState>
            ) : (
              meetings.rows.map((m) => (
                <ListRow
                  key={m.id}
                  title={m.title}
                  href={`/meetings/${m.id}`}
                  context={[formatDate(m.meetingDate), m.visitType, m.createdByName].filter(Boolean).join(' · ')}
                >
                  {m.status !== 'completed' ? <Tag tone="grey">{MEETING_STATUS[m.status]}</Tag> : null}
                </ListRow>
              ))
            )
          ) : tab === 'documents' ? (
            <>
              {p.canEdit ? (
                <div className="vcs-rec__tabhead">
                  <UploadLauncher
                    target={{ account: { id: p.account.id, name: p.account.name }, projects: [{ id: p.id, name: p.name, projectNo: p.projectNo }], projectId: p.id }}
                    types={docTypes}
                  />
                </div>
              ) : null}
              {p.documents.length === 0 ? (
                <EmptyState icon="doc" title="No documents yet">
                  Spec sheets, drawings and POs filed to this project show here. Issued quotation PDFs file themselves.
                </EmptyState>
              ) : (
                p.documents.map((d) => (
                  <ListRow
                    key={d.id}
                    title={d.title}
                    href={d.href}
                    context={[d.type, d.issueDate ? formatDate(d.issueDate) : null, d.generated ? 'Generated' : d.uploadedBy].filter(Boolean).join(' · ')}
                  >
                    {d.canEdit ? <RemoveDocumentButton id={d.id} accountId={p.account.id} projectId={p.id} title={d.title} /> : null}
                  </ListRow>
                ))
              )}
            </>
          ) : tab === 'orders' ? (
            <OrdersPanel
              project={{ id: p.id, currency: p.currency, quotations: p.quotations.map((q) => ({ id: q.id, label: q.label, net: q.net, status: q.status })) }}
              orders={p.orders}
              canEdit={p.canEdit}
            />
          ) : activity.rows.length === 0 ? (
            <EmptyState icon="info" title="Nothing yet">
              Meetings, quotations, progress changes and POs show here as they happen.
            </EmptyState>
          ) : (
            <div style={{ padding: 16, display: 'grid', gap: 12 }}>
              <Timeline items={activity.rows.map(timelineItem)} />
              {activity.pageCount > 1 ? (
                <div style={{ display: 'flex', gap: 16 }}>
                  {activity.page > 1 ? (
                    <Link className="vcs-link" href={`/projects/${p.id}?tab=history${activity.page > 2 ? `&page=${activity.page - 1}` : ''}`} scroll={false}>
                      ‹ Newer
                    </Link>
                  ) : null}
                  {activity.page < activity.pageCount ? (
                    <Link className="vcs-link" href={`/projects/${p.id}?tab=history&page=${activity.page + 1}`} scroll={false}>
                      Older ›
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

function timelineItem(r: Awaited<ReturnType<typeof getProjectActivity>>['rows'][number]) {
  return {
    date: formatDate(r.date),
    who: r.who ?? undefined,
    icon: r.icon,
    title: r.title,
    detail: r.detail ?? undefined,
    tone: r.tone ?? undefined,
  }
}
