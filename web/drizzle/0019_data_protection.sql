CREATE TYPE "public"."data_request_kind" AS ENUM('access', 'correction', 'deletion', 'objection', 'other');--> statement-breakpoint
CREATE TYPE "public"."data_request_status" AS ENUM('open', 'in_progress', 'completed', 'refused');--> statement-breakpoint
CREATE TABLE "data_breaches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid,
	"discovered_at" timestamp with time zone NOT NULL,
	"summary" text NOT NULL,
	"data_kinds" text[] DEFAULT '{}' NOT NULL,
	"people_affected" integer,
	"containment" text,
	"reported_to_regulator_at" timestamp with time zone,
	"people_notified_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"recorded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "data_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid,
	"requester_name" text NOT NULL,
	"requester_contact" text NOT NULL,
	"relation" text NOT NULL,
	"about_name" text,
	"kind" "data_request_kind" NOT NULL,
	"details" text NOT NULL,
	"received_on" date NOT NULL,
	"due_on" date NOT NULL,
	"status" "data_request_status" DEFAULT 'open' NOT NULL,
	"outcome" text,
	"handled_by" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "data_breaches" ADD CONSTRAINT "data_breaches_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_breaches" ADD CONSTRAINT "data_breaches_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_requests_school_id_status_index" ON "data_requests" USING btree ("school_id","status");