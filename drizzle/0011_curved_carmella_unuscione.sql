ALTER TABLE "measurements" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "source_event_id" text;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "payload_hash" text;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "intake_flags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "measurements" ADD COLUMN "created_by_service" text;--> statement-breakpoint
UPDATE "measurements" SET
	"source" = 'legacy',
	"source_event_id" = 'legacy:' || "id"::text,
	"payload_hash" = md5("original_payload"::text),
	"created_by_service" = CASE WHEN "created_by" IS NULL THEN 'legacy-migration' ELSE NULL END;--> statement-breakpoint
ALTER TABLE "measurements" ALTER COLUMN "source" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "measurements" ALTER COLUMN "source_event_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "measurements" ALTER COLUMN "payload_hash" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurements_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurement_supersedes_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."measurements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurement_source_event" UNIQUE("group_id","participant_id","source","source_event_id");--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurement_superseded_once" UNIQUE("supersedes_id");--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurement_actor_attribution" CHECK (("measurements"."created_by" is not null)::int + ("measurements"."created_by_service" is not null)::int = 1);
