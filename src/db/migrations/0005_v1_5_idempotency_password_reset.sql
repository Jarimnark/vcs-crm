ALTER TABLE "meeting" ADD COLUMN "client_request_id" varchar(64);--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "meeting_client_request_uq" ON "meeting" USING btree ("owner_user_id","client_request_id") WHERE "meeting"."client_request_id" IS NOT NULL;