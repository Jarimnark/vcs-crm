// Unauthenticated preview of the AppShell so the smoke harness can screenshot
// the rails, phone header and tab bar without a real session.
import { AppShell, MoneyStat, SectionPanel, TaskRow } from '@/components/vcs'

export const dynamic = 'force-static'

export default function DevShellPage() {
  return (
    <AppShell user={{ name: 'Jarim Krailuk' }} isManager lateCount={3}>
      <PreviewContent />
    </AppShell>
  )
}

function PreviewContent() {
  return (
    <div className="vcs-page">
      <header>
        <h1 style={{ font: 'var(--text-page-title)', margin: 0 }}>Project detail — preview</h1>
        <div style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
          Shell preview: full rail ≥ 1024 px, compact rail 600–1023 px, header + tab bar below 600 px.
        </div>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
        <MoneyStat label="Expected" amount={1200000} basis="Forecast · weighted ฿600,000 at 50%" />
        <MoneyStat label="Quoted" amount={1180800} basis="QUO69061 Rev 1 · net, excl. VAT" />
        <MoneyStat label="Ordered" amount={0} basis="No PO yet" muted />
      </div>

      <SectionPanel title="Late" count={2} tone="alert" id="pv-late">
        <TaskRow
          title="Send TDS to K. Somchai"
          context="Bangkok Glass · Dispensing system — Line 3 · In progress"
          due="2 days late"
          overdue
        />
        <TaskRow title="Confirm PO scope" context="Thai Plastic Co. · Mixing head retrofit" due="Yesterday" overdue />
      </SectionPanel>

      <SectionPanel title="Today" count={1} tone="warn" id="pv-today">
        <TaskRow
          title="Call back K. Nattapon re: AD4950 trial"
          context="SCG Chemicals · AD4950 pilot"
          due="Today"
          dueTone="warn"
        />
      </SectionPanel>

      <SectionPanel title="This week" count={2} aside="Earliest first" id="pv-week">
        <TaskRow title="Reorder AD4950 · 4 drums" context="Consumable reorder" due="Thu 5 Nov" reorder />
        <TaskRow title="Draft proposal" context="Siam Cement · new lead" due="Sun 8 Nov" done />
      </SectionPanel>
    </div>
  )
}
