ALTER TABLE "kill_switches" ADD COLUMN "level" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "kill_switches" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "kill_switches" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "kill_switches" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "kill_switches" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kill_switches" ADD COLUMN "lift_requested_by" uuid;--> statement-breakpoint
ALTER TABLE "settlements" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "system_function" text;--> statement-breakpoint
ALTER TABLE "kill_switches" ADD CONSTRAINT "kill_switches_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kill_switches" ADD CONSTRAINT "kill_switches_lift_requested_by_users_id_fk" FOREIGN KEY ("lift_requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
UPDATE "kill_switches" SET "level" = 2 WHERE "feature" = '*';