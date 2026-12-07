# VCS CRM — Open items

| | |
|---|---|
| **Status** | Living list: the **only** place open questions and manual tasks are tracked |
| **Last updated** | 2026-12-03 |
| **Replaces** | `05-build-readiness.md` and `06-manual-tasks.md` (merged 2026-12-03) |

> **Rule.** Other docs link here instead of repeating questions. When something is answered, record the answer in an ADR, move the row to §2 and link the ADR.

---

## 1. Open questions

### 1.1 From the client

| # | Question | Blocks | Ask |
|---|---|---|---|
| **B1** | A **multi-line quotation sample** (three or more lines, ideally two pages). Validates row spacing, terms placement and page breaks | PDF validation, not build | Phone, not email. The most valuable input outstanding |
| **B5** | The **current quotation counter** (high 69000s). Numbering continues VCS's sequence ([ADR-0047](decisions/0047-quotation-counter-forward-reseed.md)) | Launch seeding (M5.5) | |
| **T1** | The **standard terms & conditions wording** for page 2 ([ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md)) | Quotation page 2 content | |

### 1.2 For KK

| # | Question | Notes |
|---|---|---|
| **N8** | Is 5,000 THB/year a hard ceiling? Does it cover the domain and third-party services? | Discuss later. At ~8,000 THB/year managed PostgreSQL becomes affordable, which removes backups and tuning from a solo maintainer ([ADR-0037](decisions/0037-maintainer-capability-as-a-constraint.md) §3.4) |
| **H1** | Where the PDF service is hosted in production: Cloud Run, Fly.io or Render | Not urgent. It runs in local Docker until deployment day |
| **X1** | **Bus factor:** who else holds the hosting account, domain, backup GPG key, CI secrets and PDF service account? | Before launch. No technical fix exists ([ADR-0036](decisions/0036-infrastructure-single-droplet.md) §11). See M6.11 |
| **Import** | Shape and cleanup of VCS's existing dataset (N9) | Later work, after Phase 1 launches ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)) |

### 1.3 Resolvable during build

Withholding-tax wording on service quotations · Incoterm vs Incoterms label · a service quotation sample · editable export format (Word/Excel) · `moq_note` per line (skip unless asked).

---

## 2. Answered — where the answer lives

| Questions | Answer recorded in |
|---|---|
| B2, B3, B4, B6, B7, B8, B9, B10, B11 | [ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md): T&C on page 2, discount amount **or** percent, `-R2` suffix, terms per quotation, status by hand, lost reason free text (B8 "no progress labels" later overridden: labels shown, ADR-0053 §7), 100 set by hand, cost currencies never mixed |
| N1 (mobile) | [ADR-0038](decisions/0038-responsive-web-desktop-first.md): responsive web, desktop-first |
| V1 (RLS or data layer for permissions) | [ADR-0045](decisions/0045-phase-1-scaffold.md): Data Access Layer |
| N2, N3, N4, N5, N6, N7, N9, N10, N11, N12, P1, P2 | [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md): read flat, edit by owner + manager · meetings/tasks link freely · assign to colleagues · no email in Phase 1 · document types in Admin · `PRJ-YYYY-NNNN` · import later · audit log · **no expenses in Phase 1** |
| R1 (which reports each role gets) | [`01-user-flows.md`](01-user-flows.md) §3 I–K and `design-system.html` 3.4, 2026-12-08: every report opens on Mine, anyone may switch to Everyone; Margin only for managers and the project owner, desktop only |
| F1–F8 (flow design questions) | [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md), defaults below |

**F1–F8, accepted defaults:**

| # | Rule |
|---|---|
| F1 | Changing quotation currency after lines exist: warn, keep the numbers, require confirmation |
| F2 | Nobody edits an issued quotation. The only path is a revision |
| F3 | Low margin turns the bar amber below `company.margin_warn_pct` (15%). Warn, never block |
| F4 | Two live quotations on one project: the latest issued drives `quoted_value` |
| F5 | A rejected only-quotation leaves the project Open. Status is set by hand (B7) |
| F6 | Deleting a line with components or an image: confirm, then cascade |
| F7 | Documents attach to an account, and optionally to one of its projects ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md), 2026-12-08). A meeting spanning projects files to whichever project the user picks |
| F8 | Autocomplete is shared across users |

---

## 3. Manual tasks

Everything that cannot be written in code. Ticked from evidence in the repo; **unticked does not mean not done**, only not verified.

### 3.1 Information to collect

- [ ] **M1.1** Multi-line quotation sample (B1)
- [ ] **M1.4** Current quotation counter (B5) → M5.5
- [ ] **M1.T1** T&C wording (T1)
- [ ] **M1.7** Company name, **Thai and English**
- [ ] **M1.8** Company address, **Thai and English**
- [ ] **M1.9** Phone, tax ID, tax branch (e.g. *Head Office*)
- [ ] **M1.10** Logo: vector or high-resolution PNG
- [ ] **M1.11** Quotation footer / thank-you text, Thai and English
- [ ] **M1.12** Confirm VAT 7%, and whether any customers are zero-rated or export
- [ ] **M1.13** Confirm the date format to standardise on
- [ ] **M1.14** Each user's name, email and **mobile number**. ⚠️ `phone_mobile` prints in the quotation's Sales Person column
- [ ] **M1.15** Each user's role (`ceo` / `finance` / `sales_engineer` / `sales_manager`). Managers get edit-all and Admin
- [ ] **M1.18** Starting list of document types (the client extends it in Admin). Include account-level ones: Company registration, VAT certificate, NDA, Vendor registration, Credit application, Price agreement ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md))
- [ ] **M1.19** Incoterms, units and countries in use
- [ ] **M1.20** Starting list of visit types (client site / office / online / phone?)
- [ ] **M1.21** The Hazardous Substances Control Bureau import-permission paragraph and other reusable note text

