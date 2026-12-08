# VCS CRM — Data Model / Table Design

| | |
|---|---|
| **Status** | Draft v1.5 — v1.2 ([ADR-0052](decisions/0052-backend-aligned-to-phase-1-prototype.md)) + owner answers ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)) + account documents ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md)) |
| **Last updated** | 2026-12-08 |
| **Target** | PostgreSQL 16, via **Drizzle** ([ADR-0042](decisions/0042-nextjs-stack-choices.md)) |
| **Reads from** | [Product concept](00-product-concept.md), [decision log](decisions/README.md), the Phase 1 prototype ([`prototype/`](prototype/)) |
| **Read with** | [`07-api.md`](07-api.md) — the server API that writes and reads these tables |

---

## 0b. Changes in v1.5

Two columns the API needed (migration `0005`), still 20 tables:

| Column | Why |
|---|---|
| `meeting.client_request_id` VARCHAR(64), unique per `(owner_user_id, client_request_id)` when set | `logMeeting` is idempotent: the phone retries after a dropped connection and must not log twice ([07-api §4.6](07-api.md)) |
| `user.must_change_password` BOOLEAN NOT NULL DEFAULT false | Set by a manager's `resetUserPassword`; the user picks a new password at next sign-in ([07-api §4.8](07-api.md)) |

## 0a. Changes in v1.4

`document.account_id` added (NOT NULL); `document.project_id` made nullable, so a document can file to an account alone ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md)). See §9. Marked **v1.4** where it lands.

## 0. Changes in v1.3

From the owner answers on 2026-12-03 ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)). Marked **v1.3** where they land.

| # | Change | Why |
|---|---|---|
| 1 | `project.project_no` **NOT NULL**, `PRJ-YYYY-NNNN`, yearly sequence; `company.project_number_*` counters | N7: projects get their own reference. Not printed on the quotation |
| 2 | `meeting.visit_type_id` → picklist `visit_type` (new kind) | Meetings keep a visit type; managers maintain the list |
| 3 | `meeting.account_id` **nullable** again | A meeting links to a project, an account, both or neither |
| 4 | New table **`audit_log`** (§3.6) | N10: who changed or deleted what |
| 5 | **`expense` table removed** | N11: expense capture back to Phase 2 |
| 6 | Edit rights: owner + manager per table (§1 *Edit rights*); read is flat | N2/P2. `user.role` now drives edit checks only |
| 7 | Still **20 tables** (−`expense`, +`audit_log`) | |

## 0.1 Changes in v1.2

Driven by walking every Phase 1 screen in the clickable prototype (ADR-0048 – 0051). Each change below is marked **v1.2** where it lands.

| # | Change | Why (prototype) |
|---|---|---|
| 1 | `account.province`, `account.map_url` added; `account.address` becomes **required at issue** (snapshot check) | Accounts list filters by place; address prints on quotations; map link for visits |
| 2 | `project.description` added | "About" card on the project |
| 3 | `project` gains `UNIQUE (id, account_id)`; `task` gets a **composite FK** `(project_id, account_id)` | A task may link to an account and a project; when both are set the account must be the project's — now enforced by Postgres, not by memory |
| 4 | `project`: Won + consumable **requires** `followup_interval_days` | Move / close asks for the interval at Won |
| 5 | `project_history.field` widened: `progress` / `status` / `followup` / `details` | The Activity tab shows pause/resume and "details edited" |
| 6 | `quotation.quotation_no` and `quotation_date` **nullable until issue**; one open draft per quotation number | Numbers are allocated at issue (§6.5) — the v1.1 table contradicted that. Revise re-opens the existing draft |
| 7 | `quotation`: issue requires `bill_to_address` | Issue is blocked in the builder when the client has no address |
| 8 | `task.due_date` **NOT NULL**; `completed_date` set **if and only if** `status = 'done'` | Every task has a due date (Due filter, sections); un-ticking clears completion |
| 9 | `meeting.mode` **dropped**; `meeting.owner_user_id` added (NOT NULL) | The form has Location only (Round 2); "Logged by", the manager view and edit rights need an owner |
| 10 | `expense.category` codes mapped to the prototype labels | Travel · Fuel · Hotel · Meals · Other |
| 11 | New table `user_setting` | Each person's list filters and page size are remembered |
| 12 | `company.margin_warn_pct` added (default 15) | Margin bar turns amber below it (answers flow question F3) |
| 13 | Search and filter indexes added (trigram on `quotation_no`, document file name, phone numbers; `(account_id, due_date)` on task; meeting owner/status) | Global search and the list filters |
| 14 | **20 tables** (was 19) | `user_setting` |
| 15 | `project.won_amount` added | The real amount entered when a project is set Won (already in the code, review round 1) |
| 16 | `project.lost_reason_id` → `lost_reason` free text; `lost_reason` picklist kind removed | [ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md) B9: no reason codes (matches the code) |
| 17 | Discount (B3) and revision numbering (B4) written as answered | [ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md): amount **or** percent; first issue is revision 1 with no suffix, then `-R2`, `-R3` |

## 1. Conventions

Applied to every table, stated once.

| Convention | Rule |
|---|---|
| **Where truth lives** | Constraints are in **Postgres**, not application code. Drizzle is thinner than Django's ORM — a rule that exists only in TypeScript is a rule a migration or a script can bypass |
| **Primary key** | `id BIGSERIAL` |
| **Timestamps** | `created_at`, `updated_at` — `TIMESTAMPTZ NOT NULL`, stored **UTC**, displayed Asia/Bangkok |
| **Audit** | `created_by_id`, `updated_by_id` → `user`, `ON DELETE SET NULL`, on every table users can edit. **v1.3:** every insert/update/delete also writes an `audit_log` row (§3.6) |
| **Edit rights** *(v1.3)* | **Everyone reads everything.** Edit: account/person = anyone · project = `owner_user_id` · task = assignee or creator · meeting = `owner_user_id` · quotation = project owner or `salesperson_user_id` · order/document = project owner or creator · **managers edit all**. Enforced in `lib/data/*` update `WHERE` clauses ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)) |
| **Dates** | `DATE` — Gregorian always. **Christian era** on output ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)) |
| **Money** | `NUMERIC(15,2)`. **Never** float. ⚠️ Drizzle returns this as a **string** — keep it that way and use `decimal.js`. **`mode: 'number'` is banned** ([ADR-0042](decisions/0042-nextjs-stack-choices.md) G3) |
| **Rates** | `NUMERIC(14,6)` |
| **Currency** | `CHAR(3)`, ISO 4217 |
| **Deletion** | Soft-delete only where history matters (`Order.is_void`). Otherwise **restrict** — Postgres `ON DELETE RESTRICT`; there is no ORM-level `PROTECT` to lean on |
| **Enums** | `VARCHAR` + a TypeScript union, **not** Postgres `ENUM` — altering a Postgres enum needs a migration lock |
| **Picklists** | Table-backed where the client will edit them; choices where they are structural |
| **Naming** | `snake_case`, singular table names |
| **"Today" and "this week"** *(v1.2)* | Computed in **Asia/Bangkok**, never server-local time. *This week* = **Monday–Sunday** of the current week (Round 1). Late = `due_date < today` |

