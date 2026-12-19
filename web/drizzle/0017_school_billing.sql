CREATE TYPE "public"."platform_invoice_status" AS ENUM('unpaid', 'paid', 'void');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('trialing', 'active', 'past_due', 'suspended', 'cancelled');--> statement-breakpoint
CREATE TABLE "platform_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"number" text NOT NULL,
	"plan_name" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"amount" bigint NOT NULL,
	"due_on" date NOT NULL,
	"status" "platform_invoice_status" DEFAULT 'unpaid' NOT NULL,
	"paid_at" timestamp with time zone,
	"payment_method" text,
	"payment_ref" text,
	"recorded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_invoices_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "school_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"status" "subscription_status" DEFAULT 'trialing' NOT NULL,
	"cycle" text DEFAULT 'monthly' NOT NULL,
	"trial_ends_on" date,
	"current_period_start" date,
	"current_period_end" date,
	"custom_price_ugx" bigint,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "school_subscriptions_schoolId_unique" UNIQUE("school_id")
);
--> statement-breakpoint
CREATE TABLE "subscription_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"price_monthly_usd" integer,
	"price_monthly_ugx" bigint,
	"max_students" integer,
	"max_staff" integer,
	"trial_days" integer,
	"features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_plans_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_subscription_id_school_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."school_subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_subscriptions" ADD CONSTRAINT "school_subscriptions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_subscriptions" ADD CONSTRAINT "school_subscriptions_plan_id_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."subscription_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_invoices_school_id_status_index" ON "platform_invoices" USING btree ("school_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_invoices_subscription_id_period_start_index" ON "platform_invoices" USING btree ("subscription_id","period_start");--> statement-breakpoint
-- The five tiers of spec 4.4. Prices start at the low end of each range, limits at the high end; UGX at 3,700 per USD.
-- All of these are editable by a System Master on the platform console.
INSERT INTO "subscription_plans" ("code", "name", "price_monthly_usd", "price_monthly_ugx", "max_students", "max_staff", "trial_days", "sort_order") VALUES
  ('trial', 'Trial', NULL, NULL, 100, 20, 30, 1),
  ('basic', 'Basic', 25, 92500, 500, 50, NULL, 2),
  ('standard', 'Standard', 75, 277500, 2000, 200, NULL, 3),
  ('premium', 'Premium', 200, 740000, NULL, NULL, NULL, 4),
  ('enterprise', 'Enterprise', NULL, NULL, NULL, NULL, NULL, 5)
ON CONFLICT ("code") DO NOTHING;--> statement-breakpoint
-- Schools that exist today are pilots: an open-ended trial (no end date) until EDUCOM picks their plan.
INSERT INTO "school_subscriptions" ("school_id", "plan_id", "status", "trial_ends_on", "note")
SELECT s."id", p."id", 'trialing', NULL, 'Pilot school: open-ended trial until a plan is chosen'
FROM "schools" s CROSS JOIN "subscription_plans" p WHERE p."code" = 'trial'
ON CONFLICT ("school_id") DO NOTHING;
