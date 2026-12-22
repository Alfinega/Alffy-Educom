ALTER TABLE "purchases" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "appeal_reason" text;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "appealed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "appealed_by" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "appeal_outcome" text;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "appeal_decided_by" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "appeal_note" text;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_appealed_by_users_id_fk" FOREIGN KEY ("appealed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_appeal_decided_by_users_id_fk" FOREIGN KEY ("appeal_decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;