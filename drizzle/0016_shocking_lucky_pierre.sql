CREATE TYPE "public"."publication_state" AS ENUM('published', 'superseded', 'unpublished');--> statement-breakpoint
CREATE TYPE "public"."season_mode" AS ENUM('simulation', 'official');--> statement-breakpoint
ALTER TABLE "scoring_configs" DROP CONSTRAINT "config_hash";--> statement-breakpoint
ALTER TABLE "scoring_configs" ADD COLUMN "effective_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "mode" "season_mode" DEFAULT 'simulation' NOT NULL;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "baseline_starts_on" date;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "baseline_ends_on" date;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "endpoint_starts_on" date;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "endpoint_ends_on" date;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "activated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
UPDATE "seasons" SET "baseline_starts_on" = "starts_on", "baseline_ends_on" = "starts_on", "endpoint_starts_on" = "ends_on", "endpoint_ends_on" = "ends_on";--> statement-breakpoint
ALTER TABLE "seasons" ALTER COLUMN "baseline_starts_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "seasons" ALTER COLUMN "baseline_ends_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "seasons" ALTER COLUMN "endpoint_starts_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "seasons" ALTER COLUMN "endpoint_ends_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "scoring_configs" ADD CONSTRAINT "config_group_hash" UNIQUE("group_id","content_hash");--> statement-breakpoint
ALTER TABLE "scoring_configs" ADD CONSTRAINT "config_freeze_state" CHECK (("scoring_configs"."state" = 'frozen' and "scoring_configs"."frozen_at" is not null and "scoring_configs"."effective_from" is not null) or ("scoring_configs"."state" = 'draft' and "scoring_configs"."frozen_at" is null and "scoring_configs"."effective_from" is null));--> statement-breakpoint
ALTER TABLE "seasons" ADD CONSTRAINT "season_windows" CHECK ("seasons"."baseline_starts_on" >= "seasons"."starts_on" and "seasons"."baseline_ends_on" >= "seasons"."baseline_starts_on" and "seasons"."endpoint_starts_on" > "seasons"."baseline_ends_on" and "seasons"."endpoint_ends_on" >= "seasons"."endpoint_starts_on" and "seasons"."endpoint_ends_on" <= "seasons"."ends_on");
