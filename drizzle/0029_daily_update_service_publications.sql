ALTER TABLE "publications" ALTER COLUMN "published_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "publications" ADD COLUMN "published_by_service" text;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publication_publisher" CHECK (("publications"."published_by" is not null)::int + ("publications"."published_by_service" is not null)::int = 1);