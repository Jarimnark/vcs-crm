# VCS CRM — Server API

| | |
|---|---|
| **Status** | v1.1 — [ADR-0052](decisions/0052-backend-aligned-to-phase-1-prototype.md) + owner answers [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md) |
| **Last updated** | 2026-12-16 (page size 25; PDF `lang`; CSV file name; `changeOwnPassword`) |
| **Reads from** | [Data model v1.3](02-data-model.md), [Tech stack](03-tech-stack.md) §5–7, [Design system](design-system.html) and the Phase 1 prototype ([`prototype/`](prototype/)) |
| **Covers** | Every read and write the Phase 1 screens make |

---

## 1. Shape of the API

There is **no separate REST API** ([ADR-0042](decisions/0042-nextjs-stack-choices.md), tech stack §6). The server API is three kinds of entry point, all in the one Next.js app:

| Kind | Used for | Where |
|---|---|---|
| **Query** (Data Access Layer function) | Every screen and list. Called from Server Components with parsed URL params | `lib/data/*.ts` |
| **Server Action** | Every write from a form, button, checkbox or toggle | `app/(app)/**/actions.ts` → calls `lib/data/*` |
| **Route Handler** | Only where an action cannot work: file upload (1 MB limit, G4), file download, PDF, CSV, autocomplete, cron | `app/api/**/route.ts` |

This document is the contract for all three. A screen that needs something not listed here is a change to this document first.

### 1.1 Rules every entry point follows

1. **Authenticate → authorize → validate, in that order** (G1). Then act, scoped by session in the `WHERE` clause, never by a check done beforehand.
2. **Take IDs plus the change, never a client-supplied row.** Inputs are Zod schemas; unknown keys are stripped.
3. **Money is a string** in every input and output (`"19080.00"`), parsed with `decimal.js` (G3). Quantities and rates too.
4. **Dates are `YYYY-MM-DD`** (Gregorian, Asia/Bangkok). Times `HH:mm`. Timestamps ISO-8601 UTC.
5. **DTOs, not rows** (G2). Each query returns only the fields its screen shows. Cost and margin fields appear only in the DTOs named in §2.
6. **Not found, not forbidden.** A row outside the caller's scope returns `NOT_FOUND`. Do not confirm it exists.
7. **One transaction per action.** Side effects (history rows, **audit rows**, follow-up tasks, documents) commit or roll back with the change.
8. **No caching** of anything user-scoped (G5). Every read is fresh.

### 1.2 Result envelope (Server Actions)

```ts
type ActionResult<T> =
  | { ok: true;  data: T; toast?: string }            // toast = the confirmation line the UI shows
  | { ok: false; error: { code: ErrorCode; message: string; fields?: Record<string, string> } }

type ErrorCode =
  | 'UNAUTHENTICATED' | 'NOT_FOUND' | 'FORBIDDEN_ACTION'   // last one only for role rules in §2
  | 'VALIDATION'        // fields{} filled per input, shown under each field
  | 'CONFLICT'          // stale write or a uniqueness rule (duplicate account name, second draft)
  | 'PRECONDITION'      // the action is not allowed in the record's current state (issue without address)
```

**Field errors use the exact wording of the prototype** ("Give the task a title", "Choose why it was lost", "Enter the PO number"), so the server and the form can never disagree.

**Undo.** The prototype offers Undo on reversible actions (tick a task, edit, pause). Undo is **another action**, never a client-side rollback: the result carries what is needed (`data.previous`) and the UI calls the inverse (`reopenTask`, `updateX` with the previous values, `resumeFollowup`). Nothing irreversible offers Undo: issue, void and lost are confirmed instead.

**Stale writes.** Every update input carries `expectedUpdatedAt`. If the row changed since it was read, the action returns `CONFLICT` and the form reloads. Five users rarely collide, but a lost edit to a quotation draft is expensive.

### 1.3 Paged list queries

Every list that can grow takes the same paging parameters and returns the same envelope.

```ts
// URL: ?q=…&page=2&size=25&<filters>
type ListParams = { q?: string; page?: number /* 1+ */; size?: number /* 25, or 50, 75 … after "Show 25 more" */ }
type Page<T> = { rows: T[]; total: number; page: number; pageCount: number; size: number }
```

