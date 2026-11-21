CREATE TABLE "participant_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"participant_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"marker" text NOT NULL,
	"expires_on" date NOT NULL,
	"deduplication_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dismissed_at" timestamp with time zone,
	CONSTRAINT "participant_notices_deduplication_key_unique" UNIQUE("deduplication_key"),
	CONSTRAINT "participant_notice_kind" CHECK ("participant_notices"."kind" in ('warning','expired'))
);
--> statement-breakpoint
ALTER TABLE "participant_notices" ADD CONSTRAINT "participant_notices_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_notices" ADD CONSTRAINT "participant_notices_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "participant_notice_open_idx" ON "participant_notices" USING btree ("participant_id","dismissed_at");