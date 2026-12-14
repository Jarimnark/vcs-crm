// Project detail — docs/07-api.md §3.3 + the Phase 1 prototype's Desktop
// Project detail (page_07 in the artifact).
//
// Layout: breadcrumb + title + progress/status/type row + action buttons →
// 3-col MoneyStat row → two-column split: main tabbed section on the left +
// persistent Contacts + Details sidebar on the right.
//
// Tabs: Quotations | Orders | Activity | Tasks. URL-driven (?tab=…).
// Clicking a quotation row opens a Sheet dialog with its line items and totals.
//
// Progress / status / follow-up live in an admin-actions panel below the two
// columns — the prototype shows these inside an "Edit project" modal; that
// modal will come in a later slice.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireSessionOrRedirect } from '@/lib/session'
import { getProjectActivity, getProjectDetail } from '@/lib/data/projects'
import {
  Button,
  ContactCard,
  FieldList,
  ListRow,
  Money,
  MoneyStat,
  Progress,
  SectionPanel,
  StatusBadge,
  Tabs,
  Tag,
  Timeline,
} from '@/components/vcs'
import { TaskCheckRow } from '../../tasks/task-check-form'
import { QuotationSheetTrigger } from './quotation-sheet'
import { createOrderAction, voidOrderAction } from './actions'
import { listFileableTypes } from '@/lib/data/documents'
import { DocumentUpload, RemoveDocumentButton } from '../../documents/document-upload'
import { formatCurrency } from '@/lib/format/money'
import { formatDate } from '@/lib/format/date'

export const dynamic = 'force-dynamic'

type Tab = 'quotations' | 'orders' | 'documents' | 'activity' | 'tasks'
const TAB_LIST: Tab[] = ['quotations', 'orders', 'documents', 'activity', 'tasks']