| | Desktop | Phone |
|---|---|---|
| Page size | **25** (design 3.1), with page links | **25**, "Show 25 more" asks for `size + 25` and shows the longer list |
| Changing `q` or any filter | resets to page 1 | same |
| Sort | fixed per list (§3); no user sort in Phase 1 | same |

**Filters live in the URL** (shareable, Back works). The last-used filters per list are saved in `user_setting` (`saveListState`, §4.11) and applied when the URL carries none. A stored value that no longer validates is dropped silently.

**Search (`q`)** is case-insensitive, trigram-backed, minimum 2 characters, trimmed.

---

## 2. Who may do what

**Everyone reads everything. Editing is restricted** ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)). "Manager" = `role IN ('sales_manager','ceo')`; managers may do everything below.

| Record | Edit, delete, status changes | Notes |
|---|---|---|
| Account, person | **Anyone** | Every change lands in `audit_log` |
| Project | Project owner | Managers can also reassign the owner (`reassignProject`) |
| Task | Assignee or creator | Includes tick / reopen |
| Meeting | Meeting owner | Includes mark completed |
| Quotation | Project owner or the quotation's salesperson | Draft edits, issue, revise, delete draft |
| Order (PO), document on a project | Project owner or creator | Log, void, file |
| Document on an account only | **Anyone** files; uploader or manager changes or removes | [ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md) |
| Admin screens | Managers | Picklists (incl. visit type, document type), company, snippets, users, password reset, audit log |

| Other rules | Enforced in | |
|---|---|---|
| Cost, margin, FX rate: **never** in a phone DTO or a PDF. On desktop only in the quotation builder, quote dialog and the Margin report | DTO builders + `lib/pdf/context.ts` ([ADR-0031](decisions/0031-quotation-template-and-numbering.md)) | Decided |
| Lists default to **Mine** for a salesperson (My Tasks, Projects, Meetings); anyone may switch to Everyone or a person. A default, not a permission | List queries | Decided |
| Reports: every report opens on Mine and anyone may switch to Everyone; **Margin** (it shows cost) is limited to managers and the project owner, on desktop only (R1, decided 2026-12-08) | `lib/data/reports.ts` | Decided |

The edit check lives **in the update's `WHERE` clause** (`… AND (owner_user_id = $me OR $isManager)`), never in a prior read. A row that is visible but not editable by the caller returns `FORBIDDEN_ACTION`; the UI hides the edit controls using `canEdit` from the read DTO. A row that does not exist returns `NOT_FOUND`.

---

## 3. Queries (reads)

All queries take the session implicitly. "Default" = what the screen shows with no filter set.

### 3.1 My Tasks — `getMyTasks(params)`

| Param | Values | Default |
|---|---|---|
| `q` | title, account, project, contact name | — |
| `due` | `''` (Late + Today + This week) · `later` (after this week) · `all` | `''` |
| `status` | `''` = **Active** (open + in_progress + done *today*) · `open` · `in_progress` · `done` · `cancelled` · `all` | `''` |
| `type` | task_type picklist code | — |
| `account` | account id — matches `task.account_id` (direct **or** copied from the project) | — |
| `owner` | `me` · `all` · user id. Anyone may widen it | `me` (manager: `all`) |

Returns **sections, not a page** — each section is short by nature and the UI shows 3 + "Show N more":

```ts
{
  late:   TaskRow[]; today: TaskRow[]; week: TaskRow[]; later?: TaskRow[]   // later only when due = later | all
  counts: { late: number; today: number; week: number; later: number }      // open, not done — drive chips and badges
  waitingQuotes: { projectId; quotationNo; revision; accountShort; netAmount: Money; currency; waitingDays: number }[]  // > 7 days = red
  goneQuiet:     { projectId; name; accountShort; quietDays: number; expected: Money; currency; progress; progressLabel }[]
}
type TaskRow = { id; title; context: string /* "Bangkok Glass · Dispensing system — Line 3 · In progress" */;
                 dueDate; dueLabel: string /* "2 days late" | "Today" | "Thu 5 Nov" */; status; isReorder: boolean;
                 ownerName?: string /* only when owner ≠ me */ }
```

