CREATE TABLE "exam_outage_credits" (
	"outage_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"minutes" integer NOT NULL,
	"reopened" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_outage_credits_outage_id_attempt_id_pk" PRIMARY KEY("outage_id","attempt_id")
);
--> statement-breakpoint
CREATE TABLE "service_outages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exam_outage_credits" ADD CONSTRAINT "exam_outage_credits_outage_id_service_outages_id_fk" FOREIGN KEY ("outage_id") REFERENCES "public"."service_outages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_outage_credits" ADD CONSTRAINT "exam_outage_credits_attempt_id_exam_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."exam_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_outages" ADD CONSTRAINT "service_outages_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_outages" ADD CONSTRAINT "service_outages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Submitted answers stay locked. One exception (spec 5.9, outage recovery): an attempt the system auto-submitted may be
-- reopened (submitted_at back to NULL, answers unchanged) inside a transaction that names it in educom.reopen_attempt.
CREATE OR REPLACE FUNCTION exam_attempt_lock() RETURNS trigger AS $fn$
BEGIN
  IF OLD.submitted_at IS NOT NULL AND NEW.submitted_at IS NULL AND OLD.auto_submitted
     AND current_setting('educom.reopen_attempt', true) = OLD.id::text
     AND NEW.answers IS NOT DISTINCT FROM OLD.answers AND NEW."order" IS NOT DISTINCT FROM OLD."order" AND NEW.started_at IS NOT DISTINCT FROM OLD.started_at THEN
    RETURN NEW;
  END IF;
  IF OLD.submitted_at IS NOT NULL AND (NEW.answers IS DISTINCT FROM OLD.answers OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at OR NEW."order" IS DISTINCT FROM OLD."order" OR NEW.started_at IS DISTINCT FROM OLD.started_at) THEN
    RAISE EXCEPTION 'Submitted exam answers cannot be changed';
  END IF;
  RETURN NEW;
END
$fn$ LANGUAGE plpgsql;
