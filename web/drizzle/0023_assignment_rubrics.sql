ALTER TABLE "assignments" ADD COLUMN "rubric" jsonb;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "rubric_picks" jsonb;