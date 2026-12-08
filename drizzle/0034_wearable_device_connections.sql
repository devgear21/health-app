CREATE TABLE "device_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"participant_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_user_id" text,
	"access_token_ciphertext" text,
	"refresh_token_ciphertext" text,
	"access_token_expires_at" timestamp with time zone,
	"scopes" text,
	"apple_ingest_token_hash" text,
	"body_fat_condition" text DEFAULT 'other_time' NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "device_connections_apple_ingest_token_hash_unique" UNIQUE("apple_ingest_token_hash"),
	CONSTRAINT "device_connection_participant_id" UNIQUE("participant_id","id"),
	CONSTRAINT "device_connection_provider" CHECK ("device_connections"."provider" in ('whoop','apple_hae')),
	CONSTRAINT "device_connection_body_fat_condition" CHECK ("device_connections"."body_fat_condition" in ('morning_fasted','other_time'))
);
--> statement-breakpoint
CREATE TABLE "marker_sources" (
	"participant_id" uuid NOT NULL,
	"marker" text NOT NULL,
	"connection_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marker_sources_participant_id_marker_pk" PRIMARY KEY("participant_id","marker"),
	CONSTRAINT "marker_source_marker" CHECK ("marker_sources"."marker" in ('vo2_max','resting_heart_rate','sleep','body_fat','body_weight'))
);
--> statement-breakpoint
CREATE TABLE "wearable_daily_values" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"participant_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"metric" text NOT NULL,
	"local_date" date NOT NULL,
	"value" numeric NOT NULL,
	"source_record_id" text NOT NULL,
	"source_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wearable_daily_value_night" UNIQUE("connection_id","metric","local_date"),
	CONSTRAINT "wearable_daily_value_metric" CHECK ("wearable_daily_values"."metric" in ('resting_heart_rate'))
);
--> statement-breakpoint
ALTER TABLE "device_connections" ADD CONSTRAINT "device_connections_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marker_sources" ADD CONSTRAINT "marker_source_connection_fk" FOREIGN KEY ("participant_id","connection_id") REFERENCES "public"."device_connections"("participant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wearable_daily_values" ADD CONSTRAINT "wearable_daily_value_connection_fk" FOREIGN KEY ("participant_id","connection_id") REFERENCES "public"."device_connections"("participant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "device_connection_live_provider" ON "device_connections" USING btree ("participant_id","provider") WHERE "device_connections"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "device_connection_live_external_user" ON "device_connections" USING btree ("provider","external_user_id") WHERE "device_connections"."revoked_at" is null and "device_connections"."external_user_id" is not null;--> statement-breakpoint
CREATE INDEX "wearable_daily_value_participant_idx" ON "wearable_daily_values" USING btree ("participant_id","metric","local_date");