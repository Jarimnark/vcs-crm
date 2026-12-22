// An account (design 3.2 record frame, 07-api §3.5). Back link, name and
// status, one identity line (province · types), the owner line; New project
// is the main action. Figures: open projects, weighted pipeline (per
// currency, never summed across), last visit, meeting hours. Details and
// Contacts side by side, then the tabs in the address:
// Overview · Projects · Tasks · Meetings · Documents.
// Documents lists the account's own and its projects' with a Project column
// ("—" for account-only) and a filter (ADR-0056).
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireSessionOrRedirect } from '@/lib/session'
import { getAccountOverview } from '@/lib/data/account-overview'
import { accountMeetingHours, listMeetings } from '@/lib/data/meetings'
import { listFileableTypes } from '@/lib/data/documents'
import { loadMeetingFormOptions, loadTaskFormOptions } from '@/lib/data/options'
import {
  Backlink,
  ContactCard,
  EmptyState,
  FieldList,
  ListRow,
  OwnerLine,
  Progress,
  SectionPanel,
  Stats,
  Tabs,
  Tag,
  type StatItem,
} from '@/components/vcs'
import { formatCurrency } from '@/lib/format/money'
import { formatDate } from '@/lib/format/date'
import { PROJECT_STATUS_LABEL, PROJECT_TYPE_LABEL, progressDefinition } from '@/lib/projects/labels'
import type { ProjectType } from '@/db/schema'
import { TaskTickRow } from '../../tasks/task-check-form'
import { NewTaskLauncher } from '../../tasks/new-task-launcher'
import { LogMeetingLauncher } from '../../meetings/log-meeting-launcher'
import { RemoveDocumentButton } from '../../documents/document-upload'
import { UploadLauncher } from '../../documents/upload-dialog'
import { ACCOUNT_STATUS_LABEL, ACCOUNT_TYPE_LABEL } from '../labels'
import { AccountActions, AddContactButton, EditContactButton } from './account-actions'

export const dynamic = 'force-dynamic'

