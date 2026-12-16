'use server'

// The search dialog (desktop and tablet) asks here as you type; the phone
// uses the /search page. Same query either way (07-api §3.7).
import { z } from 'zod'
import { requireSession } from '@/lib/session'
import { globalSearch, type SearchResult } from '@/lib/data/search'

export async function searchAction(q: unknown): Promise<SearchResult> {
  await requireSession()
  const parsed = z.string().max(100).safeParse(q)
  return globalSearch({ q: parsed.success ? parsed.data : '' })
}
