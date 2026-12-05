# VCS CRM

Internal web CRM for **VCS**, a distributor of **adhesives** (DELO products) plus the equipment that dispenses and cures them, its spare parts, and the services around them.

Built for a team of ~5 sales engineers. Phase 1 delivers project tracking, activity logging, document storage, and **quotation generation to PDF** — bilingual Thai/English, multi-page, with cost and margin captured internally and never printed.

**Status:** Phase 1 in build. Schema, auth, PDF service, CI and most screens exist; see [`docs/status.md`](docs/status.md). Nothing is blocked on the client.

> **Terminology:** what a generic CRM calls an *Opportunity*, VCS calls a **Project**.

## Read this first

| Document | What it is |
|---|---|
| [`docs/00-product-concept.md`](docs/00-product-concept.md) | **Start here.** Vision, users, the project model, scope, risks |
| [`docs/01-user-flows.md`](docs/01-user-flows.md) | Design principles and the rules behind each flow |
| [`docs/02-data-model.md`](docs/02-data-model.md) | Table-by-table schema (v1.3) |
| [`docs/03-tech-stack.md`](docs/03-tech-stack.md) | Next.js + Drizzle + PostgreSQL, WeasyPrint PDF service, code guardrails |
| [`docs/04-infrastructure.md`](docs/04-infrastructure.md) | Hosting, backups, security, operations |
| [`docs/05-open-items.md`](docs/05-open-items.md) | **Every** open question and manual task, in one place |
| [`docs/07-api.md`](docs/07-api.md) | Server API: every read and write the screens make, and who may edit what |
| [`docs/design-system.html`](docs/design-system.html) | **UI master**: tokens, components, layout patterns at phone / tablet / desktop. Built from [`docs/prototype/`](docs/prototype/) |
| [`docs/status.md`](docs/status.md) | What is built, what is next |
| [`docs/decisions/`](docs/decisions/README.md) | Decision records (ADRs), with reasoning and rejected alternatives |
| [`user-story/`](user-story/) | **Client source documents (2026-08-10)**, the original requirements |

> ⚠️ **In the decision log, read [ADR-0027](docs/decisions/0027-adopt-client-phase-1-specification.md) before ADRs 0001–0026.** On 2026-08-11 the client specification arrived and became authoritative. It supersedes seven earlier records and amends six more. Reading the log front-to-back without it will produce the wrong system.

## The shape of it

| | |
|---|---|
| **Project state** | Two independent fields — **Progress %** (10–100, fixed steps) and **Status** (Open / Won / Lost). Progress freezes on loss, so *lost-at-what-stage* is answerable |
| **Project types** | Consumable · Equipment · Part · Service. Consumables **continue across reorders** with recurring follow-up tasks |
| **Money** | Three figures, never conflated: `expected_amount` (forecast) · `quoted_value` (derived) · **Orders** (actual revenue, one per PO) |
| **Quotation** | The centrepiece. Typed lines with autocomplete, no product master in Phase 1. Cost captured per line so margin is reportable |
| **Stack** | Next.js 16 + TypeScript, Drizzle, PostgreSQL, **WeasyPrint as a service** for PDF ([ADR-0042](docs/decisions/0042-nextjs-stack-choices.md)) |
| **Hosting** | One DigitalOcean 1 GB droplet, Singapore. **5,000 THB/year** ceiling |
| **Permissions** | Everyone reads everything; projects, tasks, meetings, quotations and POs are edited by their owner or a manager; accounts by anyone, audited ([ADR-0053](docs/decisions/0053-owner-answers-visibility-edit-rights-scope.md)) |

## Getting started

Nothing needs registering — Node 22 + Docker covers everything ([ADR-0044](docs/decisions/0044-local-development-droplet-deployment.md)):

```bash
docker compose up -d          # Postgres 16 + the WeasyPrint render service
cp .env.example .env          # then edit the secrets
npm install
npm run db:migrate && npm run db:seed
ALLOW_SIGNUP=true npm run dev # create the first user via /api/auth/sign-up/email, then unset
```

Checks: `npm run typecheck && npm run lint && npm test`. With the compose stack up, `PDF_SERVICE_URL=http://localhost:8080 PDF_SERVICE_SECRET=<secret> npm test` also runs the cost-leak sentinel against the real renderer. CI (`.github/workflows/ci.yml`) runs all of it on every push and builds the `.next/standalone` artifact — **`next build` never runs on the droplet**.

## Two constraints that shaped everything

**1 GB of RAM.** It excludes headless-Chrome PDF generation, managed Postgres, object storage, and a permanent staging environment. Those exclusions reach into the application design — WeasyPrint over Puppeteer, cron over Celery, a semaphore around PDF rendering.

**Cost must never reach a customer.** Quotation lines carry unit cost and margin. The client calls a cost column on a client-facing quotation "a serious commercial problem". Mitigated architecturally: the PDF renderer receives only whitelisted fields as plain dictionaries, so cost is *absent* rather than hidden — backed by an automated test using sentinel values.

## Working agreement

Every design decision — product, infrastructure, or code — gets a record in `docs/decisions/` at the moment it is made, so anyone picking the project up later can reconstruct *why*, not just *what*.

- One decision per file, numbered `NNNN-short-title.md`.
- **Records are immutable.** A changed decision gets a new record superseding the old one. Never rewrite history — the wrong turns are part of the context, and several in this log are the most instructive entries in it.
- Small decisions count. Three lines is a fine record.
- Update the index in [`docs/decisions/README.md`](docs/decisions/README.md) when adding one.

## Open items

All open questions and manual tasks live in [`docs/05-open-items.md`](docs/05-open-items.md). From the client, still outstanding (none blocks the build): **B1** a multi-line quotation sample, **B5** the current quotation counter, **T1** the page-2 T&C wording.
