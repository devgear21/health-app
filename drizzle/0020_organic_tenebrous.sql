CREATE TABLE "badge_awards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"badge_key" text NOT NULL,
	"marker" text NOT NULL,
	"title" text NOT NULL,
	"explanation" text NOT NULL,
	"criteria_version" text NOT NULL,
	"awarded_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badge_award_run_participant_key_marker" UNIQUE("run_id","participant_id","badge_key","marker"),
	CONSTRAINT "badge_award_key" CHECK ("badge_awards"."badge_key" in ('verified_completion','healthy_maintenance','personal_best','marker_achievement'))
);
--> statement-breakpoint
ALTER TABLE "badge_awards" ADD CONSTRAINT "badge_awards_run_id_calculation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."calculation_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_awards" ADD CONSTRAINT "badge_awards_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "badge_award_participant_idx" ON "badge_awards" USING btree ("participant_id","awarded_at");