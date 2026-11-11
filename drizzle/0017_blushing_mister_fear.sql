ALTER TABLE "jobs" ADD COLUMN "lease_owner" uuid;--> statement-breakpoint
ALTER TABLE "score_snapshots" ADD COLUMN "health_rank" integer;--> statement-breakpoint
ALTER TABLE "score_snapshots" ADD COLUMN "improvement_rank" integer;--> statement-breakpoint
ALTER TABLE "score_snapshots" ADD COLUMN "overall_rank" integer;