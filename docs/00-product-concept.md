# VCS CRM — Product Concept

| | |
|---|---|
| **Product** | VCS CRM (working name) |
| **Type** | Internal web application |
| **Owner** | KK |
| **Status** | v1.1 — client Phase 1 specification + answers through [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md) |
| **Last updated** | 2026-12-03 |
| **Source of truth** | `user-story/` (client, 2026-08-10) + [decision log](decisions/README.md) |

> **Read this first.** This document was rewritten on 2026-08-11 against a client specification that supersedes much of the earlier design. [ADR-0027](decisions/0027-adopt-client-phase-1-specification.md) records what changed and why. The most important correction: **VCS distributes adhesives** — plus the equipment that dispenses and cures them, its spare parts, and the services around them. Earlier drafts described "industrial and engineering equipment", which was an incomplete read of the original brief.

> **Terminology.** What a generic CRM calls an *Opportunity*, VCS calls a **Project**. `Project` is the entity name and the UI label throughout.

---

## 1. Why this exists

VCS sells adhesives — DELO products — into industrial customers, together with the dispensing and curing equipment, the spare parts for that equipment, and the services around it. The work is done by a team of about **five sales engineers**: half salesperson, half technical specialist. They qualify inquiries, request specifications from suppliers, price offers that combine imported goods with local service, build quotations, and then keep customers reordering.

None of it is in a system today. Deals live in email, in spreadsheets on individual laptops, and in people's heads. Five problems recur:

1. **Every quotation is rebuilt by hand.** Product codes, component lists, terms, and the standard import-permission paragraph are retyped or copy-pasted from old files. Slow, and where errors enter a customer-facing document.
2. **Reorders depend on memory.** Adhesive is consumed and rebought. Nobody is systematically tracking when each account is due to order again, so the reorder happens when the customer remembers — or when a competitor calls.
3. **No shared picture of the pipeline.** "What are we likely to close this quarter" requires asking each engineer individually.
4. **Margin is invisible.** Cost sits in supplier emails, price in the quotation file. Nobody can answer what a deal or an account actually earned.
5. **Documents scatter.** A TDS, an MOQ confirmation, a PO — findable only by whoever filed it.

The CRM's job is to make the engineers' existing work produce structured data as a by-product, so reporting becomes free rather than a tax ([ADR-0001](decisions/0001-build-for-the-sales-engineer-first.md)).

## 2. Vision

> **One place where a VCS sales engineer builds a quotation, tracks a project, and gets told when an account is due to reorder — and where the cost and price they enter once become the margin the business can finally see.**

The bet: if the tool is faster than the spreadsheet for the engineer's own daily work, adoption is voluntary and the reporting comes for free. Build the management dashboard first and data entry becomes overhead, and the data rots.

**The rule that follows:** every field an engineer is asked to fill must earn its place by helping the engineer. Two features carry the product against that test — **quotation generation** (it saves an hour of work per quote) and **reorder follow-up** (it protects revenue they would otherwise lose).

## 3. Who it is for

**~5 users. Standalone system, no ERP integration.**

### Primary — Sales Engineer

- Carries a mix of consumable, equipment, part, and service projects at once.
- Out of the office regularly: customer visits, technical discussions, occasional commissioning.
- Technical and Excel-comfortable. Impatient with software that requires many clicks.
- **Pain:** "Every quotation is half an hour of copy-paste, and I only find out an account stopped ordering when someone asks."
- **Success:** builds a quotation in ten minutes, opens the app and sees exactly what is due today.

### Secondary — Sales Manager

- Runs the team. Needs pipeline position, win/loss reasons, and follow-up compliance.
- Also maintains company settings, picklists, and reusable note snippets.
- **Success:** the pipeline is current without asking anyone.

### Later — CEO / Finance

`User.role` includes `ceo` and `finance`. In Phase 1 roles decide **edit rights only**: everyone reads everything, managers edit everything, others edit what they own ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)). Management reporting arrives once the data is genuinely maintained ([ADR-0003](decisions/0003-phase-boundaries.md)).

### Not users

Customers (no portal), suppliers (supplier-side relationships are Phase 2), accounting (no ERP exists — [ADR-0018](decisions/0018-no-erp-invoice-boundary.md)).

## 4. The project model

The structural core of the system, and the part most different from a conventional CRM.

