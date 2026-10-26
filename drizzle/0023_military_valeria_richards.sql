CREATE TYPE "public"."deletion_request_outcome" AS ENUM('approved_for_execution', 'retained_under_exception', 'request_invalid');--> statement-breakpoint
CREATE TYPE "public"."deletion_request_state" AS ENUM('pending', 'resolved');--> statement-breakpoint
CREATE TABLE "deletion_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"reason" text NOT NULL,
	"state" "deletion_request_state" DEFAULT 'pending' NOT NULL,
	"outcome" "deletion_request_outcome",
	"resolution_rationale" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deletion_request_resolution" CHECK (("deletion_requests"."state" = 'pending' and "deletion_requests"."outcome" is null and "deletion_requests"."resolution_rationale" is null and "deletion_requests"."resolved_by" is null and "deletion_requests"."resolved_at" is null) or ("deletion_requests"."state" = 'resolved' and "deletion_requests"."outcome" is not null and "deletion_requests"."resolution_rationale" is not null and "deletion_requests"."resolved_by" is not null and "deletion_requests"."resolved_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "deletion_requests" ADD CONSTRAINT "deletion_requests_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deletion_requests" ADD CONSTRAINT "deletion_requests_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deletion_requests" ADD CONSTRAINT "deletion_requests_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deletion_requests" ADD CONSTRAINT "deletion_requests_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deletion_request_group_state_idx" ON "deletion_requests" USING btree ("group_id","state","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "deletion_request_one_pending_participant" ON "deletion_requests" USING btree ("participant_id") WHERE "deletion_requests"."state" = 'pending';