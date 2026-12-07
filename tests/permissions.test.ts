import { describe, expect, it } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import { projects, tasks } from '@/db/schema'
import {
  canEditAccount,
  canEditDocument,
  canEditMeeting,
  canEditOrder,
  canEditProject,
  canEditQuotation,
  canEditTask,
  editableBy,
  type Actor,
} from '@/lib/permissions'

const rep: Actor = { userId: 'u-rep', role: 'sales_engineer' }
const other: Actor = { userId: 'u-other', role: 'sales_engineer' }
const manager: Actor = { userId: 'u-mgr', role: 'sales_manager' }
const ceo: Actor = { userId: 'u-ceo', role: 'ceo' }
const finance: Actor = { userId: 'u-fin', role: 'finance' }

describe('edit rights (ADR-0053, 07-api §2)', () => {
  it('lets anyone edit accounts and people', () => {
    expect(canEditAccount()).toBe(true)
  })

  it('limits a project to its owner and managers', () => {
    const p = { ownerUserId: 'u-rep' }
    expect(canEditProject(rep, p)).toBe(true)
    expect(canEditProject(other, p)).toBe(false)
    expect(canEditProject(finance, p)).toBe(false)
    expect(canEditProject(manager, p)).toBe(true)
    expect(canEditProject(ceo, p)).toBe(true)
  })

  it('lets the assignee or the creator edit a task', () => {
    const t = { assigneeUserId: 'u-rep', createdById: 'u-mgr' }
    expect(canEditTask(rep, t)).toBe(true)
    expect(canEditTask({ userId: 'u-mgr', role: 'sales_engineer' }, t)).toBe(true)
    expect(canEditTask(other, t)).toBe(false)
  })

  it('limits a meeting to its owner', () => {
    expect(canEditMeeting(rep, { ownerUserId: 'u-rep' })).toBe(true)
    expect(canEditMeeting(other, { ownerUserId: 'u-rep' })).toBe(false)
  })

  it('lets the project owner or the salesperson edit a quotation', () => {
    const q = { projectOwnerUserId: 'u-rep', salespersonUserId: 'u-other' }
    expect(canEditQuotation(rep, q)).toBe(true)
    expect(canEditQuotation(other, q)).toBe(true)
    expect(canEditQuotation(finance, q)).toBe(false)
  })

  it('lets the project owner or the logger edit an order', () => {
    const o = { projectOwnerUserId: 'u-rep', createdById: 'u-other' }
    expect(canEditOrder(other, o)).toBe(true)
    expect(canEditOrder(finance, o)).toBe(false)
  })

  it('treats account-only documents as the uploader’s (ADR-0056)', () => {
    const onProject = { projectId: 7, projectOwnerUserId: 'u-rep', createdById: 'u-other' }
    const onAccount = { projectId: null, projectOwnerUserId: null, createdById: 'u-other' }
    expect(canEditDocument(rep, onProject)).toBe(true)
    expect(canEditDocument(rep, onAccount)).toBe(false)
    expect(canEditDocument(other, onAccount)).toBe(true)
    expect(canEditDocument(manager, onAccount)).toBe(true)
  })
})

describe('editableBy WHERE fragment', () => {
  const dialect = new PgDialect()
  const render = (q: Parameters<PgDialect['sqlToQuery']>[0]) => dialect.sqlToQuery(q)

  it('is always true for a manager', () => {
    expect(render(editableBy(manager, projects.ownerUserId)).sql).toBe('true')
  })

  it('matches any of the given columns for everyone else', () => {
    const q = render(editableBy(rep, tasks.assigneeUserId, tasks.createdById))
    expect(q.sql).toBe('("task"."assignee_user_id" = $1 or "task"."created_by_id" = $2)')
    expect(q.params).toEqual(['u-rep', 'u-rep'])
  })

  it('is false when no column is given', () => {
    expect(render(editableBy(rep)).sql).toBe('false')
  })
})
