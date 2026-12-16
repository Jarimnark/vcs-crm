// Company settings (07-api §4.8, design 3.3 "full page"): the quotation
// header block, VAT, the margin warning, quotation defaults. The next
// quotation and project numbers are read-only here: changing them risks
// duplicate numbers.
import { requireManagerOrRedirect } from '@/lib/session'
import { getCompany } from '@/lib/data/admin'
import { Backlink, EmptyState } from '@/components/vcs'
import { CompanyForm } from './company-form'

export const dynamic = 'force-dynamic'

export default async function CompanyPage() {
  await requireManagerOrRedirect()
  const company = await getCompany()
  return (
    <div className="vcs-page">
      <Backlink href="/admin">Admin</Backlink>
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Company settings</h1>
      </header>
      {company ? (
        <CompanyForm company={company} />
      ) : (
        <section className="vcs-panel">
          <EmptyState icon="info" title="No company row yet">
            Run the seed script once to create it.
          </EmptyState>
        </section>
      )}
    </div>
  )
}