function tabFromSearch(raw: string | undefined): Tab {
  return TAB_LIST.includes((raw as Tab) ?? 'quotations') ? ((raw as Tab) ?? 'quotations') : 'quotations'
}

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string; actPage?: string }>
}) {
  const session = await requireSessionOrRedirect()
  const { id } = await params
  const projectId = Number(id)
  if (!Number.isInteger(projectId)) notFound()
  const sp = await searchParams
  const tab = tabFromSearch(sp.tab)

  const p = await getProjectDetail(projectId, session)
  if (!p) notFound()
  const documentTypes = tab === 'documents' && p.canEdit ? await listFileableTypes() : []

  const activity = tab === 'activity'
    ? await getProjectActivity(projectId, { page: Number(sp.actPage) || 1 })
    : null

  const typeLabel = p.type.charAt(0).toUpperCase() + p.type.slice(1)
  const statusLabel = p.status.charAt(0).toUpperCase() + p.status.slice(1)

  const latestIssuedQuote = p.quotations.find((q) => q.status === 'issued')
  const canRevise = Boolean(latestIssuedQuote?.canRevise)

  const tabCounts: Record<Tab, number | undefined> = {
    quotations: p.quotations.length || undefined,
    orders: p.orders.length || undefined,
    documents: p.documents.length || undefined,
    activity: activity?.total || undefined,
    tasks: p.tasks.openCount || undefined,
  }

  function tabHref(t: Tab): string {
    return t === 'quotations' ? `/projects/${projectId}` : `/projects/${projectId}?tab=${t}`
  }

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 1200 }}>
      {/* ---- Header: breadcrumb, title, progress, actions ---- */}
      <header style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 360px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 13 }}>
            <Link href="/projects" style={{ fontWeight: 500, textDecoration: 'none' }}>
              Projects
            </Link>{' '}
            <span style={{ color: 'var(--ink-muted)' }}>/</span>{' '}
            <Link href={`/accounts/${p.account.id}`} style={{ fontWeight: 500, textDecoration: 'none' }}>
              {p.account.name}
            </Link>
          </div>
          <h1 style={{ margin: 0, font: 'var(--text-page-title)' }}>{p.name}</h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px' }}>
            <Progress value={p.progress} label={p.progressLabel} />
            <StatusBadge status={statusLabel} />
            <Tag tone="grey">{typeLabel}</Tag>
            <Tag tone="grey">{p.projectNo}</Tag>
            {p.status === 'lost' && p.lost?.reason ? (
              <Tag tone="alert-soft">Lost: {p.lost.reason}</Tag>
            ) : null}
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button variant="secondary" icon="calendar" href="/meetings/new">
            Log meeting
          </Button>
          {p.canEdit ? (
            <Button variant="secondary" icon="edit" href={`/projects/${p.id}/edit`}>
              Edit project
            </Button>
          ) : null}
          {canRevise ? (
            <Button icon="quote" href={`/quotations/${latestIssuedQuote!.id}`}>
              Revise quotation
            </Button>
          ) : (
            <Button icon="quote" disabled>
              Revise quotation
            </Button>
          )}
        </div>
      </header>

      {/* ---- Money stats ---- */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 12 }}>
        {p.money.expected ? (
          <MoneyStat
            label="Expected"
            amount={p.money.expected.amount}
            currency={p.currency}
            basis={`Weighted ${formatCurrency(p.money.expected.weighted, p.currency, { whole: true })} at ${p.progress}%`}
          />
        ) : (
          <MoneyStat label="Expected" amount={0} currency={p.currency} basis="No forecast" muted />
        )}
        {p.money.quoted ? (
          <MoneyStat
            label="Quoted"
            amount={p.money.quoted.amount}
            currency={p.currency}
            basis={p.money.quoted.basis || 'Latest issued'}
          />
        ) : (
          <MoneyStat label="Quoted" amount={0} currency={p.currency} basis="No quotation yet" muted />
        )}
        <MoneyStat
          label="Ordered"
          amount={p.money.ordered.amount}
          currency={p.currency}
          basis={
            p.money.ordered.poCount === 0
              ? 'No PO yet'
              : `${p.money.ordered.poCount} PO${p.money.ordered.poCount === 1 ? '' : 's'}`
          }
          muted={p.money.ordered.poCount === 0}
        />
      </div>

      {/* ---- Two-column split: main tabs + persistent sidebar ---- */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <section
          aria-label="Project records"
          style={{
            flex: '999 1 520px',
            minWidth: 0,
            background: 'var(--surface-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: '0 8px' }}>
            <Tabs
              label="Project sections"
              items={TAB_LIST.map((t) => ({
                label: t.charAt(0).toUpperCase() + t.slice(1),
                href: tabHref(t),
                active: t === tab,
                count: tabCounts[t],
              }))}
            />
          </div>

          <div>
            {tab === 'quotations' ? (
              <QuotationsTab project={p} />
            ) : tab === 'orders' ? (
              <OrdersTab project={p} />
            ) : tab === 'documents' ? (
              <DocumentsTab project={p} types={documentTypes} />
            ) : tab === 'activity' ? (
              <ActivityTab activity={activity!} projectId={projectId} />
            ) : (
              <TasksTab project={p} />
            )}
          </div>
        </section>

        <aside style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <SectionPanel
            title="Contacts"
            count={p.people.length}
            aside={p.account.name}
            id="p-contacts"
          >
            {p.people.length === 0 ? (
              <Empty>No contacts on this account.</Empty>
            ) : (
              p.people.map((person, idx) => {
                const isFirst = idx === 0
                return isFirst ? (
                  <div
                    key={person.id}
                    style={{ padding: '14px 16px', borderBottom: '1px solid var(--divider)' }}
                  >
                    <ContactCard
                      name={person.name}
                      role={person.role}
                      badge={person.isMain ? 'Main' : null}
                      phone={person.phone}
                      email={person.email}
                    />
                  </div>
                ) : (
                  <ContactCard
                    key={person.id}
                    compact
                    name={person.name}
                    role={person.role}
                    phone={person.phone}
                    email={person.email}
                  />
                )
              })
            )}
          </SectionPanel>

          <section
            aria-label="Details"
            style={{
              background: 'var(--surface-card)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-lg)',
              padding: 16,
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: '.06em',
                textTransform: 'uppercase',
                color: 'var(--ink-muted)',
                marginBottom: 12,
              }}
            >
              Details
            </div>
            <FieldList
              items={[
                { label: 'Owner', value: p.owner.name },
                { label: 'Account', value: p.account.name, href: `/accounts/${p.account.id}` },
                { label: 'Project type', value: typeLabel },
                { label: 'Currency', value: p.currency },
                { label: 'Expected close', value: p.expectedCloseDate ? formatDate(p.expectedCloseDate) : '—' },
                { label: 'Lead source', value: p.leadSource ?? '—' },
              ]}
            />
          </section>
        </aside>
      </div>

    </div>
  )
}

/* ---------- Tab bodies ---------- */

type P = NonNullable<Awaited<ReturnType<typeof getProjectDetail>>>

function QuotationsTab({ project: p }: { project: P }) {
  if (p.quotations.length === 0) {
    return <Empty>No quotations yet. Open the project in the quotation builder to create one.</Empty>
  }
  return (
    <div>
      {p.quotations.map((q) => {
        const tone =
          q.waitingDays != null && q.waitingDays > 14
            ? 'alert'
            : q.waitingDays != null && q.waitingDays > 7
              ? 'warn'
              : 'grey'
        return (
          <QuotationSheetTrigger
            key={q.id}
            quote={{
              id: q.id,
              label: q.label,
              status: q.status,
              waitingDays: q.waitingDays,
              issuedAt: q.issuedAt,
            }}
          >
            <ListRow
              title={q.label}
              context={q.issuedAt ? `Issued ${formatDate(q.issuedAt)}` : undefined}
            >
              <Money amount={q.net} currency={q.currency} basis="net" />
              {q.waitingDays != null ? <Tag tone={tone}>{q.waitingDays} days</Tag> : null}
            </ListRow>
          </QuotationSheetTrigger>
        )
      })}
      <div
        style={{
          padding: '12px 16px',
          borderTop: '1px solid var(--divider)',
          fontSize: 13,
          color: 'var(--ink-muted)',
        }}
      >
        Orders: {p.orders.length === 0 ? 'none yet. A PO will appear here and in "Ordered".' : `${p.orders.length} logged (see Orders tab).`}
      </div>
    </div>
  )
}

function OrdersTab({ project: p }: { project: P }) {
  return (
    <div style={{ display: 'grid', gap: 16, padding: 16 }}>
      {p.orders.length === 0 ? (
        <Empty>No orders yet. Log the PO below when it arrives.</Empty>
      ) : (
        p.orders.map((o) => (
          <ListRow
            key={o.id}
            title={o.poNumber}
            context={`${formatDate(o.poDate)}${o.sourceQuotation ? ` · from ${o.sourceQuotation}` : ''}`}
          >
            <Money amount={o.amount} currency={o.currency} />
            {o.isVoid ? (
              <Tag tone="alert-soft">Void</Tag>
            ) : !p.canEdit ? null : (
              <form action={voidOrderAction} style={{ display: 'inline' }}>
                <input type="hidden" name="projectId" value={p.id} />
                <input type="hidden" name="orderId" value={o.id} />
                <button type="submit" className="vcs-btn vcs-btn--ghost" style={{ height: 32 }}>
                  Void
                </button>
              </form>
            )}
          </ListRow>
        ))
      )}

      {p.canEdit ? (
      <section
        style={{
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: 16,
          display: 'grid',
          gap: 12,
          maxWidth: 480,
        }}
      >
        <strong>Log a new PO</strong>
        <form action={createOrderAction} style={{ display: 'grid', gap: 10 }}>
          <input type="hidden" name="projectId" value={p.id} />
          <label style={{ display: 'grid', gap: 4 }}>
            PO number
            <input name="poNumber" required maxLength={100} />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            PO date
            <input name="poDate" type="date" required />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            Amount ({p.currency})
            <input name="amount" required inputMode="decimal" pattern="\d+(\.\d{1,2})?" />
          </label>
          <button type="submit" className="vcs-btn vcs-btn--primary" style={{ justifySelf: 'start' }}>
            Log order
          </button>
        </form>
      </section>
      ) : null}
    </div>
  )
}

function TasksTab({ project: p }: { project: P }) {
  if (p.tasks.openCount === 0) {
    return <Empty>No open tasks on this project.</Empty>
  }
  return (
    <div>
      {p.tasks.late.map((t) => (
        <TaskCheckRow
          key={t.id}
          id={t.id}
          title={t.title}
          context={t.context}
          dueDate={t.dueDate}
          dueLabel={t.dueLabel}
          overdue
          isReorder={t.isReorder}
        />
      ))}
      {p.tasks.today.map((t) => (
        <TaskCheckRow
          key={t.id}
          id={t.id}
          title={t.title}
          context={t.context}
          dueDate={t.dueDate}
          dueLabel={t.dueLabel}
          dueTone="warn"
          isReorder={t.isReorder}
        />
      ))}
      {p.tasks.week.map((t) => (
        <TaskCheckRow
          key={t.id}
          id={t.id}
          title={t.title}
          context={t.context}
          dueDate={t.dueDate}
          dueLabel={t.dueLabel}
          isReorder={t.isReorder}
        />
      ))}
    </div>
  )
}

function ActivityTab({
  activity,
  projectId,
}: {
  activity: NonNullable<Awaited<ReturnType<typeof getProjectActivity>>>
  projectId: number
}) {
  if (activity.rows.length === 0) {
    return <Empty>No activity yet — log a meeting or issue a quotation to populate.</Empty>
  }
  const hasMore = activity.page < activity.pageCount
  const timelineItems = activity.rows.map((r) => ({
    date: formatDate(r.date),
    who: r.who ?? undefined,
    icon: r.icon,
    title: r.title,
    detail: r.detail ?? undefined,
    tone: r.tone ?? undefined,
  }))
  return (
    <div style={{ display: 'grid', gap: 12, padding: 16 }}>
      <Timeline items={timelineItems} />
      {hasMore ? (
        <div>
          <Link
            href={`/projects/${projectId}?tab=activity&actPage=${activity.page + 1}`}
            style={{ color: 'var(--brand-blue)', fontWeight: 500, textDecoration: 'none' }}
          >
            Load older
          </Link>
        </div>
      ) : null}
    </div>
  )
}

/* ---------- helpers ---------- */

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ padding: '14px 16px', color: 'var(--ink-muted)', font: 'var(--text-meta)' }}>
      {children}
    </div>
  )
}

/** Interim until the tab is rebuilt (phase 8): list, open, remove, file. */
function DocumentsTab({ project: p, types }: { project: P; types: { id: number; label: string }[] }) {
  return (
    <div>
      {p.documents.length === 0 ? <Empty>No documents filed to this project yet.</Empty> : null}
      {p.documents.map((d) => (
        <ListRow
          key={d.id}
          title={d.title}
          href={d.href}
          context={[d.type, d.issueDate ? formatDate(d.issueDate) : null, d.generated ? 'Generated' : d.uploadedBy]
            .filter(Boolean)
            .join(' · ')}
        >
          {d.canEdit ? <RemoveDocumentButton id={d.id} accountId={p.account.id} projectId={p.id} /> : null}
        </ListRow>
      ))}
      {p.canEdit ? <DocumentUpload accountId={p.account.id} projectId={p.id} types={types} /> : null}
    </div>
  )
}
