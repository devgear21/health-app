ALTER TABLE "participants" ADD COLUMN "photo_storage_key" text;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "photo_media_type" text;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "photo_byte_size" integer;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "photo_sha256" text;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "photo_updated_at" timestamp with time zone;