Sort: `due_date, id`. "This week" = Monday–Sunday of today (Asia/Bangkok). Paused reorder follow-ups are excluded.

### 3.2 Projects list — `listProjects(params): Page<ProjectRow>`

| Param | Values |
|---|---|
| `q` | project name, **`project_no`**, account name, **any QUO number on the project** |
| `status` | `open` (default) · `won` · `lost` · `all` — response includes `statusCounts` for the chips/pill |
| `stage` | `early` 10–30 · `mid` 40–60 · `late` 70–90 · `done` 100 |
| `type` | `consumable` · `equipment` · `part` · `service` |
| `account` | account id |
| `owner` | `me` (default for a salesperson) · `all` · user id |
| `close` | `overdue` (open, date passed) · `month` (this calendar month) · `quarter` (next 90 days) · `none` (no date) |
| `quiet` | `1` = open and no activity ≥ 14 days |
| `waiting` | `1` = latest issued quotation waiting > 7 days |

Sort: `expected_close_date NULLS LAST, name`.

```ts
type ProjectRow = { id; projectNo; name; accountId; accountShort; type; progress; progressLabel; status;
                    quoted?: Money; quotedCurrency?; expected?: Money; currency; closeDate?; ownerName }
```

### 3.3 Project — `getProject(id)`

Returns the header, the three money figures, the Tasks | People block and the tab contents in one call (five users, a few dozen rows per project — one round trip beats five).

```ts
{
  id; projectNo; name; description?; type; progress; progressLabel; status; account: { id; name; short }
  canEdit: boolean                                                 // §2
  owner; leadSource?; expectedCloseDate?; currency
  lost?: { reason; competitor?; note?; atProgress }               // status = lost
  followup?: { intervalDays; paused: boolean; nextDue?: Date }    // won consumable
  money: { quoted?: { amount: Money; basis: string /* "QUO69061-R2 · net" */ }
           expected?: { amount: Money; weighted: Money }
           ordered: { amount: Money; poCount: number } }
  tasks:  { groups: { late; today; week; later }: TaskRow[]; openCount; lateCount }   // cancelled excluded
  people: { id; name; role?; phone?; email?; isMain: boolean }[]                      // account's people, main first
  quotations: { id; label /* "QUO69061" | "QUO69061-R2" | "Draft quotation" */; status; issuedAt?; validityText?;
                net: Money; currency; waitingDays?; canRevise: boolean; hasDraft: boolean }[]
  orders: { id; poNumber; poDate; amount: Money; currency; sourceQuotation?: string; isVoid }[]
  documents: { id; title; type; issueDate?; generated: boolean; uploadedBy?: string }[]   // not paged
}
```

**Activity is separate** because it pages: `getProjectActivity(id, { kind, page })`, where `kind` is `all` · `meetings` · `quotations` · `status` · `po` · `tasks`, 10 per page, newest first ("Load older"). It is a `UNION ALL` over `meeting` (via `meeting_project`), `project_history`, `quotation` (issued), `order`, `task` (completed and due today). Each item is `{ date; who?; icon; title; detail?; tone? }`.

### 3.4 Accounts list — `listAccounts(params): Page<AccountRow>`

| Param | Values |
|---|---|
| `q` | name, tax ID, province, **a person's name or phone** at the account |
| `open` | `yes` (has open projects) · `no` |
| `province` | province string (distinct values returned as `provinceOptions`) |
| `lastVisit` | `30` · `60` · `90` = no completed meeting in that many days (includes never) · `never` |
| `owner` | `me` · user id |

Sort: `name`. `AccountRow = { id; name; province?; ownerName?; peopleCount; openProjects; lastVisitDays?: number | null }`.

### 3.5 Account — `getAccount(id)`

`{ id; name; types; province?; address?; mapUrl?; taxId?; taxBranch?; defaultCurrency; paymentTerm?; owner?; stats: { openProjects; weightedPipeline: Money[] /* per currency */; lastVisitDays? }; people[]; projects[] (ProjectRow); openTasks: TaskRow[]; meetings[]; documents: { id; title; type; issueDate?; generated: boolean; uploadedBy?: string; projectId?; projectName? }[] /* not paged; the account's own and its projects' */ }`. Weighted pipeline is per currency, never summed across currencies.