### 3.2 Local setup

- [x] **M2.0** Node 22 LTS + Docker
- [x] **M2.1** Sarabun font vendored in `pdf-service/fonts/`
- [x] **M2.2** GitHub repository (private), `origin` set
- [x] **M2.3** Postgres + PDF service via `docker-compose.yml` (PDF on port **8080**)
- [x] **M2.4** PDF prototype passed its checklist **in the container** ([ADR-0045](decisions/0045-phase-1-scaffold.md)). Never validate Thai rendering natively on macOS: it tests the laptop, not the deployment

### 3.3 Accounts to register (deployment day)

- [ ] **M3.1** DigitalOcean account + payment method
- [ ] **M3.2** Domain: register, point nameservers
- [ ] **M3.4** Offsite backup store: Backblaze B2 or Cloudflare R2
- [ ] **M3.5** PDF service host (H1)
- [ ] **M3.6** Uptime monitoring, any free tier
- [ ] **M3.3** Transactional email (Resend or Brevo, API not SMTP): **operations alerts only** (backup success, application errors). Users get no email in Phase 1; managers reset passwords

### 3.4 Secrets to generate

Store in a password manager, **never in the repository**.

- [ ] **M4.1** `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`. ⚠️ Must be stable across restarts and deploys, or Server Actions fail at random after a restart ([ADR-0042](decisions/0042-nextjs-stack-choices.md) G6)
- [ ] **M4.2** `BETTER_AUTH_SECRET`
- [ ] **M4.3** `CRON_SECRET`
- [ ] **M4.4** `PDF_SERVICE_SECRET`
- [ ] **M4.5** PostgreSQL production password
- [ ] **M4.6** SSH keypair for the droplet
- [ ] **M4.7** GitHub Actions deploy secrets
- [ ] **M4.8** GPG keypair for backup encryption
- [ ] **M4.9** ⚠️ Store the GPG **private** key somewhere other than the droplet (password manager + a physical copy). Otherwise the offsite backups are files nobody can open

### 3.5 Droplet provisioning (one-time)

- [ ] **M5.1** Droplet: 1 GB / 1 vCPU / 25 GB, Singapore ([ADR-0036](decisions/0036-infrastructure-single-droplet.md))
- [ ] **M5.2** DNS A record
- [ ] **M5.3** Run `provision.sh` (Node, Postgres, Caddy, swap, systemd, cron, firewall), see [`04-infrastructure.md`](04-infrastructure.md) §8
- [ ] **M5.4** Verify by hand: TLS + HSTS · 2 GB swap, `vm.swappiness=10` · Postgres on localhost only · only Caddy reachable · encryption key stable across a reboot
- [ ] **M5.5** ⚠️ **Seed the quotation counter** from M1.4. One-shot: a wrong seed collides with documents already sent. Verify the first issued number by hand
- [ ] **M5.6** Seed picklists (M1.18–M1.20) and note snippets (M1.21)
- [ ] **M5.7** Fill company settings (M1.7–M1.13)
- [ ] **M5.8** Create the users (M1.14–M1.15)
- [ ] **M5.9** Deploy the PDF service, point `PDF_SERVICE_URL` at it

### 3.6 Before launch — verification

- [ ] **M6.1** ⚠️ **Rehearse a restore end to end** (new droplet → newest `pg_dump` → media → DNS). Write the steps down as `RUNBOOK.md`
- [ ] **M6.2** The weekly "backup succeeded" email arrives
- [ ] **M6.3** The nightly dump **includes the media directory**
- [ ] **M6.4** Client signs off on a **printed** Thai PDF: tone marks, word breaks, page breaks, totals
- [ ] **M6.5** Cost-leak sentinel test passes against the live PDF service ([`03-tech-stack.md`](03-tech-stack.md) §4.2)
- [ ] **M6.6** Edit rights verified **as a salesperson, by direct request** (not just the hidden button): editing someone else's project, task, meeting, quotation or PO is refused
- [ ] **M6.7** Manager password reset works end to end
- [ ] **M6.8** A 4 MB phone photo uploads ([ADR-0042](decisions/0042-nextjs-stack-choices.md) G4)
- [ ] **M6.9** Login rate limiting, per-IP **and** per-account
- [ ] **M6.10** Deploy from CI; the droplet never ran `next build`
- [ ] **M6.11** ⚠️ Bus factor (X1): a second person holds the DigitalOcean, registrar, GPG private key, GitHub/CI and PDF-service credentials

### 3.7 Ongoing

- [ ] **M7.1** Apply Next.js and React security releases promptly ([ADR-0042](decisions/0042-nextjs-stack-choices.md) G7). Turn on Dependabot
- [ ] **M7.2** Check the weekly backup email arrived
- [ ] **M7.3** Watch disk usage (25 GB fills with PDFs and images)

---

*Decisions in [`decisions/`](decisions/README.md) · build status in [`status.md`](status.md)*