const TABS = ['overview', 'projects', 'tasks', 'meetings', 'documents'] as const
type Tab = (typeof TABS)[number]
const TAB_LABEL: Record<Tab, string> = {
  overview: 'Overview',
  projects: 'Projects',
  tasks: 'Tasks',
  meetings: 'Meetings',
  documents: 'Documents',
}
const MEETING_STATUS = { planned: 'Planned', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show' } as const
const STATUS_TONE = { open: 'outline', won: 'success', lost: 'grey' } as const

type SP = { tab?: string; edit?: string; contact?: string; doc?: string }

export default async function AccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const session = await requireSessionOrRedirect()
  const { id } = await params
  const accountId = Number(id)
  if (!Number.isInteger(accountId) || accountId <= 0) notFound()
  const sp = await searchParams
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : 'overview'

  const o = await getAccountOverview(accountId, session)
  if (!o) notFound()
  const a = o.account
  const [meetings, hours, meetingOptions, taskOptions, docTypes] = await Promise.all([
    listMeetings(session, { accountId, when: 'all', scope: 'all', size: 50 }),
    accountMeetingHours(accountId),
    loadMeetingFormOptions(session.userId),
    loadTaskFormOptions(),
    tab === 'documents' ? listFileableTypes() : Promise.resolve([]),
  ])

  const openProjects = o.projects.filter((p) => p.status === 'open')
  const counts: Partial<Record<Tab, number>> = {
    projects: o.projects.length,
    tasks: o.openTasks.length,
    meetings: meetings.total,
    documents: o.documents.length,
  }
  const tabHref = (t: Tab) => (t === 'overview' ? `/accounts/${a.id}` : `/accounts/${a.id}?tab=${t}`)
  const taskLink = { accountId: a.id }
  const editContactId = Number(sp.contact)

  const pipeline = o.stats.weightedPipeline
  const stats: StatItem[] = [
    {
      label: 'Open projects',
      value: String(o.stats.openProjects),
      basis: o.projects.length > o.stats.openProjects ? `${o.projects.length - o.stats.openProjects} won or lost` : 'All projects open',
      tone: o.stats.openProjects === 0 ? 'muted' : undefined,
    },
    pipeline.length
      ? {
          label: 'Weighted pipeline',
          value: pipeline.map((x) => formatCurrency(x.amount, x.currency, { whole: true })).join(' · '),
          basis: 'Open projects, value × progress',
        }
      : { label: 'Weighted pipeline', value: '—', basis: 'No open value', tone: 'muted' },
    o.stats.lastVisitDays == null
      ? { label: 'Last visit', value: 'Never', basis: 'No completed meeting', tone: 'muted' }
      : {
          label: 'Last visit',
          value: o.stats.lastVisitDays === 0 ? 'Today' : `${o.stats.lastVisitDays} days ago`,
          basis: 'Last completed meeting',
          tone: o.stats.lastVisitDays > 90 ? 'warn' : undefined,
        },
    { label: 'Meeting hours', value: `${hours} h`, basis: 'Logged with this account', wideOnly: true },
  ]

  // Documents tab filter: all · account only · one project.
  const docFilter = sp.doc === 'account' ? 'account' : Number.isInteger(Number(sp.doc)) && Number(sp.doc) > 0 ? Number(sp.doc) : 'all'
  const docs = o.documents.filter((d) => (docFilter === 'all' ? true : docFilter === 'account' ? d.projectId == null : d.projectId === docFilter))
  const docHref = (v: string | number) => `/accounts/${a.id}?tab=documents${v === 'all' ? '' : `&doc=${v}`}`
  const docProjects = [...new Map(o.documents.filter((d) => d.projectId).map((d) => [d.projectId!, d.projectName ?? ''])).entries()]

  return (
    <div className="vcs-page vcs-rec">
      <Backlink href="/accounts">Accounts</Backlink>
      <header className="vcs-rec__head">
        <div className="vcs-rec__titles">
          <div className="vcs-rec__tline">
            <h1 className="vcs-page__title">{a.name}</h1>
            {a.status !== 'active' ? <Tag tone={a.status === 'prospect' ? 'info' : 'grey'}>{ACCOUNT_STATUS_LABEL[a.status]}</Tag> : null}
          </div>
          <div className="vcs-rec__ident">{[a.province, a.types.map((t) => ACCOUNT_TYPE_LABEL[t] ?? t).join(', ')].filter(Boolean).join(' · ')}</div>
          {a.ownerName ? <OwnerLine name={a.ownerName} canEdit /> : null}
        </div>
        <AccountActions
          account={{
            id: a.id,
            updatedAt: a.updatedAt,
            name: a.name,
            province: a.province,
            address: a.address,
            mapUrl: a.mapUrl,
            phone: a.phone,
            taxId: a.taxId,
            taxBranch: a.taxBranch,
            defaultCurrency: a.defaultCurrency,
            defaultPaymentTerm: a.defaultPaymentTerm,
          }}
          meetingOptions={meetingOptions}
          openEdit={sp.edit === '1'}
        />
      </header>

      {/* Phone: the two jobs done on site, big (3.2). */}
      <div className="vcs-rec__qa vcs-only-phone">
        <LogMeetingLauncher options={meetingOptions} preset={{ accountId: a.id }} />
        <NewTaskLauncher options={taskOptions} me={session.userId} link={taskLink} label="Add task" variant="secondary" />
      </div>

      <Stats items={stats} />

      <div className="vcs-rec__info">
        <SectionPanel title="Details">
          <div style={{ padding: '12px 16px' }}>
            <FieldList
              items={[
                {
                  label: 'Address',
                  value: a.address ? (
                    <span style={{ whiteSpace: 'pre-wrap' }}>
                      {a.address}
                      {a.mapUrl ? (
                        <>
                          {' '}
                          <a className="vcs-link" href={a.mapUrl} target="_blank" rel="noreferrer">
                            Map
                          </a>
                        </>
                      ) : null}
                    </span>
                  ) : (
                    'Not set · needed before the first quotation'
                  ),
                },
                { label: 'Province', value: a.province ?? 'Not set' },
                ...(a.phone ? [{ label: 'Phone', value: <a className="vcs-link" href={`tel:${a.phone.replace(/[^0-9+]/g, '')}`}>{a.phone}</a> }] : []),
                { label: 'Tax ID', value: a.taxId ? `${a.taxId}${a.taxBranch ? ` · ${a.taxBranch}` : ''}` : 'Not set' },
                { label: 'Currency', value: a.defaultCurrency },
                { label: 'Payment term', value: a.defaultPaymentTerm ?? 'Not set' },
              ]}
            />
          </div>
        </SectionPanel>
        <SectionPanel title="Contacts" count={o.people.length || undefined} className="vcs-rec__contacts" aside={<AddContactButton accountId={a.id} />}>
          {o.people.length === 0 ? (
            <EmptyState icon="building" title="No contacts yet">
              Add the people you deal with here.
            </EmptyState>
          ) : (
            o.people.map((x) => (
              <ContactCard
                key={x.id}
                compact
                name={x.name}
                role={x.position}
                badge={x.isPrimary ? 'Main contact' : null}
                phone={x.mobile ?? x.phone}
                email={x.email}
                extra={
                  <EditContactButton
                    accountId={a.id}
                    openOnLoad={editContactId === x.id}
                    person={{ id: x.id, name: x.name, position: x.position, phone: x.phone ?? x.mobile, email: x.email, isPrimary: x.isPrimary }}
                  />
                }
              />
            ))
          )}
        </SectionPanel>
      </div>

      <div className="vcs-rec__tabs">
        <Tabs label="Account sections" items={TABS.map((t) => ({ label: TAB_LABEL[t], href: tabHref(t), active: t === tab, count: counts[t] || undefined }))} />
      </div>

      {tab === 'overview' ? (
        <div className="vcs-rec__stack">
          <SectionPanel
            title="Open projects"
            count={openProjects.length || undefined}
            aside={
              o.projects.length > 0 ? (
                <Link className="vcs-link" href={tabHref('projects')}>
                  See all
                </Link>
              ) : undefined
            }
          >
            {openProjects.length === 0 ? (
              <EmptyState icon="folder" title="No open projects">
                Start one with New project when a lead comes in.
              </EmptyState>
            ) : (
              openProjects.slice(0, 5).map((p) => <ProjectRow key={p.id} p={p} />)
            )}
          </SectionPanel>
          {o.openTasks.length ? (
            <SectionPanel
              title="Open tasks"
              count={o.openTasks.length}
              aside={
                <span className="vcs-rec__asides">
                  <NewTaskLauncher options={taskOptions} me={session.userId} link={taskLink} label="Add task" look="add" />
                  <Link className="vcs-link" href={tabHref('tasks')}>
                    See all
                  </Link>
                </span>
              }
            >
              {o.openTasks.slice(0, 5).map((t) => (
                <TaskTickRow key={t.id} row={t} overdue={t.overdue} dueTone={t.dueToday ? 'warn' : undefined} />
              ))}
            </SectionPanel>
          ) : null}
          {meetings.rows.length ? (
            <SectionPanel
              title="Latest meetings"
              aside={
                <Link className="vcs-link" href={tabHref('meetings')}>
                  See all
                </Link>
              }
            >
              {meetings.rows.slice(0, 3).map((m) => (
                <MeetingRow key={m.id} m={m} />
              ))}
            </SectionPanel>
          ) : null}
        </div>
      ) : (
        <section className="vcs-panel">
          {tab === 'projects' ? (
            o.projects.length === 0 ? (
              <EmptyState icon="folder" title="No projects yet">
                Start one with New project when a lead comes in.
              </EmptyState>
            ) : (
              o.projects.map((p) => <ProjectRow key={p.id} p={p} />)
            )
          ) : tab === 'tasks' ? (
            <>
              <div className="vcs-rec__tabhead">
                <NewTaskLauncher options={taskOptions} me={session.userId} link={taskLink} label="Add task" look="add" />
              </div>
              {o.openTasks.length === 0 ? (
                <EmptyState icon="tasks" title="No open tasks">
                  Tasks for this account and its projects show here.
                </EmptyState>
              ) : (
                o.openTasks.map((t) => <TaskTickRow key={t.id} row={t} overdue={t.overdue} dueTone={t.dueToday ? 'warn' : undefined} />)
              )}
            </>
          ) : tab === 'meetings' ? (
            meetings.rows.length === 0 ? (
              <EmptyState icon="calendar" title="No meetings yet">
                Visits and calls with this account show here.
              </EmptyState>
            ) : (
              meetings.rows.map((m) => <MeetingRow key={m.id} m={m} />)
            )
          ) : (
            <>
              <div className="vcs-rec__tabhead" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div className="vcs-chips" role="group" aria-label="Show documents for">
                  <Link className={`vcs-chip${docFilter === 'all' ? ' is-active' : ''}`} href={docHref('all')} scroll={false}>
                    All
                  </Link>
                  <Link className={`vcs-chip${docFilter === 'account' ? ' is-active' : ''}`} href={docHref('account')} scroll={false}>
                    Account only
                  </Link>
                  {docProjects.map(([pid, name]) => (
                    <Link key={pid} className={`vcs-chip${docFilter === pid ? ' is-active' : ''}`} href={docHref(pid)} scroll={false}>
                      {name}
                    </Link>
                  ))}
                </div>
                <UploadLauncher
                  target={{
                    account: { id: a.id, name: a.name },
                    projects: o.projects.filter((p) => p.canEdit).map((p) => ({ id: p.id, name: p.name, projectNo: p.projectNo })),
                    projectId: typeof docFilter === 'number' && o.projects.some((p) => p.id === docFilter && p.canEdit) ? docFilter : null,
                  }}
                  types={docTypes}
                />
              </div>
              {docs.length === 0 ? (
                <EmptyState icon="doc" title={o.documents.length ? 'No documents here' : 'No documents yet'}>
                  {o.documents.length
                    ? 'Try All.'
                    : 'Company registration, VAT certificate, NDA and the papers of every project show here. Issued quotation PDFs file themselves.'}
                </EmptyState>
              ) : (
                <>
                  <div className="vcs-table__wrap vcs-only-wide">
                    <table className="vcs-table">
                      <thead>
                        <tr>
                          <th>File</th>
                          <th>Type</th>
                          <th>Project</th>
                          <th className="vcs-col-desk">Issue date</th>
                          <th className="vcs-col-desk">By</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {docs.map((d) => (
                          <tr key={d.id}>
                            <td>
                              <a className="vcs-link" href={d.href} target="_blank" rel="noreferrer">
                                {d.title}
                              </a>
                            </td>
                            <td>{d.type}</td>
                            <td>
                              {d.projectId ? (
                                <Link className="vcs-link" href={`/projects/${d.projectId}?tab=documents`}>
                                  {d.projectName}
                                </Link>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="vcs-col-desk">{d.issueDate ? formatDate(d.issueDate) : '—'}</td>
                            <td className="vcs-col-desk">{d.generated ? 'Generated' : (d.uploadedBy ?? '—')}</td>
                            <td style={{ textAlign: 'right' }}>
                              {d.canEdit ? <RemoveDocumentButton id={d.id} accountId={a.id} projectId={d.projectId} title={d.title} /> : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="vcs-only-phone">
                    {docs.map((d) => (
                      <ListRow
                        key={d.id}
                        title={d.title}
                        href={d.href}
                        context={[d.type, d.projectName ?? 'Account only', d.issueDate ? formatDate(d.issueDate) : null].filter(Boolean).join(' · ')}
                      >
                        {d.canEdit ? <RemoveDocumentButton id={d.id} accountId={a.id} projectId={d.projectId} title={d.title} /> : null}
                      </ListRow>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}

type ProjectRowData = Awaited<ReturnType<typeof getAccountOverview>> extends infer R ? (R extends { projects: (infer P)[] } ? P : never) : never

function ProjectRow({ p }: { p: ProjectRowData }) {
  const type = p.type as ProjectType
  return (
    <ListRow
      title={p.name}
      href={`/projects/${p.id}`}
      context={[
        p.projectNo,
        PROJECT_TYPE_LABEL[type] ?? p.type,
        p.expectedAmount != null ? formatCurrency(p.expectedAmount, p.currency, { whole: true }) : null,
        p.ownerName,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      <span style={{ minWidth: 96 }} className="vcs-only-wide">
        <Progress value={p.progress} label={progressDefinition(p.progress, type).split(' — ')[0]} frozen={p.status === 'lost'} />
      </span>
      <Tag tone={STATUS_TONE[p.status as keyof typeof STATUS_TONE] ?? 'grey'}>
        {PROJECT_STATUS_LABEL[p.status as keyof typeof PROJECT_STATUS_LABEL] ?? p.status}
      </Tag>
    </ListRow>
  )
}

function MeetingRow({ m }: { m: Awaited<ReturnType<typeof listMeetings>>['rows'][number] }) {
  return (
    <ListRow
      title={m.title}
      href={`/meetings/${m.id}`}
      context={[formatDate(m.meetingDate), m.visitType, m.projects.map((p) => p.name).join(', ') || null, m.createdByName].filter(Boolean).join(' · ')}
    >
      {m.status !== 'completed' ? <Tag tone="grey">{MEETING_STATUS[m.status]}</Tag> : null}
    </ListRow>
  )
}
