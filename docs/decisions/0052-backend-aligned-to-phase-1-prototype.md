# ADR-0052: Backend aligned to the Phase 1 prototype — data model v1.2 and the server API

- Status: Accepted 2026-12-03 — amended by [ADR-0053](0053-owner-answers-visibility-edit-rights-scope.md) (meeting visit type kept, account optional; P1/P2 resolved)
- Date: 2026-11-22
- Related: ADR-0006, ADR-0046, ADR-0017, ADR-0028, ADR-0030, ADR-0031, ADR-0039, ADR-0040, ADR-0042, ADR-0051

## Context

The clickable Phase 1 prototype covers every flow on phone and desktop (ADR-0051). A review of the data model (v1.1) and the build plan against it found:

- columns the screens need that the schema lacks;
- one contradiction inside the schema: quotation numbers are "allocated at issue", yet `quotation_no` was NOT NULL;
- rules the UI relies on but nothing enforces;
- no document describing the server API at all.

## Decision

1. **Data model v1.2** (`docs/02-data-model.md` §0 lists every change):
   - **Account:** `province` and `map_url` added; the address is required before a quotation can be issued.
   - **Project:** `description` added.
   - **Quotation:** `quotation_no` and `quotation_date` stay empty until issue; only one draft per project or revision.
   - **Task:** `due_date` is required, and `completed_date` is set if and only if the task is done.
   - **Task account check:** a composite foreign key `(project_id, account_id)`, so a task's account always matches its project's account.
   - **Follow-ups:** at most one open auto follow-up per project; Won + consumable must carry a follow-up interval.
   - **Meeting:** `mode` dropped, `owner_user_id` added, account required.
   - **New table `user_setting`:** each person's remembered list filters.
   - **Company:** `margin_warn_pct` added (default 15).
   - **Search and filters:** trigram (fuzzy-match) indexes on the searched fields.
2. **Server API documented** in `docs/07-api.md`:
   - **Shape:** Data Access Layer queries for reads, Server Actions for writes, Route Handlers only where ADR-0042 requires them. Still no separate REST layer.
   - **Common contracts:** one result shape for every action, error codes, paging, filters kept in the URL, undo done as an inverse action, and stale-write protection on every update.
3. **Two DTOs for a quotation** (DTO = the data object a screen receives): a client view with no cost and a builder view with cost. They are separate builders, not one filtered object, and a leak test covers phone DTOs and PDFs.
4. **Expense visibility extends to the Meetings list.** The per-row amount and the "With expense" filter go through the expenses data module with the viewer's scope.

## Pending (defaults applied until answered)

| # | Question | Default |
|---|---|---|
| P1 | Meeting list: a salesperson sees only their own meetings. Is that a permission (which partly supersedes ADR-0006) or just a default filter? | Permission, as approved in the prototype |
| P2 | Edit rights limited to the owner or a manager: meetings only, or also tasks, projects and accounts? | Meetings only |

B3 (discount) and B4 (revision numbering) were already answered by the client in [ADR-0046](0046-client-answers-quotation-and-project-model.md): discount is entered as an amount or a percent, and the first issue is revision 1 with no suffix, then `-R2`. The prototype's "Disc %"-only input and "Rev 0" label follow ADR-0046, not the reverse. v1.2 also records `project.won_amount` and the free-text `lost_reason`, which the code already has.

## Consequences

- The initial migration declares 20 tables and enables `pg_trgm` (the trigram search extension).
- Every screen's reads and writes are listed in one place. A screen that needs something new changes `07-api.md` first.
- When P1 is answered, ADR-0006 gets a superseding note covering meetings.
