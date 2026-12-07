CREATE TABLE "audit_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"table_name" varchar(40) NOT NULL,
	"row_id" varchar(64) NOT NULL,
	"action" varchar(10) NOT NULL,
	"changes" jsonb,
	"changed_by_id" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_setting" (
	"user_id" text NOT NULL,
	"key" varchar(60) NOT NULL,
	"value" jsonb NOT NULL,
	CONSTRAINT "user_setting_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "task" DROP CONSTRAINT "task_done_has_date";--> statement-breakpoint
ALTER TABLE "document" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ALTER COLUMN "project_no" SET DATA TYPE varchar(20);--> statement-breakpoint
ALTER TABLE "quotation" ALTER COLUMN "quotation_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "province" varchar(100);--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "map_url" varchar(500);--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "margin_warn_pct" numeric(5, 2) DEFAULT '15.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "project_number_prefix" varchar(10) DEFAULT 'PRJ' NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "project_number_year" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "project_number_next" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN "account_id" bigint;--> statement-breakpoint
ALTER TABLE "meeting" ADD COLUMN "visit_type_id" bigint;--> statement-breakpoint
ALTER TABLE "meeting" ADD COLUMN "owner_user_id" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_changed_by_id_user_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_setting" ADD CONSTRAINT "user_setting_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_row_idx" ON "audit_log" USING btree ("table_name","row_id","changed_at");--> statement-breakpoint
CREATE INDEX "audit_log_user_idx" ON "audit_log" USING btree ("changed_by_id","changed_at");--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting" ADD CONSTRAINT "meeting_visit_type_id_picklist_id_fk" FOREIGN KEY ("visit_type_id") REFERENCES "public"."picklist"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting" ADD CONSTRAINT "meeting_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_id_account_uq" UNIQUE("id","account_id");--> statement-breakpoint
-- Backfill: a project-linked task carries its project's account (02 §8.1),
-- so the composite FK below holds for existing rows.
UPDATE "task" t SET "account_id" = p."account_id" FROM "project" p
 WHERE t."project_id" = p."id" AND t."account_id" IS DISTINCT FROM p."account_id";--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_project_account_fk" FOREIGN KEY ("project_id","account_id") REFERENCES "public"."project"("id","account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_province_idx" ON "account" USING btree ("province");--> statement-breakpoint
CREATE UNIQUE INDEX "account_name_ci" ON "account" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "document_account_type_idx" ON "document" USING btree ("account_id","doc_type_id","issue_date");--> statement-breakpoint
CREATE INDEX "meeting_owner_date_idx" ON "meeting" USING btree ("owner_user_id","meeting_date");--> statement-breakpoint
CREATE INDEX "meeting_status_date_idx" ON "meeting" USING btree ("status","meeting_date");--> statement-breakpoint
CREATE UNIQUE INDEX "project_no_uq" ON "project" USING btree ("project_no");--> statement-breakpoint
CREATE UNIQUE INDEX "quotation_one_open_revision" ON "quotation" USING btree ("quotation_no") WHERE "quotation"."status" = 'draft' AND "quotation"."quotation_no" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "quotation_one_new_draft_per_project" ON "quotation" USING btree ("project_id") WHERE "quotation"."status" = 'draft' AND "quotation"."quotation_no" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "task_one_open_followup" ON "task" USING btree ("project_id") WHERE "task"."is_auto_generated" AND "task"."status" IN ('open', 'in_progress');--> statement-breakpoint
CREATE INDEX "task_status_due_idx" ON "task" USING btree ("status","due_date");--> statement-breakpoint
CREATE INDEX "task_account_due_idx" ON "task" USING btree ("account_id","due_date") WHERE "task"."account_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_map_url_https" CHECK ("account"."map_url" IS NULL OR "account"."map_url" ~ '^https://');--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_generated_on_project" CHECK (NOT "document"."is_generated" OR "document"."project_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "meeting" ADD CONSTRAINT "meeting_duration_positive" CHECK ("meeting"."duration_hours" IS NULL OR "meeting"."duration_hours" > 0);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_won_consumable_interval" CHECK (NOT ("project"."status" = 'won' AND "project"."type" = 'consumable') OR "project"."followup_interval_days" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_interval_range" CHECK ("project"."followup_interval_days" IS NULL OR "project"."followup_interval_days" BETWEEN 5 AND 365);--> statement-breakpoint
-- Backfill: an issued quotation carries its client snapshot (02 §6.1). Rows
-- issued before the snapshot was enforced copy it from the account now; a row
-- whose account has no address still fails the CHECK below, on purpose.
UPDATE "quotation" q SET
  "bill_to_name" = COALESCE(q."bill_to_name", a."name"),
  "bill_to_address" = COALESCE(q."bill_to_address", a."address"),
  "bill_to_tax_id" = COALESCE(q."bill_to_tax_id", a."tax_id"),
  "bill_to_branch" = COALESCE(q."bill_to_branch", a."tax_branch"),
  "quotation_date" = COALESCE(q."quotation_date", (q."issued_at" AT TIME ZONE 'Asia/Bangkok')::date)
  FROM "project" p JOIN "account" a ON a."id" = p."account_id"
 WHERE p."id" = q."project_id" AND q."status" <> 'draft';--> statement-breakpoint