### 4.1 Two independent fields

| Field | Purpose | Values |
|---|---|---|
| **Progress %** | How far the project has advanced | 10, 20 … 100 — fixed steps |
| **Status** | Whether the project is still live | Open / Won / Lost |

Progress alone cannot distinguish "lost during negotiation" from "still negotiating" — both sit at 70%. **Status carries the outcome; progress carries the position.** Together they answer the most actionable question in win/loss analysis: *what stage do we lose deals at?* ([ADR-0028](decisions/0028-progress-and-status-are-independent.md))

The progress stepper shows these labels beside each percentage (KK, review round 1; recorded in [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md) §7, overriding ADR-0046 B8).

| % | Meaning |
|---|---|
| 10 | Lead received |
| 20 | Inquiry captured |
| 30 | Spec review — internal review, supplier request sent |
| 40 | Proposal / spec confirmed |
| 50 | Quoted — issued to client |
| 60 | Client reviewing |
| 70 | Negotiation |
| 80 | Final terms agreed — verbal commitment, PO pending |
| 90 | Consumable: **Won**. Others: PO imminent |
| 100 | Consumable: **repeat ordering established**. Others: **PO received** |

**Progress may move backwards** — re-quoting drops 70 → 50. Normal, not an error, and logged. Progress **freezes** when a project is lost; that frozen value *is* the lost-at-stage data. Every change writes a `ProjectHistory` row.

### 4.2 Four types, different rhythms

| Type | Endpoint | Special handling |
|---|---|---|
| **Consumable** | 90 Won → 100 repeat established | Recurring follow-up tasks |
| **Equipment** | 100 PO received | — |
| **Part** | 100 PO received | Optional link to the originating equipment project |
| **Service** | 100 PO received | Withholding tax note on quotations |

### 4.3 Consumable projects continue across reorders

**A reorder does not create a new project.** For a consumable, the first order is not the goal — the ordering relationship is ([ADR-0029](decisions/0029-project-types-and-repeat-orders.md)).

When a consumable project is won, it changes mode from *winning the account* to *keeping it ordering*:

- The engineer sets a **follow-up interval in days** (e.g. 45).
- The system generates a follow-up task at that interval.
- **Completing one schedules the next**, one interval ahead.
- The interval counts from the **most recent order date**, so a customer who reorders early resets the clock naturally.
- The engineer can pause or stop recurrence when an account goes dormant.

### 4.4 Three money figures, three purposes

Never added together, never substituted ([ADR-0030](decisions/0030-order-record-per-po.md)):

| Figure | Source | Purpose |
|---|---|---|
| `expected_amount` | Engineer types it | Forecast — weighted by progress |
| `quoted_value` | Derived: latest issued quotation total | Better forecast once a quotation exists |
| **Orders** | One record per PO | **Actual revenue** |

Pipeline value = `Σ (COALESCE(quoted_value, expected_amount) × progress ÷ 100)` over projects with `status = Open`.

## 5. Scope

### In Phase 1

**Accounts & people** — Account with **multi-select types** (client / supplier / manufacturer / service provider / logistics) — a company plays as many roles as it plays ([ADR-0034](decisions/0034-principal-folded-into-account-types.md)). People with position, channel, and decision role.

**Projects** — **own reference number** (`PRJ-2569-0001`, Buddhist-era year, yearly sequence, not printed on quotations), type, progress, status, lost reason, expected and won amount, currency, expected close date, owner, lead source, follow-up interval, optional parent equipment project, full change history.

**Quotation** — the centrepiece ([ADR-0012](decisions/0012-quotation-is-phase-1-core.md)):
- Manually typed line items with **autocomplete from previously entered items** — no product master ([ADR-0032](decisions/0032-product-master-deferred-to-phase-2.md))
- **Unit cost captured alongside selling price**, so margin is reportable now and retroactively
- Optional **component list** per line (the un-priced kit breakdown) and an optional **per-line image**
- Terms on the header: currency, Incoterm, payment term, lead time (a paragraph, not a number), country of origin
- **VAT 7%, toggleable** for export and zero-rated sales ([ADR-0021](decisions/0021-quotation-tax-treatment.md))
- **Multi-page PDF** — repeating headers, non-splitting rows, `Page x/y` ([ADR-0031](decisions/0031-quotation-template-and-numbering.md))
- Revisions supersede, keeping full history
- **Exported PDF files itself back to the project automatically**

