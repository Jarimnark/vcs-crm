# VCS CRM — User Flows

| | |
|---|---|
| **Status** | v2.0 — principles and flow rules only. **Look and layout live in [`design-system.html`](design-system.html)**; the original screens are in [`prototype/`](prototype/) |
| **Last updated** | 2026-12-03 |
| **Reads from** | [Product concept](00-product-concept.md), [decision log](decisions/README.md) |
| **Read with** | [`07-api.md`](07-api.md) for the exact reads and writes behind each flow |

> v1.x of this file had ASCII wireframes drawn before the prototype existed. They disagreed with the prototype, so they were removed on 2026-12-03 (git history keeps them). This file now holds **why** each flow works the way it does. **What it looks like** is the [design system](design-system.html) and the [prototype](prototype/). **What it calls** is the API doc.

> Terminology: **Project**, not Opportunity. Progress is a **percentage** shown with its stage label ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md) §7); Status is **Open / Won / Lost**, set by hand ([ADR-0028](decisions/0028-progress-and-status-are-independent.md), [ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md)).

---

## 1. Design principles

The tie-breakers for every screen decision.

1. **Three fields to create anything.** Every create form has at most three required fields. The client's story: *create a project from a phone call with only a company name and contact number.* A form that demands completeness gets abandoned.
2. **Desktop composes, phone captures.** Responsive web, desktop-first, phone usable; no native app, no offline ([ADR-0038](decisions/0038-responsive-web-desktop-first.md)). Quotation building and reports are desktop work. Logging a meeting, ticking a task and checking what is due are phone work, and must survive one hand, bright sun and a poor connection.
3. **Never block on missing data.** A missing account is created inline. An unseen item is typed as free text ([ADR-0032](decisions/0032-product-master-deferred-to-phase-2.md)).
4. **Margin is visible internally, never printed.** Cost and margin show live in the builder and are structurally absent from the PDF and from every phone screen ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)).
5. **Confirm only what is irreversible.** Issue, void and lost get a confirmation. Everything reversible gets **Undo** instead.
6. **Every amount states its currency, and which money figure it is** (expected / quoted / ordered, [ADR-0030](decisions/0030-order-record-per-po.md)). An unlabelled number is a defect.
7. **Show edit controls only to people who may edit** (owner or manager, [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)). Everyone can still see the record.

## 2. Navigation

My Tasks (landing) · Projects · Meetings · Accounts · Reports · Admin (managers). Global search and quick create (`+`: Project · Quotation · Task · Meeting · Order · Document).

**Search** covers accounts, people (name, phone), projects (name, `PRJ-` number), quotation numbers, item codes and document file names. Someone holding a printed `QUO69054` must be able to type it and land on the record.

## 3. Flow rules

### A — My Tasks (landing page, daily, phone + desktop)

- Landing page because tasks can exist **without a project**; a per-project hunt would hide them.
- Sections: **Late · Today · This week** (Mon–Sun, Asia/Bangkok), then *Quotations awaiting client* (issued, oldest first; red after 7 days) and *Open projects gone quiet* (open, no activity for 14+ days).
- Auto-generated reorder follow-ups are marked so they read differently from chosen tasks. Paused ones are hidden.
- **Won consumables are never "gone quiet"**: they never close, so they would look neglected forever ([ADR-0029](decisions/0029-project-types-and-repeat-orders.md)).
- Empty sections disappear. Defaults to **Mine**; anyone can switch to Everyone.

### B — Create a project from a phone call (< 60 s)

- **Required: account (pick or type a new name), project name, type.** Nothing else.
- Silent defaults: owner = me, progress 10, status Open, currency = account default or THB, `project_no` allocated.
- Inline account takes a name only. Address and tax ID are added when needed: the address is **required before the first quotation is issued**.

### C — Build and issue a quotation (desktop, < 10 min, the centrepiece)