**Enum vs picklist table.** Structural values that code branches on are `VARCHAR` + a union type: `project.type`, `project.status`, `quotation.status`, `task.status`, `meeting.status`, `order.status`. Values the client will add to without a release are picklist kinds: Incoterm, Unit, Country, DocumentType, TaskType, LeadSource, **VisitType** *(v1.3)*. (LostReason was dropped in v1.2: free text.)

## 2. Entity map

```
company (singleton)          picklist (7 kinds)          note_snippet          audit_log
user

account ──1:N── person
   │
   ├──1:N── project ──1:N── project_history
   │            │
   │            ├──1:N── quotation ──1:N── quotation_line ──1:N── quotation_component
   │            │             └──N:M── person  (cc)
   │            ├──1:N── order ──0:1── quotation
   │            ├──1:N── document ──0:1── quotation  (generated)
   │            ├──N:M── meeting        (via meeting_project)
   │            ├──1:N── task
   │            └──0:1── project        (parent equipment, Part only)
   │
   ├──1:N── task            (project-less)
   ├──1:N── document        (account-only; project-filed ones also carry account_id)   v1.4
   └──1:N── meeting

meeting ──1:N── meeting_attendee ──> person | user
meeting ──> user  (owner — logged by)                 v1.2
meeting ──0:1── account      (optional again)         v1.3
user ──1:N── user_setting                             v1.2
task ──0:1── task            (recurrence chain)

audit_log ──> any table (table_name, row_id)          v1.3
```

**No `expense` table** in Phase 1 ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)).

**No `product` table** ([ADR-0032](decisions/0032-product-master-deferred-to-phase-2.md)). **No `principal` table** ([ADR-0034](decisions/0034-principal-folded-into-account-types.md)).

## 3. Reference and settings

### 3.1 `company` — singleton

Everything that prints on a document.

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | BIGSERIAL | | Enforce single row: `CHECK (id = 1)` |
| `name_th`, `name_en` | VARCHAR(255) | | Both print on the quotation header |
| `address_th`, `address_en` | TEXT | | |
| `phone` | VARCHAR(50) | | |
| `tax_id` | VARCHAR(20) | | |
| `logo` | VARCHAR(255) | ✓ | Media path |
| `quotation_footer_text_th` | TEXT | | Thank-you text |
| `quotation_footer_text_en` | TEXT | | |
| `default_vat_rate` | NUMERIC(5,2) | | `7.00` |
| `quotation_number_prefix` | VARCHAR(10) | | `QUO` |
| `quotation_number_next` | INTEGER | | **Seed from VCS's current counter** (open question B5) |
| `date_format` | VARCHAR(20) | | One enforced format — the samples are inconsistent |
| `margin_warn_pct` | NUMERIC(5,2) | | **v1.2.** Default `15.00`. Margin bar turns amber below this. **Warn, never block** (flow F3) |
| `project_number_prefix` | VARCHAR(10) | | **v1.3.** `PRJ` |
| `project_number_year` | SMALLINT | | **v1.3.** Year the counter belongs to (C.E.; the number itself shows B.E., [ADR-0055](decisions/0055-buddhist-era-years-in-the-app.md)) |
| `project_number_next` | INTEGER | | **v1.3.** Resets to 1 when the year changes (§6.5) |

> `company` is the only place bilingual field pairs survive ([ADR-0016](decisions/0016-bilingual-thai-english.md), narrowed). Everywhere else, labels are template constants and entered content is English.

### 3.2 `picklist`

| Column | Type | Null | Notes |
|---|---|---|---|
| `kind` | VARCHAR(30) | | `incoterm` / `unit` / `country` / `document_type` / `task_type` / `lead_source` / `visit_type` *(v1.3)* |
| `code` | VARCHAR(50) | | Stable identifier |
| `label` | VARCHAR(255) | | Display |
| `sort_order` | SMALLINT | | |
| `is_active` | BOOLEAN | | Retire without deleting — old records must still render |

`UNIQUE (kind, code)` · index on `(kind, is_active, sort_order)`

One table rather than seven keeps the admin uniform and adding an eighth kind free.

### 3.3 `note_snippet`

Reusable text — the Hazardous Substances Control Bureau import-permission paragraph is the motivating case.

| Column | Type | Null | Notes |
|---|---|---|---|
| `title` | VARCHAR(255) | | |
| `category` | VARCHAR(20) | | `lead_time` / `regulatory` / `terms` / `other` |
| `body` | TEXT | | |
| `is_active` | BOOLEAN | | |

### 3.4 `user`

Managed by **Better Auth** ([ADR-0042](decisions/0042-nextjs-stack-choices.md)), which owns its own session and account tables alongside this one.

| Column | Type | Null | Notes |
|---|---|---|---|
| `name` | VARCHAR(255) | | |
| `email` | VARCHAR(254) | | Unique. Login identifier |
| `phone_mobile` | VARCHAR(50) | ✓ | **Prints in the quotation Sales Person column** — required for anyone issuing quotations. Enforced in the form, not the schema |
| `role` | VARCHAR(20) | | `ceo` / `finance` / `sales_engineer` / `sales_manager`. **v1.3: enforced in one place — edit rights** (§1). Read access is flat ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)). Managers also reset passwords and reassign project owners |
| `must_change_password` | BOOLEAN | NOT NULL, default false | **v1.5.** Set by a manager's password reset; cleared when the user sets a new one |
| `is_active` | BOOLEAN | | |