### 3.6 Meetings list — `listMeetings(params): Page<MeetingRow>`

| Param | Values |
|---|---|
| `q` | title, account, attendee name |
| `when` | `upcoming` (default: planned, date ≥ today, soonest first) · `past` (everything else, newest first) · `all` (upcoming then past) |
| `scope` | `mine` · `all` · user id. Anyone may choose; default `mine` (manager: `all`) |
| `status` | `planned` · `completed` · `cancelled` · `no_show` · `stale` (= *Not updated*: planned, date passed) |
| `account` | account id |
| `range` | `week` · `month` · `last30` · `last90` (on `meeting_date`) |
| `visitType` | `visit_type` picklist code |

Returns `statusCounts: { upcoming; past; all }` for the When pill/chips.

```ts
type MeetingRow = { id; title; accountShort?; visitType?; date; start?; hours?; ownerName?; /* when scope ≠ mine */
                    status; tag: { text: string; tone } /* "Not updated" amber */ }
```

`getMeeting(id)` → `{ …, visitType?, agenda?, outcome?, location?, endTime (derived), account?, projects[], attendees[], canEdit }`.

### 3.7 Global search — `search({ q, kind, page })`

`kind`: `all` (default) · `quotation` · `account` · `project` · `person` · `item` · `document`.

| Kind | Matches | Opens |
|---|---|---|
| quotation | `quotation_no` (partial: "QUO6905") | project, Quotes tab |
| account | name, tax ID | account |
| project | name, `project_no` (partial: "PRJ-2569-00") | project |
| person | name, phone, mobile | their account |
| item | line `item_code` / `item_name` → the QUO numbers it appears on | narrows search to that QUO |
| document | `original_filename` | its project's Documents tab, or the account's when it has no project |

`kind = all` returns `{ counts: Record<Kind, number>; groups: { kind; rows (max 5) }[] }`. A single kind returns `Page<SearchRow>`. Item search reads only `item_code`/`item_name`, **never** price or cost columns.

### 3.8 Quotation — `getQuotation(id, { view })`

| `view` | Who | Contains |
|---|---|---|
| `client` | phone, PDF preview, quote dialog header | Header, terms, lines (code, name, qty, unit, unit price, amount, components), totals. **No cost, margin or FX rate** — a separate DTO, not a filtered one |
| `builder` | desktop builder and quote dialog | `client` + `costCurrency`, `fxRate`, per-line `unitCost`, `lineMargin%`, `totalCost`, `totalMargin`, `marginPct`, `marginWarnPct` |

The builder must never be rendered from a `client` DTO "with extras": two builders, two shapes, one test (§6).

### 3.9 Reports — `getReport(name, params)`

`name`: `pipeline` · `winloss` · `margin` · `activity` · `followup` · `spares`. Params: `period` (`month` = last 31 days · `quarter` = last 3 months · `year` = last 12 months · none = all time), `owner`, `type`. Tables page at 25. `margin` is desktop and manager-or-owner only (it carries cost). Who sees what: R1, decided 2026-12-08 (§2). CSV is a Route Handler (§5) that runs the same query **unpaged**.

### 3.10 Pickers and options

`getOptions(kind)` for selects: picklists (active only, sorted), `accounts` (id, name), `projects?account=` (open + won, for the task and order forms), `people?account=` (for Contact / Attention / attendees), `users` (active — the task assignee picker and attendees), `visit_type`. Small enough to load with the form; no paging.

---

## 4. Actions (writes)

Each entry: **input** → **effects** (in one transaction) → **returns**. Required inputs are marked `*`. Validation messages are the form's.

### 4.1 Tasks

