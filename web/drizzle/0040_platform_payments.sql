CREATE TYPE "public"."platform_payment_kind" AS ENUM('invoice', 'sms_credits');--> statement-breakpoint
CREATE TYPE "public"."platform_payment_status" AS ENUM('pending', 'paid', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "platform_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"kind" "platform_payment_kind" NOT NULL,
	"invoice_id" uuid,
	"credits" integer,
	"amount" bigint NOT NULL,
	"vat_amount" bigint DEFAULT 0 NOT NULL,
	"reference" text NOT NULL,
	"method" text NOT NULL,
	"payer_phone" text,
	"provider_ref" text,
	"status" "platform_payment_status" DEFAULT 'pending' NOT NULL,
	"requested_by" uuid,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_payments_reference_unique" UNIQUE("reference"),
	CONSTRAINT "platform_payments_providerRef_unique" UNIQUE("provider_ref")
);
--> statement-breakpoint
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_invoice_id_platform_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."platform_invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_payments_school_id_status_index" ON "platform_payments" USING btree ("school_id","status");--> statement-breakpoint
CREATE INDEX "platform_payments_status_index" ON "platform_payments" USING btree ("status");