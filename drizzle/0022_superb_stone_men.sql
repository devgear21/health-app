CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"source" text NOT NULL,
	"schema_version" text NOT NULL,
	"file_hash" text NOT NULL,
	"state" text DEFAULT 'processing' NOT NULL,
	"total_rows" integer NOT NULL,
	"imported_rows" integer DEFAULT 0 NOT NULL,
	"replayed_rows" integer DEFAULT 0 NOT NULL,
	"failed_rows" integer DEFAULT 0 NOT NULL,
	"submitted_by" uuid NOT NULL,
	"correlation_id" uuid NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_batch_group_source_hash" UNIQUE("group_id","source","file_hash"),
	CONSTRAINT "import_batch_state" CHECK ("import_batches"."state" in ('processing','completed','completed_with_errors','failed')),
	CONSTRAINT "import_batch_counts" CHECK ("import_batches"."total_rows" >= 0 and "import_batches"."imported_rows" >= 0 and "import_batches"."replayed_rows" >= 0 and "import_batches"."failed_rows" >= 0 and "import_batches"."imported_rows" + "import_batches"."replayed_rows" + "import_batches"."failed_rows" <= "import_batches"."total_rows")
);
--> statement-breakpoint
CREATE TABLE "import_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"line" integer NOT NULL,
	"source_event_id" text,
	"state" text NOT NULL,
	"error_code" text,
	"measurement_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_row_batch_line" UNIQUE("batch_id","line"),
	CONSTRAINT "import_row_state" CHECK ("import_rows"."state" in ('imported','replayed','failed')),
	CONSTRAINT "import_row_outcome" CHECK (("import_rows"."state" = 'failed' and "import_rows"."error_code" is not null and "import_rows"."measurement_id" is null) or ("import_rows"."state" <> 'failed' and "import_rows"."error_code" is null and "import_rows"."measurement_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_submitted_by_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_batch_id_import_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_measurement_id_measurements_id_fk" FOREIGN KEY ("measurement_id") REFERENCES "public"."measurements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_batch_operations_idx" ON "import_batches" USING btree ("group_id","state","created_at");--> statement-breakpoint
CREATE INDEX "import_row_failure_idx" ON "import_rows" USING btree ("batch_id","state");