Password hashing **Argon2id** (`@node-rs/argon2`); PDPA baseline in [`04-infrastructure.md`](04-infrastructure.md).

"Manager" below means `role IN ('sales_manager', 'ceo')`.

### 3.5 `user_setting` — v1.2

Remembered list state per person: filters, page size, the last Projects | Accounts tab.

| Column | Type | Null | Notes |
|---|---|---|---|
| `user_id` | FK → user | | CASCADE |
| `key` | VARCHAR(60) | | e.g. `list.projects`, `list.meetings`, `list.page_size` |
| `value` | JSONB | | e.g. `{"status":"open","stage":"mid","owner":"me"}` |

`PRIMARY KEY (user_id, key)` · no `id`, no audit columns.

> **Validated on read, not trusted.** A stored filter can name a picklist value that was retired or an account that was deleted. The list query parses `value` with the same Zod schema as the URL and drops what no longer validates. The URL always wins over the stored value, so a shared link shows what its sender saw.

### 3.6 `audit_log` — v1.3

Who changed or deleted what ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md) N10).

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | BIGSERIAL | | |
| `table_name` | VARCHAR(40) | | e.g. `account`, `quotation` |
| `row_id` | VARCHAR(64) | | text, so user rows (text ids) can be audited too |
| `action` | VARCHAR(10) | | `insert` / `update` / `delete` |
| `changes` | JSONB | ✓ | Update: `{"col": [old, new]}` for **changed columns only**. Delete: the row's identifying fields (name, number). Insert: null |
| `changed_by_id` | FK → user | ✓ | SET NULL |
| `changed_at` | TIMESTAMPTZ | | |

Index: `(table_name, row_id, changed_at DESC)` · `(changed_by_id, changed_at DESC)`. No update or delete on this table, ever.

> **Written by the data layer, in the same transaction as the change**, through one helper in `lib/data/audit.ts`. Not a Postgres trigger: a trigger cannot see the session user without a per-request `SET`, which this stack does not do ([ADR-0045](decisions/0045-phase-1-scaffold.md)). Only managers can view the log, since it includes cost fields from quotation lines.

> **Kept lean.** No full-row snapshots, nothing on read. `project_history` stays separate because reports read it.

## 4. Accounts and people

### 4.1 `account`

| Column | Type | Null | Notes |
|---|---|---|---|
| `name` | VARCHAR(255) | | |
| `types` | VARCHAR(30)[] | | **Multi-select**: `client` / `supplier` / `manufacturer` / `service_provider` / `logistics` ([ADR-0034](decisions/0034-principal-folded-into-account-types.md)). Default `{client}` — the New account form does not ask *(v1.2)* |
| `tax_id` | VARCHAR(20) | ✓ | Prints on the quotation |
| `tax_branch` | VARCHAR(100) | ✓ | e.g. `Head Office`. **A Thai tax requirement — a stored field, not typed each time** |
| `address` | TEXT | ✓ | Multi-line, as printed. **Nullable at create, required before a quotation can be issued** — the issue snapshot (§6.1) checks it *(v1.2)* |
| `province` | VARCHAR(100) | ✓ | **v1.2.** Short place for lists and the filter (`Rayong`, `Pathum Thani`). UI label *Province* |
| `map_url` | VARCHAR(500) | ✓ | **v1.2.** Optional Google Maps link. `CHECK (map_url IS NULL OR map_url ~ '^https://')` |
| `industry` | VARCHAR(100) | ✓ | |
| `country_id` | FK → picklist | ✓ | `kind = country` |
| `default_currency` | CHAR(3) | | `THB` |
| `default_payment_term` | VARCHAR(255) | ✓ | Free text — samples show `Cash`, `30 days after the date of invoice` |
| `owner_user_id` | FK → user | ✓ | |
| `status` | VARCHAR(20) | | `active` / `inactive` / `prospect` |

Index: GIN on `types` · `name` trigram for search · `(status, owner_user_id)` · `tax_id` · `province` *(v1.2)*

`CREATE UNIQUE INDEX account_name_ci ON account (lower(name));` *(v1.2)* — the New account form refuses a duplicate name; the database must agree. (An expression needs an index, not a table constraint.)

> **Postgres array over a join table.** A `text[]` column with a GIN index gives `types @> ARRAY['client']` cheaply, and at five users and a few hundred accounts a join table buys nothing. Drizzle supports array columns; the GIN index is declared in the migration. The trade-off is no referential integrity on the values — acceptable because the five roles are structural and will not be edited by the client.

> `owner_user_id` and `default_payment_term` are client-oriented and meaningless on a logistics company. Nullable, and the UI should not demand them for non-client accounts.

### 4.2 `person`

| Column | Type | Null | Notes |
|---|---|---|---|
| `account_id` | FK → account | | CASCADE |
| `name` | VARCHAR(255) | | |
| `position`, `department` | VARCHAR(255) | ✓ | |
| `email` | VARCHAR(254) | ✓ | Prints in the Attention box |
| `phone`, `mobile` | VARCHAR(50) | ✓ | |
| `line_id` | VARCHAR(100) | ✓ | Messaging ID — normal in Thai B2B |
| `is_primary` | BOOLEAN | | |
| `decision_role` | VARCHAR(20) | ✓ | `technical` / `commercial` / `decision_maker` |

Index: `(account_id, is_primary)` · `name` trigram · `phone`, `mobile` trigram *(v1.2 — search by phone)*

> The prototype's contact form has **Name, Role, Phone, Email**. *Role* maps to `position`; `department`, `line_id` and `decision_role` stay in the schema for the desktop detail form.

Partial unique index enforcing one primary per account:
```sql
CREATE UNIQUE INDEX person_one_primary_per_account
  ON person (account_id) WHERE is_primary;
```

## 5. Project

### 5.1 `project`