**Orders** — one per PO: number, date, amount, source quotation, fulfilment status.

**Tasks** — type, due date, **assignee (any colleague)**, optional project and/or account (or nothing), auto-generated flag, recurrence chain.

**Meetings** — **visit type** (a list managers maintain), agenda, outcome, duration in hours, internal and external attendees. Links to an account, several projects, both or **neither**.

**Documents** — uploaded files by type, versioned. Quotations file themselves ([ADR-0013](decisions/0013-documents-are-collected-not-authored.md)).

**Note snippets** — reusable text such as the Hazardous Substances Control Bureau import-permission paragraph.

**Audit log** — who changed or deleted what, on every main record. Managers can read it ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)).

**Reports** — pipeline weighted by progress; win/loss including **lost-at-stage**; margin per project and per line; activity volume per user; follow-up compliance; spare-part revenue traced to its equipment ([ADR-0008](decisions/0008-fixed-reports-over-report-builder.md)).

### Not in Phase 1

| Excluded | Why / where |
|---|---|
| Product master | Phase 2, designed from accumulated line data ([ADR-0032](decisions/0032-product-master-deferred-to-phase-2.md)) |
| Packing / freight calculation | Client-excluded |
| Read restrictions | Everyone sees everything; only **edit** is restricted ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)) |
| **Expenses** (capture and approval) | Phase 2 ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)) |
| Import of VCS's existing data | **Later, separate work.** The dataset is large and must be cleaned first ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)) |
| Invoicing | The CRM never issues one ([ADR-0018](decisions/0018-no-erp-invoice-boundary.md)) |
| Email sending | Engineer downloads the PDF and emails it. Reminders are in-app; managers reset passwords |
| Supplier-side relationships | Phase 2 |
| Offline capability | Disproportionately expensive |

### Phase 2 (indicative)

Product master and pricing engine · packing and freight · supplier relationships and purchase terms · **expense capture, approval and reimbursement, cost-of-sales reporting** · data import · manufacturer-level reporting.

## 6. Product shape

1. **My Tasks** — the landing page. Everything assigned to the current user, whatever it attaches to. Project-less tasks would otherwise be invisible ([ADR-0027](decisions/0027-adopt-client-phase-1-specification.md)).
2. **Projects** — list and board, filtered by type, progress, status, owner.
3. **Project detail** — the workspace: account and contact, progress and status, the three money figures, quotations, orders, tasks, meetings, documents, history.
4. **Quotation builder** — type lines with autocomplete, see margin live, export PDF. *The feature that makes the tool worth opening.*
5. **Meetings** — upcoming and past, logged from the phone after a visit.
6. **Accounts & people** — records with full history in one view.
7. **Reports** — a fixed set.
8. **Admin** (managers) — company settings, picklists, note snippets, users and password reset, audit log.

Look and layout: [`design-system.html`](design-system.html). The original screens: [`prototype/`](prototype/).

### Two things worth stating plainly

**The CRM generates one document and collects the rest.** Quotation is authored here. Everything else — TDS, MOQ confirmation, PO, service report, delivery note, invoice — is uploaded ([ADR-0013](decisions/0013-documents-are-collected-not-authored.md)).

**Cost must never reach a customer.** Line items carry unit cost and margin. The client calls a cost column appearing on a client-facing quotation "a serious commercial problem", and the mitigation is architectural: the PDF renderer receives only whitelisted fields, so cost is *absent* rather than hidden, backed by an automated test ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)). **A second leak path exists on the web side:** a prop handed to a client component ships to the browser even when unused, so cost must not be passed to one ([ADR-0042](decisions/0042-nextjs-stack-choices.md) G2).

## 7. Technology and infrastructure

Decided; details in [`03-tech-stack.md`](03-tech-stack.md) and [`04-infrastructure.md`](04-infrastructure.md).

| | |
|---|---|
| Stack | **Next.js + TypeScript**, PostgreSQL, **WeasyPrint** for PDF as an off-box service ([ADR-0042](decisions/0042-nextjs-stack-choices.md)) |
| Hosting | One DigitalOcean 1 GB droplet, Singapore ([ADR-0036](decisions/0036-infrastructure-single-droplet.md)) |
| Budget | **5,000 THB/year** — plan lands at ≈3,250 |
| Locale | Asia/Bangkok, UTC storage, **Christian era** ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)) |

