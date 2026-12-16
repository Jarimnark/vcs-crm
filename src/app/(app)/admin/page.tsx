// Admin (07-api §4.8): managers only. Users, picklists, note snippets,
// company settings and the audit log, each on its own page.
import { isManager, requireSessionOrRedirect } from '@/lib/session'
import { EmptyState, ListRow } from '@/components/vcs'

export const dynamic = 'force-dynamic'

const SECTIONS = [
  { href: '/admin/users', title: 'Users', about: 'Add people, change roles, reset passwords, deactivate' },
  { href: '/admin/picklists', title: 'Picklists', about: 'Task and visit types, document types, units, Incoterms, countries, lead sources' },
  { href: '/admin/snippets', title: 'Note snippets', about: 'Reusable paragraphs for quotations: lead times, regulatory notes, terms' },
  { href: '/admin/company', title: 'Company settings', about: 'The quotation header, VAT, margin warning; next numbers' },
  { href: '/admin/audit', title: 'Audit log', about: 'Who changed what, and when' },
]

export default async function AdminPage() {
  const session = await requireSessionOrRedirect()
  return (
    <div className="vcs-page">
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Admin</h1>
      </header>
      <section className="vcs-panel">
        {isManager(session) ? (
          SECTIONS.map((s) => <ListRow key={s.href} title={s.title} href={s.href} context={s.about} />)
        ) : (
          <EmptyState icon="lock" title="Admin is for managers">
            Ask a sales manager or the CEO to change users, picklists, snippets or company settings.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