| Column | Type | Null | Notes |
|---|---|---|---|
| `project_no` | VARCHAR(20) | | **v1.3.** `PRJ-2569-0001` (Buddhist-era year, [ADR-0055](decisions/0055-buddhist-era-years-in-the-app.md)). Yearly sequence, allocated at create (§6.5). `UNIQUE`. Searchable, **not printed on the quotation** |
| `name` | VARCHAR(255) | | |
| `description` | TEXT | ✓ | **v1.2.** What the customer wants and what success looks like. Shown in the project's *About* card |
| `account_id` | FK → account | | PROTECT |
| `primary_person_id` | FK → person | ✓ | SET NULL |
| `type` | VARCHAR(20) | | `consumable` / `equipment` / `part` / `service` |
| `progress` | SMALLINT | | `CHECK (progress IN (10,20,...,100))` |
| `status` | VARCHAR(10) | | `open` / `won` / `lost` |
| `lost_reason` | VARCHAR(255) | ✓ | Free text, no codes ([ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md) B9). **Required when status = lost** *(v1.2)* |
| `lost_note` | TEXT | ✓ | |
| `competitor` | VARCHAR(255) | ✓ | Captured at Lost — the most useful field in a loss report |
| `expected_amount` | NUMERIC(15,2) | ✓ | **Forecast only** ([ADR-0030](decisions/0030-order-record-per-po.md)) |
| `won_amount` | NUMERIC(15,2) | ✓ | **v1.2.** The real amount, entered when the project is set Won. Orders still track each PO and drive the reorder clock |
| `quoted_value` | NUMERIC(15,2) | ✓ | **Derived** — latest issued quotation total. Maintained by the app |
| `currency` | CHAR(3) | | |
| `expected_close_date` | DATE | ✓ | |
| `owner_user_id` | FK → user | | PROTECT |
| `lead_source_id` | FK → picklist | ✓ | |
| `followup_interval_days` | SMALLINT | ✓ | Consumable only. Drives recurrence |
| `followup_paused` | BOOLEAN | | Default false. **Distinct from "no interval set"** |
| `parent_project_id` | FK → project | ✓ | Part → Equipment ([ADR-0029](decisions/0029-project-types-and-repeat-orders.md)) |

**Constraints**

```sql
-- Lost requires a reason
CHECK (status <> 'lost' OR lost_reason IS NOT NULL)

-- Only Part projects may have a parent
CHECK (parent_project_id IS NULL OR type = 'part')

-- No self-parent (deeper cycles guarded in the application)
CHECK (parent_project_id IS NULL OR parent_project_id <> id)

-- Follow-up interval only meaningful for consumables
CHECK (followup_interval_days IS NULL OR type = 'consumable')

-- v1.2: Won + consumable must carry an interval (asked at Won)
CHECK (NOT (status = 'won' AND type = 'consumable') OR followup_interval_days IS NOT NULL)
CHECK (followup_interval_days IS NULL OR followup_interval_days BETWEEN 5 AND 365)

-- v1.2: lets task carry a composite FK (project_id, account_id)
UNIQUE (id, account_id)
```

**Indexes**

```sql
(status, progress)                                  -- pipeline
(owner_user_id, status)                             -- my projects
(account_id)
(type, status) WHERE type = 'consumable'            -- reorder cohort
(parent_project_id) WHERE parent_project_id IS NOT NULL
(expected_close_date) WHERE status = 'open'
```

> **`quoted_value` is denormalised on purpose.** It is a rollup of the latest issued `quotation.grand_total`, and it is stored rather than computed because the pipeline query would otherwise need a correlated subquery per row on every load. Maintained in one place — the quotation issue/revise transaction — and recomputable by a management command. [ADR-0030](decisions/0030-order-record-per-po.md) explains why it is retained against the client spec.

> **Not stored: actual revenue.** It is `SUM(order.amount)` where `NOT is_void`. Never denormalised, because unlike `quoted_value` it changes from several directions.

### 5.2 `project_history`

Not optional. Without it, days-in-stage, lost-at-stage, and regression reporting are all impossible and none can be reconstructed later ([ADR-0028](decisions/0028-progress-and-status-are-independent.md)).

| Column | Type | Null | Notes |
|---|---|---|---|
| `project_id` | FK → project | | CASCADE |
| `field` | VARCHAR(20) | | `progress` / `status` / `followup` / `details` *(v1.2)*. Reporting reads only `progress` and `status`; the other two feed the Activity tab |
| `from_value` | VARCHAR(20) | ✓ | Null on creation |
| `to_value` | VARCHAR(20) | | `followup`: `paused` / `resumed` / interval in days. `details`: the changed column names, comma-separated |
| `changed_by_id` | FK → user | ✓ | |
| `changed_at` | TIMESTAMPTZ | | |

Index: `(project_id, changed_at)` · `(field, to_value, changed_at)` for lost-at-stage

Written by the application on every change — including **backwards** progress movement, which is normal and is itself a reportable signal.

## 6. Quotation

### 6.1 `quotation`

| Column | Type | Null | Notes |
|---|---|---|---|
| `project_id` | FK → project | | **NOT NULL** — PROTECT ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)) |
| `quotation_no` | VARCHAR(30) | ✓ | `QUO#####`, global sequence. **Null on a brand-new draft; allocated at issue** (§6.5). A revision draft inherits it *(v1.2)* |
| `revision` | SMALLINT | | Default **1**. The first issue prints with no suffix (`QUO69054`); later revisions print `-R2`, `-R3` ([ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md) B4). *The prototype's "Rev 0" label is changed to match* |
| `status` | VARCHAR(20) | | `draft` / `issued` / `superseded` / `accepted` / `expired` |
| `quotation_date` | DATE | ✓ | Set at issue *(v1.2: nullable on drafts)* |
| `issued_at` | TIMESTAMPTZ | ✓ | Set once, at issue |
| **Client snapshot** | | | Copied at issue, never joined live |
| `bill_to_name` | VARCHAR(255) | ✓ | |
| `bill_to_address` | TEXT | ✓ | |
| `bill_to_tax_id` | VARCHAR(20) | ✓ | |
| `bill_to_branch` | VARCHAR(100) | ✓ | |
| **Attention** | | | |
| `attention_person_id` | FK → person | ✓ | SET NULL |
| **Terms** — header level | | | |
| `currency` | CHAR(3) | | Selling currency |
| `cost_currency` | CHAR(3) | ✓ | Currency all line costs are entered in. Often `EUR` ([ADR-0040](decisions/0040-fx-rate-at-quotation-level.md)) |
| `fx_rate_cost_to_selling` | NUMERIC(14,6) | ✓ | Manually entered, **frozen at issue**. `1.0` when currencies match |
| `validity_text` | VARCHAR(255) | ✓ | **Text, not a date** — `See below`, `Until 30/6/2026` |
| `delivery_date_text` | VARCHAR(255) | ✓ | Text |
| `payment_term_text` | VARCHAR(255) | ✓ | Text — `Cash`, `30 days after the date of invoice` |
| `incoterm_id` | FK → picklist | ✓ | |
| `country_of_origin_id` | FK → picklist | ✓ | |
| `lead_time_text` | TEXT | ✓ | **Long text.** QUO69054's is a conditional paragraph about import permission |
| `remarks` | TEXT | ✓ | |
| **Tax** | | | |
| `vat_applied` | BOOLEAN | | Default true. Off for export / zero-rated |
| `vat_rate` | NUMERIC(5,2) | | Snapshotted from company |
| `wht_note` | TEXT | ✓ | Service projects |
| **Totals** — calculated, stored | | | |
| `subtotal` | NUMERIC(15,2) | | |
| `discount_total` | NUMERIC(15,2) | | |
| `vat_amount` | NUMERIC(15,2) | | |
| `grand_total` | NUMERIC(15,2) | | |
| **Internal — never printed** | | | |
| `total_cost` | NUMERIC(15,2) | ✓ | In quotation currency |
| `total_margin` | NUMERIC(15,2) | ✓ | |
| `salesperson_user_id` | FK → user | | Name + mobile print in the header bar |

