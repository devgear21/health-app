ALTER TABLE "seasons" DROP CONSTRAINT "season_windows";--> statement-breakpoint
ALTER TABLE "seasons" DROP COLUMN "endpoint_starts_on";--> statement-breakpoint
ALTER TABLE "seasons" DROP COLUMN "endpoint_ends_on";--> statement-breakpoint
ALTER TABLE "seasons" ADD CONSTRAINT "season_windows" CHECK ("seasons"."baseline_starts_on" >= "seasons"."starts_on" and "seasons"."baseline_ends_on" >= "seasons"."baseline_starts_on" and "seasons"."baseline_ends_on" < "seasons"."ends_on");