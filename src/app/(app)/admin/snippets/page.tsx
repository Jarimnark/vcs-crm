// Note snippets (07-api §4.8, design 3.3 "wide dialog"): reusable
// paragraphs the quotation builder offers. Add, edit, retire (never delete).
import { requireManagerOrRedirect } from '@/lib/session'
import { listNoteSnippets } from '@/lib/data/admin'
import { Backlink } from '@/components/vcs'
import { SnippetsList } from './snippets-list'

export const dynamic = 'force-dynamic'

export default async function SnippetsPage() {
  await requireManagerOrRedirect()
  const snippets = await listNoteSnippets()
  return (
    <div className="vcs-page">
      <Backlink href="/admin">Admin</Backlink>
      <SnippetsList snippets={snippets} />
    </div>
  )
}
