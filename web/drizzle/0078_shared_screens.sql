CREATE TABLE "poll_screen_tallies" (
	"poll_id" uuid PRIMARY KEY NOT NULL,
	"total" integer NOT NULL,
	"counts" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shared_screen_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"screen_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shared_screen_devices_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "shared_screens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"stream_id" uuid,
	"boards" text[] NOT NULL,
	"poll_ids" uuid[] DEFAULT '{}' NOT NULL,
	"code_hash" text NOT NULL,
	"code_hint" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"max_devices" integer DEFAULT 5 NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shared_screens_codeHash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
ALTER TABLE "poll_screen_tallies" ADD CONSTRAINT "poll_screen_tallies_poll_id_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."polls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_screen_devices" ADD CONSTRAINT "shared_screen_devices_screen_id_shared_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."shared_screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_screens" ADD CONSTRAINT "shared_screens_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_screens" ADD CONSTRAINT "shared_screens_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_screens" ADD CONSTRAINT "shared_screens_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shared_screen_devices_screen_id_index" ON "shared_screen_devices" USING btree ("screen_id");--> statement-breakpoint
CREATE INDEX "shared_screens_school_id_index" ON "shared_screens" USING btree ("school_id");