ALTER TABLE "quotation" ADD CONSTRAINT "quotation_issued_printables" CHECK ("quotation"."status" = 'draft' OR ("quotation"."quotation_date" IS NOT NULL AND "quotation"."bill_to_name" IS NOT NULL AND "quotation"."bill_to_address" IS NOT NULL));--> statement-breakpoint
-- Backfill: completed_date is set if and only if the task is done (v1.2).
UPDATE "task" SET "completed_date" = NULL WHERE "status" <> 'done' AND "completed_date" IS NOT NULL;--> statement-breakpoint
UPDATE "task" SET "completed_date" = ("updated_at" AT TIME ZONE 'Asia/Bangkok')::date
 WHERE "status" = 'done' AND "completed_date" IS NULL;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_done_iff_date" CHECK (("task"."status" = 'done') = ("task"."completed_date" IS NOT NULL));--> statement-breakpoint

-- ===========================================================================
-- Hand-written (v1.3 / v1.4 backfills and search indexes). Drizzle does not
-- model these; they are not in the snapshot, so later diffs ignore them.
-- ===========================================================================

-- Visit types (v1.3): the four values the old fixed `meeting.mode` allowed.
INSERT INTO "picklist" ("kind", "code", "label", "sort_order") VALUES
  ('visit_type', 'client_site', 'Client site', 1),
  ('visit_type', 'office', 'Office', 2),
  ('visit_type', 'online', 'Online', 3),
  ('visit_type', 'phone', 'Phone', 4)
ON CONFLICT ("kind", "code") DO NOTHING;--> statement-breakpoint

-- meeting.mode → visit_type_id. Every mode value maps to one of the rows above;
-- 0004 drops `mode` and refuses to run if any meeting is left unmapped.
UPDATE "meeting" m SET "visit_type_id" = pl."id"
  FROM "picklist" pl
 WHERE pl."kind" = 'visit_type' AND pl."code" = m."mode" AND m."visit_type_id" IS NULL;--> statement-breakpoint

-- meeting.owner_user_id: who logged it. Falls back to the earliest user when
-- the creator was deleted; 0004 makes it NOT NULL.
UPDATE "meeting" SET "owner_user_id" = "created_by_id" WHERE "owner_user_id" IS NULL;--> statement-breakpoint
UPDATE "meeting" SET "owner_user_id" = (SELECT "id" FROM "user" ORDER BY "created_at", "id" LIMIT 1)
 WHERE "owner_user_id" IS NULL;--> statement-breakpoint

-- document.account_id (ADR-0056): every existing document is on a project.
UPDATE "document" d SET "account_id" = p."account_id" FROM "project" p
 WHERE d."project_id" = p."id" AND d."account_id" IS NULL;--> statement-breakpoint

-- task.due_date becomes NOT NULL in 0004. A task without one is given the day
-- it was created (Bangkok) — an invented date, recorded here on purpose.
UPDATE "task" SET "due_date" = ("created_at" AT TIME ZONE 'Asia/Bangkok')::date WHERE "due_date" IS NULL;--> statement-breakpoint

-- project_no (v1.3): PRJ-<B.E. year>-NNNN, numbered by creation order within
-- each Bangkok year. Rows that already carry a number keep it.
WITH numbered AS (
  SELECT p."id",
         EXTRACT(YEAR FROM (p."created_at" AT TIME ZONE 'Asia/Bangkok'))::int AS y,
         ROW_NUMBER() OVER (
           PARTITION BY EXTRACT(YEAR FROM (p."created_at" AT TIME ZONE 'Asia/Bangkok'))
           ORDER BY p."created_at", p."id"
         ) AS n
    FROM "project" p
   WHERE p."project_no" IS NULL
)
UPDATE "project" p
   SET "project_no" = 'PRJ-' || (numbered.y + 543) || '-' || LPAD(numbered.n::text, 4, '0')
  FROM numbered
 WHERE p."id" = numbered."id";--> statement-breakpoint

-- Counter continues after the highest number used in the current year.
UPDATE "company" c SET
  "project_number_year" = EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Bangkok'))::int,
  "project_number_next" = COALESCE((
    SELECT MAX(SPLIT_PART(p."project_no", '-', 3)::int) + 1
      FROM "project" p
     WHERE p."project_no" ~ ('^PRJ-' || (EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Bangkok'))::int + 543) || '-[0-9]+$')
  ), 1)
 WHERE c."id" = 1;--> statement-breakpoint

-- Search indexes (v1.2 §13): trigram on what global search and the list
-- filters match. pg_trgm was created in 0000.
CREATE INDEX IF NOT EXISTS "project_name_trgm" ON "project" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_no_trgm" ON "project" USING gin ("project_no" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "quotation_no_trgm" ON "quotation" USING gin ("quotation_no" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_filename_trgm" ON "document" USING gin ("original_filename" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "person_phone_trgm" ON "person" USING gin ("phone" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "person_mobile_trgm" ON "person" USING gin ("mobile" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_title_trgm" ON "task" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meeting_title_trgm" ON "meeting" USING gin ("title" gin_trgm_ops);