**Constraints**

```sql
UNIQUE (quotation_no, revision)
CHECK (status = 'draft' OR issued_at IS NOT NULL)

-- v1.2: everything that prints must exist once issued
CHECK (status = 'draft' OR (quotation_no IS NOT NULL AND quotation_date IS NOT NULL
                            AND bill_to_name IS NOT NULL AND bill_to_address IS NOT NULL))
CHECK (subtotal >= 0 AND grand_total >= 0)

-- Cannot issue with a missing rate when cost and selling currencies differ.
-- Enforced in the application at issue time; a null margin must never ship silently.
-- (status <> 'draft' AND cost_currency <> currency) → fx_rate_cost_to_selling IS NOT NULL
```

**Indexes**

```sql
(project_id, status)
(status, issued_at)                    -- "awaiting client", oldest first
(quotation_no)                         -- search by printed number
quotation_no gin_trgm_ops              -- v1.2: partial match, "QUO6905" finds QUO69054
-- v1.2: Revise re-opens the existing draft instead of making a second one
CREATE UNIQUE INDEX quotation_one_open_revision
  ON quotation (quotation_no) WHERE status = 'draft' AND quotation_no IS NOT NULL;
-- v1.2: and at most one brand-new (unnumbered) draft per project
CREATE UNIQUE INDEX quotation_one_new_draft_per_project
  ON quotation (project_id) WHERE status = 'draft' AND quotation_no IS NULL;
```

> **Why the client block is snapshotted.** An issued quotation is a document a customer holds. If the fields were joined live to `account`, editing an address next month would silently change what an already-sent quotation reprints as. That is unacceptable for a commercial document, so the values are copied at issue. Same principle applies to `vat_rate` and to line-level FX rates.

> **Totals are stored, not computed on read.** They are frozen at issue along with everything else, so a reprint years later is byte-identical. Drafts recompute on save.

### 6.2 `quotation_line`

| Column | Type | Null | Notes |
|---|---|---|---|
| `quotation_id` | FK → quotation | | CASCADE |
| `sequence` | SMALLINT | | Print order |
| `item_code` | VARCHAR(100) | ✓ | **Free text** ([ADR-0032](decisions/0032-product-master-deferred-to-phase-2.md)) |
| `item_name` | VARCHAR(500) | | Free text |
| `quantity` | NUMERIC(12,3) | | Plain quantity, despite the printed MOQ label |
| `unit_id` | FK → picklist | ✓ | `ea`, `SET` |
| `moq_note` | VARCHAR(255) | ✓ | Optional. Client A2: skip unless asked |
| `unit_price` | NUMERIC(15,2) | | **Net of VAT** ([ADR-0021](decisions/0021-quotation-tax-treatment.md)) |
| `discount_type` | VARCHAR(10) | ✓ | `amount` / `percent` — whichever the user entered; the other is derived and kept in sync ([ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md) B3). *The prototype builder shows Disc % only; the build adds the amount input* |
| `discount_value` | NUMERIC(15,2) | ✓ | |
| `amount` | NUMERIC(15,2) | | Calculated |
| **Internal — never printed** | | | |
| `unit_cost` | NUMERIC(15,2) | ✓ | In `quotation.cost_currency` — **not** per-line ([ADR-0040](decisions/0040-fx-rate-at-quotation-level.md)) |
| `line_cost`, `line_margin` | NUMERIC(15,2) | ✓ | In the quotation's selling currency |
| `image` | VARCHAR(255) | ✓ | Per-line photo, printed beside components |
| `line_notes` | TEXT | ✓ | |

`UNIQUE (quotation_id, sequence)` · index `(quotation_id, sequence)`
Autocomplete index: `item_code` and `item_name` trigram, plus `(item_code, created_at DESC)`

> **The FX rate is an addition to the client specification, and it is not optional.** The spec puts `cost_currency` on the line and a single selling currency on the quotation, and defers FX to Phase 2. But cost in EUR against a price in THB makes `line_margin` uncomputable — and margin reporting is the *stated reason* for capturing cost at all. Without a rate, `total_margin` is wrong or null on the majority of quotations.
>
> **It sits on the quotation header, not the line** ([ADR-0040](decisions/0040-fx-rate-at-quotation-level.md)). A per-line rate lets an engineer enter eight slightly different EUR rates on one document — silently wrong, with no error and no null, just a plausible total. One rate per document cannot be internally inconsistent. The cost: **all lines on a quotation must share one cost currency.**

**Line arithmetic**

```
gross      = quantity × unit_price
discount   = discount_type = 'percent' ? gross × discount_value/100 : discount_value
amount     = gross − discount
line_cost  = quantity × unit_cost × quotation.fx_rate_cost_to_selling
line_margin= amount − line_cost
```

Rounding is applied **once, at document total**, not per line — per-line rounding drift compounds and makes a customer-facing total look wrong.

### 6.3 `quotation_component`

The un-priced kit breakdown — QUO69041 lists eleven components inside one line's description.

