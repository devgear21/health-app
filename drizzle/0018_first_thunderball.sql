CREATE TABLE "publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"state" "publication_state" DEFAULT 'published' NOT NULL,
	"manifest" jsonb NOT NULL,
	"manifest_hash" text NOT NULL,
	"reason" text NOT NULL,
	"published_by" uuid NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"supersedes_id" uuid,
	"unpublished_by" uuid,
	"unpublished_at" timestamp with time zone,
	"unpublish_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "publication_season_sequence" UNIQUE("season_id","sequence"),
	CONSTRAINT "publication_run_once" UNIQUE("run_id"),
	CONSTRAINT "publication_unpublish_state" CHECK (("publications"."state" = 'unpublished' and "publications"."unpublished_at" is not null and "publications"."unpublished_by" is not null and "publications"."unpublish_reason" is not null) or ("publications"."state" <> 'unpublished' and "publications"."unpublished_at" is null and "publications"."unpublished_by" is null and "publications"."unpublish_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_run_id_calculation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."calculation_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_unpublished_by_user_id_fk" FOREIGN KEY ("unpublished_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publication_supersedes_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."publications"("id") ON DELETE no action ON UPDATE no action;