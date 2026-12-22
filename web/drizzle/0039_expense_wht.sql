ALTER TABLE "expenses" ADD COLUMN "wht_rate" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "wht_amount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "wht_exempt" boolean DEFAULT false NOT NULL;