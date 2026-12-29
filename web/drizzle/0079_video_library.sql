CREATE TABLE "library_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"provider" text NOT NULL,
	"ref" text NOT NULL,
	"subject" text NOT NULL,
	"levels" text[] DEFAULT '{}' NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"credit" text NOT NULL,
	"rights" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_lessons" ADD COLUMN "library_video_id" uuid;--> statement-breakpoint
ALTER TABLE "library_videos" ADD CONSTRAINT "library_videos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "library_videos_provider_ref_index" ON "library_videos" USING btree ("provider","ref");--> statement-breakpoint
CREATE INDEX "library_videos_published_subject_index" ON "library_videos" USING btree ("published","subject");--> statement-breakpoint
ALTER TABLE "video_lessons" ADD CONSTRAINT "video_lessons_library_video_id_library_videos_id_fk" FOREIGN KEY ("library_video_id") REFERENCES "public"."library_videos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_lessons_library_video_id_index" ON "video_lessons" USING btree ("library_video_id");