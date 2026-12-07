-- v1.3 / v1.4 tightening, after the 0003 backfills. Expenses leave Phase 1
-- (ADR-0053 N11). Refuse to drop meeting.mode if 0003 left a meeting unmapped.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "meeting" WHERE "visit_type_id" IS NULL AND "mode" IS NOT NULL) THEN
    RAISE EXCEPTION 'meeting.mode has values with no visit_type picklist row; map them before dropping mode';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "expense" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "expense" CASCADE;--> statement-breakpoint
ALTER TABLE "document" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting" ALTER COLUMN "owner_user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ALTER COLUMN "project_no" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "task" ALTER COLUMN "due_date" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting" DROP COLUMN "mode";