| Action | Input | Effects | Returns |
|---|---|---|---|
| `createTask` | `title*`, `description`, `dueDate*` (form sends Today / Tomorrow / This week / a date → resolved client-side to a date), `accountId`, `projectId`, `personId`, `typeCode`, `assigneeUserId` (default caller; any active user) | If `projectId` set: `account_id` := project's account (composite FK holds). `personId` must belong to that account | `{ id }`, toast "Task added · due …" |
| `updateTask` | `id*`, `expectedUpdatedAt*`, the same fields, `status` — assignee, creator or manager | Status rules: → `done` sets `completed_date = today` (and runs the follow-up rule below); leaving `done` clears it; `cancelled` allowed from any. **Status changes only here, plus the two below** | `{ previous }` for Undo |
| `completeTask` | `id*` | `status = done`, `completed_date = today`. **If the task is an auto reorder follow-up** and the project is consumable, won, has an interval and is not paused: create the next follow-up due `today + interval` (`recurrence_parent_task_id` = this) | `{ nextFollowup?: { id; dueDate } }` — toast "Done. Next reorder follow-up Sat 19 Dec" |
| `reopenTask` | `id*` | Undo of complete: `status = open` (or the previous status), clear `completed_date`, **delete the follow-up it created** if still open and untouched | — |

### 4.2 Accounts and people

| Action | Input | Effects |
|---|---|---|
| `createAccount` | `name*`, `province`, `address`, `mapUrl` (https only), `taxId`, `taxBranch`, `firstContact?: { name*, position, phone }` | `types = {client}`, `default_currency = THB`, `owner = caller`. Duplicate name (case-insensitive) → `CONFLICT` "This account already exists". Creates the person as primary if given |
| `updateAccount` | `id*`, `expectedUpdatedAt*`, `name*`, `province`, `address`, `mapUrl`, `taxId`, `taxBranch`, `defaultCurrency`, `paymentTerm` | Same duplicate rule, excluding itself. **Never touches issued quotations** (they hold a snapshot) |
| `createPerson` / `updatePerson` | `accountId*` (create) / `id*`, `name*`, `position`, `phone`, `email` | — |

### 4.3 Projects

| Action | Input | Effects |
|---|---|---|
| `createProject` | **either** `accountId` **or** `newAccountName` *, `name*`, `type*`, `description`, `contact?: { name*, phone }` | Inline account create (same rules as `createAccount`) in the same transaction. Allocates `project_no` (data model §6.5). `progress = 10`, `status = open`, `currency` = account default, `owner = caller`. History: `progress null→10`. Returns `{ id, projectNo }` |
| `updateProjectDetails` | `id*`, `expectedUpdatedAt*`, `name*`, `description`, `type*`, `primaryPersonId`, `expectedAmount` (string), `currency`, `expectedCloseDate`, `leadSourceCode` | History row `details` listing changed columns. **Cannot** change progress or status. Changing `type` away from consumable clears interval only if no open follow-up exists, else `PRECONDITION` |
| `moveProject` | `id*`, `expectedUpdatedAt*`, `status*` (`open`/`won`/`lost`), `progress` (when not lost), `wonAmount*` (when → won), `lostReason*` (free text, when lost), `competitor`, `lostNote`, `followupIntervalDays*` (when → won and consumable; 5–365, step 5) | Lost: **progress is not changed** (lost-at-stage). History rows for every changed field. → won + consumable: set interval, create the first auto follow-up due `today + interval` |
| `reassignProject` | `id*`, `ownerUserId*` | **Manager only.** History row `details` |
| `pauseFollowup` / `resumeFollowup` | `id*` | Toggle `followup_paused`. Paused follow-ups vanish from My Tasks (query rule), are not deleted. History row `followup` |

**Progress → 50 offer after issue** is a plain `moveProject` call from the dialog. It is never applied silently.

### 4.4 Orders (PO)

| Action | Input | Effects |
|---|---|---|
| `logOrder` | `projectId*`, `poNumber*`, `amount*` (> 0), `poDate*` (default today), `sourceQuotationId` (an issued revision of this project) | `currency` = project currency. **Follow-up rule:** if consumable + won + interval + not paused → move the single open auto follow-up (or create one) to `poDate + interval`. Activity: "PO … logged · ฿…" | 
| `voidOrder` | `id*`, `reason*` | `is_void = true` (never delete). Re-derive the follow-up from the latest non-void `po_date` |

### 4.5 Documents

Upload is two steps because files exceed the Server Action body limit (G4):

1. `POST /api/upload` (§5) per file → `{ uploadId, originalFilename, size }` (stored in a temp area, expires in 1 h).
2. `fileDocuments({ accountId*, projectId, uploadIds*[] (≥ 1), typeCode* (any `document_type` except quotation), issueDate })` → one `document` row per file. `projectId` is optional; when given, `account_id` is taken from the project and a different `accountId` is a `VALIDATION` error ([ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md)). Toast "2 documents filed to the project" or "… to the account".

