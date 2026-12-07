# ADR-0056: Documents file to an account, and optionally to one of its projects

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** KK
- **Phase:** Domain model / UI
- **Amends:** [ADR-0053](0053-owner-answers-visibility-edit-rights-scope.md) F7 ("Documents attach to projects") and the `document` table in [`02-data-model.md`](../02-data-model.md) §9. [ADR-0013](0013-documents-are-collected-not-authored.md) (documents are collected files with metadata) stands.

## Context

Until now every document required a project (`document.project_id NOT NULL`; 07-api §7 "Does the phone ever need to create a document without a project? No"). An account reached its documents only through its projects.

On 2026-12-08 KK asked for documents filed **directly to an account**. Some papers belong to the customer, not to a deal: company registration, VAT certificate (ภ.พ.20), NDA, vendor registration form, credit application, a price agreement that covers several projects.

## Decision

1. **Every document belongs to an account; a project is optional.**
   - `document.account_id` FK → account, **NOT NULL**, PROTECT.
   - `document.project_id` becomes **nullable**.
   - When a project is set, `account_id` is that project's account. The server sets it from the project; it is never taken from the client. A mismatch is refused (`VALIDATION`).
2. **Where they show:**
   - **Account page, Documents tab:** every document of the account, its projects' included, with a Project column ("—" for account-only ones). Filter: All · Account only · per project.
   - **Project page, Documents tab:** only that project's documents, as before.
3. **Filing:**
   - The Upload dialog gets a **File to** block: Account (required) and Project (optional, "None, account only").
   - From a project page both are filled in.
   - From an account page the account is filled and the project is empty.
   - From the `+` menu nothing is filled.
   - `fileDocuments({ accountId*, projectId?, uploadIds*, typeCode*, issueDate })`.
4. **Edit rights:**
   - Project documents keep the project rule: project owner or the uploader.
   - Account-only documents follow the account rule (anyone may file), but only the **uploader or a manager** may change or remove one.
   - Every change lands in `audit_log`.
5. **Quotation PDFs** always carry both: the quotation's project and that project's account.
6. **Search:** a document hit opens its project's Documents tab, or the account's when it has no project.
7. **Document types** get account-level entries in the starting list: Company registration, VAT certificate, NDA, Vendor registration, Credit application, Price agreement. They stay Admin-managed (M1.18).

## Consequences

- **Migration:** add `account_id`; backfill it from `project.account_id`; then set NOT NULL; drop NOT NULL on `project_id`. Add the index `(account_id, doc_type_id, issue_date DESC)`. There is no production data yet, so this is cheap now.
- **Project moves to another account:** not a Phase 1 action. If it is ever added, it must move the project's documents' `account_id` in the same transaction.
- **Account delete** is blocked while documents exist (PROTECT), the same as for projects.
- `getAccount` returns `documents[]` (not paged, like the project's), with `projectId?` and `projectName?` on each row.
