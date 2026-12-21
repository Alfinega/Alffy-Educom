CREATE TABLE "uneb_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"year_id" uuid NOT NULL,
	"stream_id" uuid NOT NULL,
	"terms" integer[] NOT NULL,
	"submitted_by" uuid,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unlocked_by" uuid,
	"unlocked_at" timestamp with time zone,
	"unlock_reason" text
);
--> statement-breakpoint
ALTER TABLE "uneb_submissions" ADD CONSTRAINT "uneb_submissions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uneb_submissions" ADD CONSTRAINT "uneb_submissions_year_id_academic_years_id_fk" FOREIGN KEY ("year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uneb_submissions" ADD CONSTRAINT "uneb_submissions_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uneb_submissions" ADD CONSTRAINT "uneb_submissions_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uneb_submissions" ADD CONSTRAINT "uneb_submissions_unlocked_by_users_id_fk" FOREIGN KEY ("unlocked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uneb_submissions_open" ON "uneb_submissions" USING btree ("stream_id","year_id") WHERE "uneb_submissions"."unlocked_at" is null;--> statement-breakpoint
CREATE INDEX "uneb_submissions_school_id_year_id_index" ON "uneb_submissions" USING btree ("school_id","year_id");