| Column | Type | Null | Notes |
|---|---|---|---|
| `quotation_line_id` | FK → quotation_line | | CASCADE |
| `sequence` | SMALLINT | | |
| `quantity` | NUMERIC(12,3) | | |
| `item_code` | VARCHAR(100) | ✓ | Free text |
| `item_name` | VARCHAR(500) | | |

`UNIQUE (quotation_line_id, sequence)`

**No prices.** Components describe what is inside a priced set. Giving them a price column would invite someone to sum them and disagree with the line.

### 6.4 `quotation_cc`

QUO69041 shows a cc list, so a quotation references more than one person.

| Column | Type | Notes |
|---|---|---|
| `quotation_id` | FK → quotation | CASCADE |
| `person_id` | FK → person | PROTECT |

`UNIQUE (quotation_id, person_id)`

### 6.5 Quotation number allocation

```sql
UPDATE company
   SET quotation_number_next = quotation_number_next + 1
 WHERE id = 1
RETURNING quotation_number_next - 1;
```

A single-row `UPDATE … RETURNING` inside the issue transaction. The row lock serialises concurrent issues, which at five users will effectively never contend — but a gap-free-looking sequence must not produce duplicates.

**Numbers are consumed, not reused.** A deleted draft that was never issued consumes nothing (allocation happens at issue, not creation). Seed `quotation_number_next` from VCS's current counter (**B5**).

**Revisions:** suffix — `revision` increments, `quotation_no` stays ([ADR-0046](decisions/0046-client-answers-quotation-and-project-model.md) B4).

**Project numbers (v1.3)** use the same single-row lock, inside the `createProject` transaction:

1. `SELECT project_number_year, project_number_next FROM company WHERE id = 1 FOR UPDATE`
2. If `project_number_year` ≠ the current year (Asia/Bangkok), treat `next` as 1 and set the year.
3. Use `next`, write back `next + 1`.
4. Format `PRJ-2569-0001` (`prefix-(year + 543)-lpad(n, 4)`).

Unlike the quotation counter, **no seed** is needed: it starts at 1 each year.

## 7. `order`

One record per purchase order ([ADR-0030](decisions/0030-order-record-per-po.md)).

> **`order` is a reserved word in SQL.** Drizzle quotes identifiers it generates, but migrations and any hand-written SQL must use `"order"`. **Recommend `purchase_order` as the physical table name** — with a thinner ORM than Django's there is more hand-written SQL in a project's life, and this is a cheap way to never think about it again.

| Column | Type | Null | Notes |
|---|---|---|---|
| `project_id` | FK → project | | PROTECT |
| `po_number` | VARCHAR(100) | | Client's reference |
| `po_date` | DATE | | **Drives the follow-up clock** |
| `source_quotation_id` | FK → quotation | ✓ | **Optional** — repeat orders often arrive against a standing price |
| `amount` | NUMERIC(15,2) | | |
| `currency` | CHAR(3) | | |
| `status` | VARCHAR(20) | | `ordered` / `delivered` / `invoiced` |
| `is_void` | BOOLEAN | | POs get cancelled. **Void, do not delete** |

Index: `(project_id, po_date DESC) WHERE NOT is_void` — this is the query the recurrence scheduler runs

> **v1.2 — what logging a PO does to the follow-up** (prototype): on a Won consumable project with an interval and not paused, the open auto-generated follow-up task is **moved** to `po_date + followup_interval_days` (one open follow-up per project, never two). Voiding the PO recomputes it from the latest remaining `po_date`. See `logOrder` in [`07-api.md`](07-api.md).

> **`status = 'invoiced'` is a user assertion, not evidence.** The CRM does not issue invoices ([ADR-0018](decisions/0018-no-erp-invoice-boundary.md)). Reports must not present it as a financial fact.

## 8. Activity

Task and Meeting are **separate tables**, per the client's model. [ADR-0005](decisions/0005-unified-activity-timeline.md) had merged them; they have diverged enough — duration, mode, and attendees on one; recurrence on the other — that the split is right. The cost is that the project timeline view unions two tables.

### 8.1 `task`

| Column | Type | Null | Notes |
|---|---|---|---|
| `title` | VARCHAR(255) | | |
| `description` | TEXT | ✓ | |
| `type_id` | FK → picklist | ✓ | `kind = task_type` |
| `status` | VARCHAR(20) | | `open` / `in_progress` / `done` / `cancelled` |
| `due_date` | DATE | | **v1.2: NOT NULL.** New task defaults to today. Drives Late / Today / This week / Later |
| `completed_date` | DATE | ✓ | Set when status becomes `done`, cleared when it leaves `done` |
| `assignee_user_id` | FK → user | | PROTECT. **v1.3:** any active user. Defaults to the creator |
| `project_id` | FK → project | ✓ | **Nullable** ([ADR-0027](decisions/0027-adopt-client-phase-1-specification.md)) |
| `account_id` | FK → account | ✓ | Set **directly** (task on an account, no project) or **copied from the project**. See the composite FK below *(v1.2)* |
| `person_id` | FK → person | ✓ | Must belong to the task's account (application rule) |
| `is_auto_generated` | BOOLEAN | | Reorder follow-ups |
| `recurrence_parent_task_id` | FK → task | ✓ | Chain |

**Constraints**

```sql
CHECK ((status = 'done') = (completed_date IS NOT NULL))      -- v1.2: both directions
CHECK (recurrence_parent_task_id IS NULL OR recurrence_parent_task_id <> id)

-- v1.2: a project-linked task's account must be the project's account.
-- MATCH SIMPLE skips the check when either column is null, so account-only and
-- unlinked tasks still pass; the service always copies account_id from the project.
FOREIGN KEY (project_id, account_id) REFERENCES project (id, account_id)

-- v1.2: at most one open auto follow-up per project
CREATE UNIQUE INDEX task_one_open_followup ON task (project_id)
  WHERE is_auto_generated AND status IN ('open', 'in_progress');
```

**Indexes**

```sql
(assignee_user_id, status, due_date)                     -- My Tasks
(status, due_date)                                       -- v1.2: manager "Everyone"
(account_id, due_date) WHERE account_id IS NOT NULL      -- v1.2: account page, Account filter
(project_id) WHERE project_id IS NOT NULL
title gin_trgm_ops                                       -- v1.2: task search
(recurrence_parent_task_id) WHERE recurrence_parent_task_id IS NOT NULL
(is_auto_generated, status) WHERE is_auto_generated
```

