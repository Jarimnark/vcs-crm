// Saved list filters (07-api §1.3): a bare visit restores them; one-visit
// keys (page, size, clear, all, new, edit) are never restored — a saved
// new=1 would reopen the dialog on every visit.
import { beforeAll, beforeEach, expect, it } from 'vitest'
import { restoreListState } from '@/lib/list-state'
import { saveListState } from '@/lib/data/settings'
import { assertDbReachable, cleanDb } from './helpers/db'
import { REP, seedBasics } from './helpers/fixtures'

beforeAll(async () => {
  await assertDbReachable()
})
beforeEach(async () => {
  await cleanDb()
  await seedBasics()
})

async function redirectOf(p: Promise<void>): Promise<string | null> {
  try {
    await p
    return null
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? ''
    if (!digest.startsWith('NEXT_REDIRECT')) throw e
    return digest.split(';')[2]
  }
}

it('restores saved filters on a bare visit, never one-visit keys', async () => {
  await saveListState(REP.userId, 'tasks', { owner: 'all', new: '1', page: '2' })
  expect(await redirectOf(restoreListState(REP.userId, 'tasks', {}, '/tasks'))).toBe('/tasks?owner=all')
  await saveListState(REP.userId, 'meetings', { new: '1' })
  expect(await redirectOf(restoreListState(REP.userId, 'meetings', {}, '/meetings'))).toBeNull()
})

it('does nothing when the address carries filters or Clear', async () => {
  await saveListState(REP.userId, 'projects', { status: 'won' })
  expect(await redirectOf(restoreListState(REP.userId, 'projects', { q: 'glass' }, '/projects'))).toBeNull()
  expect(await redirectOf(restoreListState(REP.userId, 'projects', { clear: '1' }, '/projects'))).toBeNull()
  expect(await redirectOf(restoreListState(REP.userId, 'projects', { page: '2' }, '/projects'))).toBe('/projects?status=won')
  // Opening a dialog must not be redirected away (the redirect would drop new=1).
  expect(await redirectOf(restoreListState(REP.userId, 'projects', { new: '1' }, '/projects'))).toBeNull()
})
