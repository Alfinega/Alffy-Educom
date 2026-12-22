ALTER TABLE "listings" ADD COLUMN "kind" text DEFAULT 'physical' NOT NULL;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "digital_content" text;