**The budget is a technical constraint, not just a commercial one.** 1 GB of RAM excludes headless-Chrome PDF generation, managed Postgres, object storage, and a permanent staging environment — and those exclusions reach into the application design.

## 8. Success metrics

**Is it being used?**

| Metric | Target |
|---|---|
| **Quotations created in the CRM vs. total sent** | **> 90%** — the single best adoption signal |
| Users opening the app on a working day | > 80% of the team, sustained a month |
| Live projects present in the system | > 90% |
| Open projects with a progress or status change in 14 days | > 70% |
| Won consumable projects with a follow-up interval set | > 90% |
| Auto-generated follow-up tasks completed, not left open | > 70% |

**Is it useful?**

| Metric | Target |
|---|---|
| Time to build a quotation | Meaningfully below today's manual process |
| Monthly pipeline report effort | From ~half a day to near zero |
| Margin reportable per project | From impossible to routine |
| Users who'd be annoyed if it were taken away | Majority, asked directly a month in |

## 9. Key risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| **Cost leaks onto a customer quotation** | A serious commercial problem, and the client says so explicitly | Field whitelist + automated sentinel test ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)) |
| **Float arithmetic reaches a customer total** | This is a quotation system; `0.1 + 0.2 !== 0.3` on a grand total is among the worst outcomes available | Money is a string from Postgres into `decimal.js`; `mode: 'number'` banned ([ADR-0042](decisions/0042-nextjs-stack-choices.md) G3) |
| **Thai PDF rendering fails late** | Quotation is the centrepiece; Thai breaks mid-word without `libthai` and looks subtly wrong rather than erroring | PDF prototype passed in the container ([ADR-0045](decisions/0045-phase-1-scaffold.md)); client signs off a printed PDF before launch |
| **1 GB is too tight** | Two concurrent renders can exhaust memory | WeasyPrint not Chrome, render semaphore, 2 GB swap |
| **Won consumables clog every view** | They never close, so they look like neglected work forever | Open/active views must treat won consumables as a separate class ([ADR-0029](decisions/0029-project-types-and-repeat-orders.md)) |
| **Multi-currency margin is uncomputable** | Cost in EUR against price in THB — and margin is the stated reason for capturing cost | One frozen rate per quotation ([ADR-0040](decisions/0040-fx-rate-at-quotation-level.md)) |
| **Single point of failure** | One droplet holds everything, and no ERP holds a second copy | Nightly offsite `pg_dump` including media — non-negotiable |
| **Adoption failure** | Everything downstream collapses | Quotation and reorder follow-up are the carrots; field minimalism everywhere else |
| **Order entry gets skipped** | Actual revenue and margin over time both vanish | Follow-up timing depends on order dates, which aligns the incentive |

## 10. Open questions

Tracked in one place: [`05-open-items.md`](05-open-items.md). At the time of writing, the client still owes **B1** (a multi-line quotation sample), **B5** (the current quotation counter) and **T1** (T&C wording). None of them blocks the build.

## 11. Document set

| Document | What it is |
|---|---|
| [`00-product-concept.md`](00-product-concept.md) | This document: why, who, the project model, scope |
| [`01-user-flows.md`](01-user-flows.md) | Design principles and the intent of each flow |
| [`02-data-model.md`](02-data-model.md) | Table design (v1.3) |
| [`03-tech-stack.md`](03-tech-stack.md) | Stack, PDF architecture, code guardrails |
| [`04-infrastructure.md`](04-infrastructure.md) | Hosting, backups, operations |
| [`05-open-items.md`](05-open-items.md) | **All** open questions and manual tasks |
| [`07-api.md`](07-api.md) | Server API: every read and write the screens make |
| [`design-system.html`](design-system.html) | UI master: tokens, components, layout patterns at phone / tablet / desktop |
| [`status.md`](status.md) | What is built, what is next |
| [`decisions/`](decisions/README.md) | Decision records. Start at [ADR-0027](decisions/0027-adopt-client-phase-1-specification.md) |

---

*Every decision is recorded in the [decision log](decisions/README.md). If you change something here, add a record explaining why.*