A task may attach to a project, an account, a person, or **nothing** — which is why *My Tasks* is the landing page rather than a per-project hunt.

> **v1.2 — status in the UI.** `open` / `in_progress` / `done` / `cancelled`. The Done button and the list checkbox flip `open ⇄ done`; any other change goes through Edit task. `cancelled` tasks leave My Tasks and the project's task groups but stay in history and in the Status filter.

### 8.2 `meeting`

| Column | Type | Null | Notes |
|---|---|---|---|
| `title` | VARCHAR(255) | | |
| `agenda`, `outcome_notes` | TEXT | ✓ | |
| `status` | VARCHAR(20) | | `planned` / `completed` / `cancelled` / `no_show` |
| `meeting_date` | DATE | | Required (Round 2 review) |
| `start_time` | TIME | ✓ | |
| `duration_hours` | NUMERIC(4,2) | ✓ | End time is **derived** (start + duration) and not stored — the form keeps Start / End / Duration in sync |
| `visit_type_id` | FK → picklist | ✓ | **v1.3.** `kind = visit_type`: client site / office / online / phone; managers maintain the list. Reverses v1.2's removal of `mode` |
| `location` | VARCHAR(255) | ✓ | Free text — `Rayong plant` |
| `account_id` | FK → account | ✓ | **v1.3: nullable again.** A meeting links to an account, projects, both or neither |
| `owner_user_id` | FK → user | | **v1.2.** Who logged it. PROTECT. Inserted as an internal attendee too. Drives the list scope and edit rights |
| `client_request_id` | VARCHAR(64) | NULL | **v1.5.** Set by the Log meeting form; a retry with the same id returns the meeting already created |

Index: `(meeting_date DESC)` · `(account_id, meeting_date DESC) WHERE account_id IS NOT NULL` · `(owner_user_id, meeting_date DESC)` *(v1.2)* · `(status, meeting_date)` *(v1.2)* · `title` trigram *(v1.2)* · `(owner_user_id, client_request_id) UNIQUE WHERE client_request_id IS NOT NULL` *(v1.5)*

```sql
CHECK (duration_hours IS NULL OR duration_hours > 0)
```

> **"Not updated"** is derived, not stored: `status = 'planned' AND meeting_date < today`. It shows amber in the list so a past planned meeting gets closed out.

**No `project_id`.** A meeting may cover several projects or none.

### 8.3 `meeting_project`

| Column | Type | Notes |
|---|---|---|
| `meeting_id` | FK → meeting | CASCADE |
| `project_id` | FK → project | CASCADE |

`UNIQUE (meeting_id, project_id)`

> **Meeting hours are reported per account and per user, never per project.** A 3-hour visit covering two projects is not 6 hours of effort, and splitting it evenly invents precision that does not exist. The join table stores the association; reporting deliberately does not divide the duration ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md), N3 resolved). A meeting with no account counts toward its user only.

### 8.4 `meeting_attendee`

Internal users and external contacts in one list.

| Column | Type | Null | Notes |
|---|---|---|---|
| `meeting_id` | FK → meeting | | CASCADE |
| `person_id` | FK → person | ✓ | External |
| `user_id` | FK → user | ✓ | Internal |

```sql
CHECK ((person_id IS NOT NULL) <> (user_id IS NOT NULL))   -- exactly one
```

Two partial unique indexes prevent duplicates:
```sql
CREATE UNIQUE INDEX ON meeting_attendee (meeting_id, person_id) WHERE person_id IS NOT NULL;
CREATE UNIQUE INDEX ON meeting_attendee (meeting_id, user_id)   WHERE user_id   IS NOT NULL;
```

## 9. `document`

| Column | Type | Null | Notes |
|---|---|---|---|
| `account_id` | FK → account | | **v1.4, NOT NULL**, PROTECT. Always set. When `project_id` is set the server copies it from the project ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md)) |
| `project_id` | FK → project | ✓ | CASCADE. **v1.4: nullable.** Null = filed to the account only |
| `doc_type_id` | FK → picklist | | `kind = document_type` |
| `file` | VARCHAR(255) | | Media path |
| `original_filename` | VARCHAR(255) | ✓ | |
| `version` | SMALLINT | | Default 1 |
| `issue_date` | DATE | ✓ | The date **on** the document, not the upload date |
| `status` | VARCHAR(20) | | `draft` / `sent` / `accepted` / `superseded` |
| `is_generated` | BOOLEAN | | True for system-produced quotation PDFs |
| `source_quotation_id` | FK → quotation | ✓ | Set when generated |

Index: `(project_id, doc_type_id, issue_date DESC)` · `(account_id, doc_type_id, issue_date DESC)` *(v1.4)* · `(source_quotation_id) WHERE source_quotation_id IS NOT NULL` · `original_filename` trigram *(v1.2 — global search)*

> **v1.2:** one upload can carry several files; each becomes its own row with the same type and date. `status` is not used by any Phase 1 screen — keep it nullable rather than invent values.

```sql
CHECK (NOT is_generated OR source_quotation_id IS NOT NULL)
CHECK (NOT is_generated OR project_id IS NOT NULL)   -- v1.4: quotation PDFs always sit on a project
```

> **v1.4:** a document belongs to an account, and optionally to one of its projects. Account-only papers (company registration, VAT certificate, NDA, vendor form, credit application) have no deal to sit on. The account page lists all of the account's documents, its projects' included ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md)). `account_id` must equal the project's account; the data layer sets it from the project and refuses a mismatch.

Uploaded by users, **except quotations**, which file themselves at issue ([ADR-0013](decisions/0013-documents-are-collected-not-authored.md)).

## 9a. ~~`expense`~~ — removed in v1.3

Expense capture is **Phase 2** ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md), restoring [ADR-0033](decisions/0033-expenses-deferred-to-phase-2.md)). The v1.2 design (owner-and-manager visibility enforced in `lib/data/expenses.ts`) stays in git history and [ADR-0039](decisions/0039-minimal-expense-capture-reinstated.md) for when it returns.

## 10. The PDF field whitelist

The highest-severity constraint in the build. `unit_cost`, `cost_currency`, `fx_rate_cost_to_selling`, `line_cost`, `line_margin`, `total_cost`, and `total_margin` **must never reach the exported PDF** ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)).

