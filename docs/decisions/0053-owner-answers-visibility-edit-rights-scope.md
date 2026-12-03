# ADR-0053: Owner answers — visibility, edit rights, project number, audit log, expenses out

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** KK
- **Phase:** Product / Domain model / Security
- **Resolves:** P1, P2 ([`07-api.md`](../07-api.md) §7), N2, N3, N4, N5, N6, N7, N9, N10, N11, N12, F1–F8 ([`01-user-flows.md`](../01-user-flows.md))
- **Amends:** [ADR-0006](0006-single-tenant-flat-permissions.md) (edit rights), [ADR-0052](0052-backend-aligned-to-phase-1-prototype.md) (meeting fields), [ADR-0027](0027-adopt-client-phase-1-specification.md) (clean start)
- **Supersedes:** [ADR-0039](0039-minimal-expense-capture-reinstated.md) (expense capture back to Phase 2, as [ADR-0033](0033-expenses-deferred-to-phase-2.md) had it)

## Context

The docs carried open questions in five places. A review on 2026-12-03 found them out of sync, and KK answered them in one pass.

## Decision

### 1. Visibility and edit rights (N2, P1, P2)

**Everyone sees everything; editing is restricted.**

| Record | Who can see it | Who can edit it |
|---|---|---|
| Account, person | Everyone | **Everyone**. Every change is written to the audit log (§4) |
| Project | Everyone | Project owner + managers |
| Task | Everyone | Assignee, creator + managers |
| Meeting | Everyone | Meeting owner + managers |
| Quotation | Everyone (client view; cost only in the builder view) | Project owner, quotation salesperson + managers |
| Order (PO), document | Everyone | Project owner, creator + managers |

- "Manager" = `role IN ('sales_manager', 'ceo')`. Managers see and edit everything, and can **reassign a project's owner**.
- Lists (My Tasks, Projects, Meetings) **default to "Mine"** for a salesperson; anyone can widen the filter to Everyone. This is a default, not a permission. It replaces P1's "salesperson sees only their own meetings".
- **Reports:** a salesperson sees their own numbers; managers see everyone's. *Which reports each role gets is still open (R1).*
- The cost-in-the-builder-only rule ([ADR-0031](0031-quotation-template-and-numbering.md), [ADR-0052](0052-backend-aligned-to-phase-1-prototype.md) §3) is unchanged.

### 2. Meetings and tasks link freely (N3, ADR-0052 d)

- A meeting or task may link to **a project, an account, both, or neither**. `meeting.account_id` becomes nullable again.
- Meetings **keep a visit type** (client site / office / online / phone / …). It is a **picklist** (`kind = visit_type`) that managers maintain in Admin, not a fixed enum. ADR-0052's "mode dropped" is reversed.
- Meeting hours count **once per meeting**, reported per account and per user, never divided across linked projects.

### 3. Tasks can be assigned to colleagues (N4)

The task form has an assignee picker (any active user). The default is the caller.

### 4. Audit log (N10)

A generic `audit_log` table records **who changed or deleted what**: insert, update and delete on accounts, people, projects, quotations, tasks, meetings, orders, documents, picklists, company settings and users. It is written by the data layer in the same transaction as the change. `project_history` stays as it is, because reports read it. Kept lean: changed columns only, no full-row copies, nothing on read.

### 5. Project reference number (N7)

Each project gets its own number with a **yearly sequence**: `PRJ-2026-0001`, and the counter resets on 1 January. It is shown in the app and found by search. **It is not printed on the quotation.**

### 6. Smaller answers

| # | Answer |
|---|---|
| N5 | **No email sending in Phase 1.** Reminders are in-app only. **Managers reset passwords** from Admin, so password reset needs no email |
| N6 | Document types are a picklist the client maintains in Admin. We seed a starting list |
| N9 | VCS has a **large existing dataset**. It will be cleaned and imported **later**, as its own piece of work. This reverses the "clean start" assumption |
| N11 | **Expense capture is removed from Phase 1**, including the code, table and tests. Back to Phase 2 |
| N12 | Closed. No expenses means no receipt retention |
| F1–F8 | The suggested defaults in `01-user-flows.md` §12 are accepted (listed in [`05-open-items.md`](../05-open-items.md)) |

### 7. Recorded late: progress labels are shown

During review round 1 (2026-08-22) KK asked for the progress stepper to **show the stage labels** next to each percentage (Lead received, Inquiry captured, … PO received). That overrides [ADR-0046](0046-client-answers-quotation-and-project-model.md) B8 ("no labels"). It was logged in the status file and never got an ADR, so it is recorded here. The `progressLabel` fields in `07-api.md` follow it.

### Still open

| # | Question |
|---|---|
| N8 | Budget ceiling. Discuss later |
| R1 | Which reports each role gets |

## Consequences

- `02-data-model.md` v1.3: `project.project_no` yearly sequence, `company.project_number_*` counters, `meeting.visit_type_id`, `meeting.account_id` nullable, new `audit_log`, the `expense` table removed. Still 20 tables.
- `07-api.md` v1.1: one permission table (§2), "Mine" default filters, assignee picker, manager password reset, no expense actions or filters.
- **Code work queued:** remove `src/app/(app)/expenses`, `lib/data/expenses.ts`, the `expense` table (migration), `tests/expense-scoping.test.ts` and the meeting form's expense step. Then add `audit_log`, `project_no`, visit type, and the edit checks.
- The only enforced permission rule left in the system is **edit rights**. Read access is flat again.
