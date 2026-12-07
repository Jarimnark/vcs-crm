import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { DomainError, fail, ok, runAction } from '@/lib/action-result'

const schema = z.object({ title: z.string().trim().min(1, 'Give the task a title'), due: z.string() })

describe('ActionResult envelope (07-api §1.2)', () => {
  it('returns data and the toast on success', async () => {
    const r = await runAction(schema, { title: 'Call K.Somchai', due: '2026-12-08' }, async (d) => d.title, 'Task added')
    expect(r).toEqual({ ok: true, data: 'Call K.Somchai', toast: 'Task added' })
  })

  it('turns zod failures into VALIDATION with one message per field', async () => {
    const r = await runAction(schema, { title: '  ' }, async () => 'never')
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe('VALIDATION')
    expect(r.error.fields).toEqual({ title: 'Give the task a title', due: expect.any(String) })
  })

  it('turns a DomainError into its code', async () => {
    const r = await runAction(schema, { title: 'x', due: 'y' }, async () => {
      throw new DomainError('FORBIDDEN_ACTION')
    })
    expect(r).toEqual({ ok: false, error: { code: 'FORBIDDEN_ACTION', message: 'Only the owner or a manager can change this.' } })
  })

  it('passes a returned result through untouched', async () => {
    const r = await runAction(schema, { title: 'x', due: 'y' }, async () => fail('PRECONDITION', 'Add an address first'))
    expect(r).toEqual({ ok: false, error: { code: 'PRECONDITION', message: 'Add an address first' } })
  })

  it('rethrows anything that is not a DomainError', async () => {
    await expect(runAction(schema, { title: 'x', due: 'y' }, async () => { throw new Error('boom') })).rejects.toThrow('boom')
  })

  it('builds envelopes directly', () => {
    expect(ok(1)).toEqual({ ok: true, data: 1 })
  })
})