Quotation PDFs are never uploaded; they are created by `issueQuotation`.

### 4.6 Meetings

| Action | Input | Effects |
|---|---|---|
| `logMeeting` | `title*`, `accountId`, `projectIds[]` (if `accountId` is set, each must belong to it), `visitTypeCode`, `agenda`, `outcome`, `date*`, `start`, `durationHours` (0.5 steps, max 12), `location`, `personIds[]`, `userIds[]`, `status*` (default `planned`) | `owner = caller`, inserted as an internal attendee. End time is not stored. Returns `{ id }`. **Idempotent by `clientRequestId`**: the phone retries after a dropped connection and must not create two meetings |
| `updateMeeting` | `id*`, `expectedUpdatedAt*`, same fields | Owner or manager. Replaces project and attendee links |
| `completeMeeting` | `id*` | Owner or manager. `status = completed` |

Expenses are Phase 2 ([ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md)): no expense action, filter or field in Phase 1.

### 4.7 Quotations

All quotation writes are **desktop-only screens**, but the actions do not check the device: the rule is that phone DTOs never carry cost (§3.8).

| Action | Input | Effects |
|---|---|---|
| `createDraftQuotation` | `projectId*` | If the project already has a draft, **return it** (no second draft). Else create: currency from account, `cost_currency = EUR`, VAT on when THB, attention = main contact, payment and validity defaults, one empty line. `quotation_no = null` |
| `saveDraft` | `id*`, `expectedUpdatedAt*`, header fields, `lines[]` (`code`, `name`, `qty`, `unitCode`, `unitPrice`, `discountType` (`amount`/`percent`), `discountValue`, `unitCost`, `components[]`) | Draft only, else `PRECONDITION`. **Server recomputes every total** with `lib/quotations/totals.ts`; client numbers are ignored |
| `reviseQuotation` | `id*` (an issued revision) | If a draft of this `quotation_no` exists, **return it**. Else deep-copy into `revision + 1`, status `draft`. The issued one stays `issued` until the new one issues | 
| `issueQuotation` | `id*`, `expectedUpdatedAt*` | Preconditions, each a `PRECONDITION` with the builder's wording: ≥ 1 line with name and price · rate set when `cost_currency ≠ currency` · **account has an address** ("Add the client's address on the account first") · attention person set. Then, in one transaction: allocate `QUO#####` if new (§6.5 of data model) · snapshot bill-to · freeze rate and totals · `status = issued`, `issued_at`, `quotation_date = today` · previous issued revision → `superseded` · `project.quoted_value` · render PDF and file it as a generated `document` · history/activity row. Returns `{ quotationNo, revision, documentId, offerProgress50: project.progress < 50 && status = open }` |
| `deleteDraft` | `id*` | Drafts only. Consumes no number |

Supporting reads: `GET /api/items?q=` (autocomplete) and `GET /api/quotations/:id/pdf` (preview and download), see §5. Snippets come from `getOptions('note_snippet')`; inserting one is client-side text, saved by `saveDraft`.

### 4.8 Admin

| Action | Input | Notes |
|---|---|---|
| `addPicklistValue` | `kind*`, `label*` | `code` derived from label; unique per kind. Available in forms immediately |
| `retirePicklistValue` / `reorderPicklist` | `id*` / `kind*, ids[]*` | Retire, never delete: old records still render |
| `updateCompany` | company fields, `marginWarnPct` | `quotation_number_next` is **read-only here** (seeded once; changing it risks duplicate numbers) |
| `saveSnippet` / `retireSnippet` | `id?`, `title*`, `category*`, `body*` | — |
| `inviteUser` / `updateUser` | `email*`, `name*`, `role*`, `phoneMobile` | Better Auth. No email in Phase 1: the manager shares the first password |
| `resetUserPassword` | `userId*` | **Manager only.** Sets a temporary password shown once; the user must change it at next sign-in. Replaces email-based reset (N5) |
| `changeOwnPassword` | `password*`, `repeat*` (8–128 characters) | Any signed-in user; forced while `must_change_password` is set (every page redirects to `/change-password`). Clears the flag and ends the user's other sessions |
| `getAuditLog` *(read)* | `table`, `rowId`, `userId`, `page` | **Manager only.** Paged, newest first |

