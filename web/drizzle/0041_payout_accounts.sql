CREATE TYPE "public"."payout_account_status" AS ENUM('pending', 'verified', 'rejected', 'replaced');--> statement-breakpoint
CREATE TABLE "country_clearances" (
	"country" text PRIMARY KEY NOT NULL,
	"payments_cleared" boolean DEFAULT false NOT NULL,
	"route" text,
	"reference" text,
	"cleared_on" date,
	"note" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payout_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"method" text NOT NULL,
	"bank_name" text,
	"branch" text,
	"account_name" text NOT NULL,
	"account_number" text NOT NULL,
	"registration_no" text,
	"tin" text,
	"status" "payout_account_status" DEFAULT 'pending' NOT NULL,
	"requested_by" uuid,
	"checked_by" uuid,
	"checked_at" timestamp with time zone,
	"checks" jsonb,
	"reject_reason" text,
	"usable_from" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "country_clearances" ADD CONSTRAINT "country_clearances_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_checked_by_users_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payout_accounts_school_id_status_index" ON "payout_accounts" USING btree ("school_id","status");