- A quotation always belongs to a project; the builder can create the project inline.
- Header defaults come from the account and are **snapshotted at issue**, so editing the account later never changes a sent document.
- **Autocomplete** from previously typed lines (recency, then frequency) fills code, name, unit, last price and last cost as editable defaults. It is the only defence against typos in customer-facing codes.
- Components (un-priced kit list) and a per-line image are optional.
- Cost currency and **one FX rate per quotation** ([ADR-0040](decisions/0040-fx-rate-at-quotation-level.md)). Issue is blocked if the currencies differ and no rate is set.
- Discount is entered as amount **or** percent; the other is derived (B3).
- Margin updates live and turns amber below `margin_warn_pct` (warn, never block).
- Long validity, delivery or payment text prints "See below" automatically and moves to the terms block. Standard T&C go on page 2.
- **Preview renders the real PDF through the real renderer**, never an HTML approximation.
- **Issue is the one confirmation**: assigns `QUO#####`, freezes snapshot, rates and totals, files the PDF to the project as a document, updates `quoted_value`, then **offers** progress → 50 (never silently).
- The engineer downloads the PDF and emails it themselves. No sending from the system.

### D — Revise a quotation

- Issued quotations are never edited. **Revise** creates (or reopens) one draft copy: `QUO69054-R2`.
- Issuing R2 marks R1 superseded. Both PDFs stay on the project; only the latest issued drives the forecast.

### E — The reorder loop (revenue-protecting)

- When a **consumable** project is set Won, the form asks for the follow-up interval on the spot (5–365 days).
- One open auto follow-up per project. Completing it schedules the next one interval ahead.
- Logging a PO (PO number, amount, date, optional source quotation) **moves** the open follow-up to `po_date + interval`; voiding the PO recomputes it.
- **Pause** is a first-class action, not deletion: dormant accounts wake up.

### F — Move and close a project

- Progress (10–100 steps, can go backwards) and Status (Open / Won / Lost) are **separate controls**.
- Won asks for the won amount, plus the interval when consumable, and moves progress to 100 (PO received) unless another step is chosen in the same dialog (decided 2026-12-08). Lost asks for a **reason (free text, required)**, competitor and note, and **does not touch progress**: the frozen value is the lost-at-stage data.
- Every change writes a `project_history` row.

### G — Log a meeting (phone-first)

- Links to an **account, several projects, both or neither** (a relationship visit has no project).
- Visit type from the managed list, date, start and duration (0.5 h steps), location, internal and external attendees, agenda, outcome, status.
- Phone submits are idempotent: a dropped connection must not create two meetings.
- Hours are counted **once per meeting**, per account and per user, never per project.
- Planned meetings whose date has passed show **Not updated** until closed out.
- No expense step in Phase 1 ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)).

### H — File a document

- From a project or an account: drop several files, set type and issue date. Types come from the Admin-managed list.
- **File to:** an account (always) and, optionally, one of its projects. From a project both are filled; from an account the project is left empty for papers that belong to the customer, not a deal (registration, VAT certificate, NDA) ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md)).
- The account page lists every document of the account, its projects' included; the project page lists only its own.
- Quotation PDFs are never uploaded by hand; they file themselves at issue.

### I–K — Account 360, person view, reports

- **Account 360:** every project, person, meeting, task, document and order for one account, plus "last visit".
- **Person view:** every meeting and task involving one contact.
- **Reports:** pipeline weighted by progress · win/loss with lost-at-stage · margin per project and line · activity and meeting hours per user · follow-up compliance · spare-part revenue traced to its equipment. Fixed reports, filters and CSV export ([ADR-0008](decisions/0008-fixed-reports-over-report-builder.md)). Who sees what (R1, decided 2026-12-08): every report opens on Mine and anyone may switch to Everyone; **Margin** (it shows cost) is limited to managers and the project owner, on desktop only. Not on phone: CSV and Margin.

## 4. Decided flow questions

F1–F8 (currency change after lines exist, editing issued quotations, margin threshold, two live quotations, …) are decided. The rules are in [`05-open-items.md`](05-open-items.md) §2.
