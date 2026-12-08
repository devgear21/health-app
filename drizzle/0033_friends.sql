CREATE TABLE "friend_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"state_changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "friend_request_state" CHECK ("friend_requests"."state" in ('open','accepted','declined','cancelled')),
	CONSTRAINT "friend_request_not_self" CHECK ("friend_requests"."sender_id" <> "friend_requests"."recipient_id")
);
--> statement-breakpoint
CREATE TABLE "friendships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"participant_low_id" uuid NOT NULL,
	"participant_high_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "friendship_pair" UNIQUE("participant_low_id","participant_high_id"),
	CONSTRAINT "friendship_pair_order" CHECK ("friendships"."participant_low_id" < "friendships"."participant_high_id")
);
--> statement-breakpoint
ALTER TABLE "friend_requests" ADD CONSTRAINT "friend_requests_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_requests" ADD CONSTRAINT "friend_request_sender_fk" FOREIGN KEY ("group_id","sender_id") REFERENCES "public"."participants"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_requests" ADD CONSTRAINT "friend_request_recipient_fk" FOREIGN KEY ("group_id","recipient_id") REFERENCES "public"."participants"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendship_low_participant_fk" FOREIGN KEY ("group_id","participant_low_id") REFERENCES "public"."participants"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendship_high_participant_fk" FOREIGN KEY ("group_id","participant_high_id") REFERENCES "public"."participants"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "friend_request_open_pair" ON "friend_requests" USING btree (least("sender_id", "recipient_id"),greatest("sender_id", "recipient_id")) WHERE "friend_requests"."state" = 'open';--> statement-breakpoint
CREATE INDEX "friend_request_recipient_idx" ON "friend_requests" USING btree ("recipient_id","state");--> statement-breakpoint
CREATE INDEX "friend_request_sender_idx" ON "friend_requests" USING btree ("sender_id","state");--> statement-breakpoint
CREATE INDEX "friendship_high_idx" ON "friendships" USING btree ("participant_high_id");