Enforced structurally, not by hiding columns:

```python
# Printed on the quotation. Nothing outside this list is available to the template.
PDF_QUOTATION_FIELDS = {
    "quotation_no", "revision", "quotation_date",
    "bill_to_name", "bill_to_address", "bill_to_tax_id", "bill_to_branch",
    "validity_text", "delivery_date_text", "payment_term_text",
    "currency", "incoterm", "country_of_origin", "lead_time_text",
    "remarks", "wht_note", "vat_applied", "vat_rate",
    "subtotal", "discount_total", "vat_amount", "grand_total",
    "salesperson_name", "salesperson_mobile",
    "attention_name", "attention_email", "attention_phone", "cc_names",
}

PDF_LINE_FIELDS = {
    "sequence", "item_code", "item_name", "quantity", "unit",
    "unit_price", "discount_display", "amount",
    "image_url", "components", "line_notes",
}
```

**Three properties make this safe:**

1. The render service receives **plain UI-shaped objects**, not database rows, built from an explicit allowlist. A template referencing `unit_cost` has nothing to resolve — it renders empty rather than leaking.
2. `build_quotation_pdf_context()` is the only path to the renderer, and it constructs output from these sets explicitly.
3. **An automated test** renders a quotation whose cost fields hold distinctive sentinel values, extracts the PDF text, and asserts none appear. *That test is the guarantee; the whitelist is how it keeps passing.*

The failure mode changes from "leaks silently" to "renders blank" — the right direction for a number that must never reach a customer.

## 11. Derived values — where each is computed

| Value | How | Where |
|---|---|---|
| `quotation_line.amount`, `line_cost`, `line_margin` | Line arithmetic (§6.2) | On save |
| `quotation.subtotal/vat_amount/grand_total/total_cost/total_margin` | Sum of lines | On save; **frozen at issue** — including `fx_rate_cost_to_selling` |
| `project.quoted_value` | Latest issued revision's `grand_total` | Issue/revise transaction. Recomputable by command |
| Project actual revenue | `SUM(order.amount) WHERE NOT is_void` | Query. **Never stored** |
| Pipeline value | `Σ COALESCE(quoted_value, expected_amount) × progress/100` where `status='open'` | Query |
| Days in stage | From `project_history` | Query |
| Next follow-up due | `MAX(order.po_date) + followup_interval_days` | Scheduler |
| Autocomplete suggestions | Distinct `item_code`/`item_name` over `quotation_line`, ranked recency then frequency | Query |
| **Waiting days** *(v1.2)* | `today − issued_at::date` for the latest issued revision of an open project; > 7 is red | Query |
| **Last activity / Gone quiet** *(v1.2)* | `GREATEST` of latest completed meeting, task completed, `project_history.changed_at`, quotation `issued_at`, `order.po_date`; quiet when open and ≥ 14 days | Query (a view `project_last_activity`) |
| **Last visit** *(v1.2)* | `MAX(meeting_date)` of `completed` meetings per account | Query |
| **Meeting "Not updated"** *(v1.2)* | `status='planned' AND meeting_date < today` | Query |
| **Weighted value** *(v1.2 label)* | `COALESCE(quoted_value, expected_amount) × progress/100`, per currency — never summed across currencies | Query |

## 12. Reports the model supports

Confirming the client's §5 is achievable:

| Report | Reads |
|---|---|
| Pipeline weighted by progress | `project` |
| Win/loss rate | `project.status` |
| **Lost at what stage** | `project.progress` frozen at loss ✅ *the reason for two fields* |
| Margin per project / per line | `quotation_line.line_margin` — **requires `quotation.fx_rate_cost_to_selling`** ([ADR-0040](decisions/0040-fx-rate-at-quotation-level.md)) |
| Activity per user: meetings, hours, tasks | `meeting` (by `owner_user_id`, completed only), `meeting_attendee`, `task` |
| Follow-up compliance | `task.is_auto_generated` + status |
| Spare-part revenue traced to equipment | `project.parent_project_id` + `order` |
| Quoted vs ordered | `quoted_value` vs `SUM(order.amount)` — carried over from [ADR-0026](decisions/0026-opportunity-value-not-line-items.md) |

**v1.3 — who sees what:** a salesperson sees their own numbers, managers see everyone's. Which reports each role gets is open (**R1**).

**v1.2 — report filters:** period (last 31 days / 3 months / 12 months / all), owner, project type. Every report table pages at 25 and exports all filtered rows to CSV.

**Not supported in Phase 1:** product-level reporting (no product master — [ADR-0032](decisions/0032-product-master-deferred-to-phase-2.md)) and manufacturer-level reporting (`country_of_origin` is a coarse proxy — [ADR-0034](decisions/0034-principal-folded-into-account-types.md)). Report definitions must not imply otherwise.

## 13. Migration notes

- **Data import comes later** (v1.3, N9). VCS has a large existing dataset that must be cleaned first. Phase 1 launches empty; the import is separate work and will need a mapping from the old records (consider a nullable `legacy_ref` on account, person and project at that point).
- Seed order: `company` (with the real quotation counter) → picklists → users → note snippets.
- **Picklists must be seeded before anything else references them.** A quotation cannot be issued without Incoterm and Country values.
- Declared in `db/schema.ts`, mirroring this document. **20 tables** — `company`, `picklist`, `note_snippet`, `user`, `user_setting`, `account`, `person`, `project`, `project_history`, `quotation`, `quotation_line`, `quotation_component`, `quotation_cc`, `order` (`purchase_order`), `task`, `meeting`, `meeting_project`, `meeting_attendee`, `document`, `audit_log` *(v1.3, replaces `expense`)*. Small enough that a single initial migration is appropriate.
- **`pg_trgm` extension** must be created in that migration (trigram indexes, v1.2 search).

## 14. Open items affecting the schema

All open questions live in [`05-open-items.md`](05-open-items.md). The ones that touch the schema:

| # | Question | Affects |
|---|---|---|
| **B5** | Current quotation counter value | `company.quotation_number_next` seed |
| **Import** | Shape of the legacy dataset (N9, later) | Possible `legacy_ref` columns |

---

*Next: [`03-tech-stack.md`](03-tech-stack.md) · [`04-infrastructure.md`](04-infrastructure.md)*
