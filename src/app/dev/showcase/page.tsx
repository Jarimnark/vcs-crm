// VCS DS fitting room — renders each base component in several states so the
// design language can be reviewed against the prototype side by side.
// Sits outside the (app) group so no sign-in is required.

import {
  Button,
  CountBadge,
  Icon,
  ListRow,
  Money,
  MoneyStat,
  NavRail,
  Progress,
  SearchField,
  SectionPanel,
  StatusBadge,
  Tabs,
  Tag,
  TaskRow,
  Timeline,
  MobileHeader,
  MobileTabBar,
  type NavItem,
} from '@/components/vcs'

export const dynamic = 'force-static'

const NAV: NavItem[] = [
  { label: 'My Tasks', href: '/tasks', icon: 'tasks', active: true, count: 3 },
  { label: 'Projects', href: '/projects', icon: 'folder' },
  { label: 'Accounts', href: '/accounts', icon: 'phone' },
  { label: 'Meetings', href: '/meetings', icon: 'calendar' },
  { label: 'Admin', href: '/admin', icon: 'edit', bottom: true },
]

export default function ShowcasePage() {
  return (
    <div className="vcs-root" style={{ background: 'var(--surface-page)', minHeight: '100vh', padding: 24 }}>
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ font: 'var(--text-page-title)', margin: 0 }}>VCS DS — fitting room</h1>
        <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
          Every base component in a few states. Compare to{' '}
          <code>/tmp/vcs-proto/page_03_template.html</code> (Desktop My Tasks) and{' '}
          <code>/tmp/vcs-proto/page_06_template.html</code> (Phone Project detail).
        </div>
      </header>

      <div style={{ display: 'grid', gap: 24, maxWidth: 1200 }}>
        {/* ---- Buttons ---- */}
        <Showcase title="Buttons">
          <Row>
            <Button icon="plus">Primary</Button>
            <Button variant="secondary" icon="calendar">
              Secondary
            </Button>
            <Button variant="ghost" icon="edit">
              Ghost
            </Button>
            <Button variant="danger" icon="alert">
              Danger
            </Button>
            <Button disabled>Disabled</Button>
          </Row>
          <Row>
            <Button size="lg">Large primary</Button>
            <Button size="lg" variant="secondary">
              Large secondary
            </Button>
          </Row>
        </Showcase>

        {/* ---- Tags & count badges ---- */}
        <Showcase title="Tags & count badges">
          <Row>
            <Tag tone="alert">2 days late</Tag>
            <Tag tone="alert-soft">Overdue</Tag>
            <Tag tone="alert-solid">Blocked</Tag>
            <Tag tone="warn">Today</Tag>
            <Tag tone="info">Planned</Tag>
            <Tag tone="neutral">Thu 5 Nov</Tag>
            <Tag tone="grey">Equipment</Tag>
            <Tag tone="outline">Open</Tag>
            <Tag tone="success" icon="check">
              Done
            </Tag>
          </Row>
          <Row>
            <StatusBadge status="Open" />
            <StatusBadge status="Won" />
            <StatusBadge status="Lost" />
            <CountBadge tone="blue">3</CountBadge>
            <CountBadge tone="red">12</CountBadge>
            <CountBadge tone="amber">5</CountBadge>
            <CountBadge tone="onDark">7</CountBadge>
          </Row>
        </Showcase>

        {/* ---- Money & progress ---- */}
        <Showcase title="Money & progress">
          <Row>
            <Money amount={248000} currency="THB" />
            <Money amount={2450.5} currency="EUR" decimals={2} />
            <Money amount={0} currency="USD" />
            <Money amount={310000} basis="QUO69061-R2 · net" />
          </Row>
          <Row>
            <Progress value={10} label="Enquiry" />
            <Progress value={50} label="Quoted" />
            <Progress value={80} label="Order placed" />
            <Progress value={100} label="Delivered" />
          </Row>
        </Showcase>

        {/* ---- MoneyStat (project detail header) ---- */}
        <Showcase title="MoneyStat — 3-column project header">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            <MoneyStat label="Expected" amount={1200000} basis="Forecast · weighted ฿600,000 at 50%" />
            <MoneyStat label="Quoted" amount={1180800} basis="QUO69061 Rev 1 · net, excl. VAT" />
            <MoneyStat label="Ordered" amount={0} basis="No PO yet" muted />
          </div>
        </Showcase>

        {/* ---- Section panels + task rows ---- */}
        <Showcase title="SectionPanel + TaskRow (My Tasks shape)">
          <div style={{ display: 'grid', gap: 12 }}>
            <SectionPanel title="Late" count={2} tone="alert" id="s-late">
              <TaskRow
                title="Send TDS to K. Somchai"
                context="Bangkok Glass · Dispensing system — Line 3 · In progress"
                due="2 days late"
                overdue
              />
              <TaskRow title="Confirm PO scope" context="Thai Plastic Co. · Mixing head retrofit" due="Yesterday" overdue />
            </SectionPanel>
            <SectionPanel title="Today" count={1} tone="warn" id="s-today">
              <TaskRow
                title="Call back K. Nattapon re: AD4950 trial"
                context="SCG Chemicals · AD4950 pilot"
                due="Today"
                dueTone="warn"
              />
            </SectionPanel>
            <SectionPanel title="This week" count={3} aside="Earliest first" id="s-week">
              <TaskRow
                title="Reorder AD4950 · 4 drums"
                context="Bangkok Glass · Consumable reorder"
                due="Thu 5 Nov"
                reorder
              />
              <TaskRow title="File PI from supplier" context="Thai Plastic Co. · Mixing head retrofit" due="Fri 6 Nov" />
              <TaskRow title="Draft proposal" context="New lead · Siam Cement" due="Sun 8 Nov" done />
            </SectionPanel>
          </div>
        </Showcase>

        {/* ---- ListRow (supplementary cards) ---- */}
        <Showcase title="SectionPanel + ListRow (supplementary strips)">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <SectionPanel title="Quotations awaiting client" count={2} aside="Net, excl. VAT" id="s-waiting">
              <ListRow title="QUO69061-R2" context="Bangkok Glass · Dispensing system">
                <Money amount={248000} />
                <Tag tone="alert">14 days</Tag>
              </ListRow>
              <ListRow title="QUO69052" context="Thai Plastic Co. · Mixing head retrofit">
                <Money amount={89500} />
                <Tag tone="warn">8 days</Tag>
              </ListRow>
            </SectionPanel>
            <SectionPanel title="Open projects gone quiet" count={1} aside="No activity 14+ days" id="s-quiet">
              <ListRow title="SCG Chemicals · AD4950 pilot" context="18 days quiet · 40% In progress">
                <Money amount={520000} />
              </ListRow>
            </SectionPanel>
          </div>
        </Showcase>

        {/* ---- Tabs & Timeline ---- */}
        <Showcase title="Tabs & Timeline (project detail)">
          <Tabs
            label="Project sections"
            items={[
              { label: 'Overview', active: true },
              { label: 'Quotations', count: 2 },
              { label: 'Orders', count: 0 },
              { label: 'Activity' },
              { label: 'Tasks', count: 5 },
            ]}
          />
          <div style={{ marginTop: 12 }}>
            <Timeline
              items={[
                { date: 'Wed 4 Nov', who: 'K. Somchai', icon: 'calendar', title: 'Site visit — Line 3 walk-through', detail: 'Confirmed AD4950 compatibility.' },
                { date: 'Mon 2 Nov', who: 'You', icon: 'quote', title: 'Issued QUO69061 Rev 2', detail: 'Net ฿248,000, 30-day validity.' },
                { date: 'Fri 30 Oct', who: 'System', icon: 'flag', title: 'Progress moved 30 → 50', tone: 'success' },
              ]}
            />
          </div>
        </Showcase>

        {/* ---- SearchField ---- */}
        <Showcase title="SearchField">
          <SearchField style={{ maxWidth: 340 }} />
          <SearchField size="lg" style={{ maxWidth: 420 }} placeholder="Search projects…" />
        </Showcase>

        {/* ---- NavRail (desktop) ---- */}
        <Showcase title="NavRail (desktop shell)">
          <div style={{ display: 'flex', minHeight: 420, border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ flex: '0 0 216px', display: 'flex' }}>
              <NavRail items={NAV} user={{ name: 'Jarim N.', initials: 'JN' }} brandName="VCS" />
            </div>
            <div style={{ flex: 1, background: 'var(--surface-page)', padding: 24 }}>
              <div style={{ font: 'var(--text-section-label)', color: 'var(--ink-muted)' }}>
                MAIN CONTENT AREA
              </div>
              <div style={{ marginTop: 8 }}>The NavRail is 216px wide and holds the brand, nav items, a spacer, bottom items, and the signed-in user.</div>
            </div>
          </div>
        </Showcase>

        {/* ---- Mobile shell ---- */}
        <Showcase title="Mobile shell (390 × 844)">
          <div
            style={{
              width: 390,
              height: 844,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              background: '#fff',
              border: '1px solid var(--border)',
              borderRadius: 6,
            }}
          >
            <MobileHeader title="Project" backHref="#" onNew={false} />
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 12px 96px' }}>
              <SectionPanel title="Open tasks" count={3} aside="Earliest first">
                <TaskRow title="Send TDS to K. Somchai" context="In progress" due="2 days late" overdue />
                <TaskRow title="Call back K. Nattapon" context="AD4950 pilot" due="Today" dueTone="warn" />
                <TaskRow title="Reorder AD4950 · 4 drums" context="Consumable reorder" due="Thu 5 Nov" reorder />
              </SectionPanel>
            </div>
            <MobileTabBar
              items={[
                { label: 'Tasks', icon: 'tasks', active: true, count: 3 },
                { label: 'Projects', icon: 'folder' },
                { label: 'Accounts', icon: 'phone' },
                { label: 'Meet', icon: 'calendar' },
              ]}
            />
          </div>
        </Showcase>

        {/* ---- Icons palette ---- */}
        <Showcase title="Icons">
          <Row>
            {(
              [
                'chevron',
                'back',
                'search',
                'check',
                'plus',
                'menu',
                'repeat',
                'tasks',
                'folder',
                'calendar',
                'edit',
                'x',
                'lock',
                'camera',
                'alert',
                'down',
                'minus',
                'info',
                'phone',
                'mail',
                'doc',
                'flag',
                'quote',
              ] as const
            ).map((n) => (
              <span key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name={n} size={18} />
                <span style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>{n}</span>
              </span>
            ))}
          </Row>
        </Showcase>
      </div>
    </div>
  )
}

function Showcase({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        background: 'var(--surface-card)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: 16,
      }}
    >
      <h2 style={{ font: 'var(--text-section-label)', textTransform: 'uppercase', color: 'var(--ink-muted)', margin: '0 0 12px' }}>
        {title}
      </h2>
      <div style={{ display: 'grid', gap: 12 }}>{children}</div>
    </section>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>{children}</div>
}