### 4.9 List state

`saveListState({ list*, value* })` — debounced from the client when filters change. `list` ∈ `tasks`, `projects`, `accounts`, `meetings`, `reports`, `pageSize`. Stored in `user_setting`.

---

## 5. Route Handlers

| Method + path | Auth | Purpose |
|---|---|---|
| `POST /api/upload` | session | Multipart, **one file**, ≤ 10 MB, MIME allowlist (pdf, jpg, png, heic, xlsx, docx). Images resized on arrival. Returns `{ uploadId }` |
| `GET /api/media/[...path]` | session | Serves documents and line images. Session required: an unguessable path is not access control |

**Upload details (phase 4).** The type is decided by the file's first bytes, not the name or the browser's claim; `.xlsx`/`.docx` are ZIPs, so for those the name decides between the two. JPG and PNG are re-encoded (EXIF rotation, longest side ≤ 2400 px). HEIC is stored as sent: the server's image library cannot decode it. Pending uploads live in `MEDIA_ROOT/tmp` for an hour, can be claimed only by the person who uploaded them, and are purged by the daily cron. Filed documents go to `documents/YYYY/MM/<uuid>.<ext>`. Media responses send `nosniff`, `Cache-Control: private, no-store` and the original file name (UTF-8, RFC 6266); `?download=1` forces a download.
| `GET /api/quotations/:id/pdf?download=1&lang=th` | session | Renders through the PDF service from `lib/pdf/context.ts` (whitelist). Drafts get a "DRAFT" watermark. Issued revisions serve the **filed** PDF, never a re-render. `lang=th` prints dates in B.E. (`15 สิงหาคม 2569`); English, the default, in C.E. (`15 August 2026`) ([ADR-0055](decisions/0055-buddhist-era-years-in-the-app.md)) |
| `GET /api/items?q=` | session | Autocomplete, ≥ 2 chars, max 8: `{ code; name; unitCode; lastUnitPrice; lastCurrency; lastUnitCost; lastCostCurrency; componentCount; components[] }`. **Desktop builder only.** Cost fields are why this is not exposed to a phone screen |
| `GET /api/reports/:name.csv?…` | session (+ margin rule) | Same params as `getReport`, unpaged, UTF-8 with BOM (Excel + Thai). Dates ISO C.E. The file name carries the filters: `pipeline-everyone-equipment-quarter-2026-12-16.csv` |
| `POST /api/cron/followups` | bearer `CRON_SECRET`, bound to 127.0.0.1 | Daily 01:15. Makes sure each eligible project has exactly one open follow-up (the unique index guards it); never creates a second |

---

## 6. Tests the API must pass

Added to tech stack §9:

1. **Every action rejects** an unauthenticated caller and, for §2 rules, an unauthorised one, called directly (not through the UI).
2. **Client DTO leak test:** `getQuotation(…, { view: 'client' })`, the phone project DTO and `/api/quotations/:id/pdf` contain none of the cost sentinels.
3. **Edit-rights test:** as a salesperson, every update action on someone else's project, task, meeting, quotation and order returns `FORBIDDEN_ACTION` and changes nothing; the same call as a manager succeeds; account edits succeed for anyone and write an `audit_log` row.
4. **Follow-up invariants:** complete → next due = today + interval; `logOrder` moves the open follow-up to `poDate + interval`; void restores from the previous PO; never two open follow-ups per project.
5. **Issue is atomic:** a PDF-service failure leaves the draft a draft and consumes no number.
6. **Task/project/account consistency:** a task with project P always has `account_id = P.account_id`.
7. **Paging totals match filters** for every list in §3.

---

## 7. Open questions

P1 and P2 are resolved by [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md) (§2). Still open, tracked in [`05-open-items.md`](05-open-items.md):

| # | Question | Default if unanswered |
|---|---|---|
| — | Does the phone ever need to *create* an order without a project? | No: it requires `projectId`. (Documents may file to an account only: [ADR-0056](decisions/0056-documents-file-to-an-account-or-a-project.md)) |
