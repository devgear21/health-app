CREATE TABLE "authorization_failures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid,
	"user_id" uuid,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "authorization_failure_reason" CHECK ("authorization_failures"."reason" in ('unauthenticated','inactive_membership','missing_role'))
);
--> statement-breakpoint
ALTER TABLE "authorization_failures" ADD CONSTRAINT "authorization_failures_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "authorization_failures" ADD CONSTRAINT "authorization_failures_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "authorization_failure_operations_idx" ON "authorization_failures" USING btree ("group_id","occurred_at");