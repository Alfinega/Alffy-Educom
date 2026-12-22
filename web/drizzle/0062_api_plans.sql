ALTER TYPE "public"."platform_payment_kind" ADD VALUE 'api_plan';--> statement-breakpoint
CREATE TABLE "api_usage" (
	"school_id" uuid NOT NULL,
	"day" date NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "api_usage_school_id_day_pk" PRIMARY KEY("school_id","day")
);
--> statement-breakpoint
ALTER TABLE "platform_payments" ADD COLUMN "api_plan" text;--> statement-breakpoint
ALTER TABLE "api_usage" ADD CONSTRAINT "api_usage_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;