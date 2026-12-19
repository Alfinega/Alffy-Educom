CREATE TABLE "campuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"address" text,
	"phone" text,
	"district" text,
	"is_main" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"campus_id" uuid,
	"name" text NOT NULL,
	"kind" text DEFAULT 'academic' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fee_items" ADD COLUMN "campus_id" uuid;--> statement-breakpoint
ALTER TABLE "hostels" ADD COLUMN "campus_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "campus_id" uuid;--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "campus_id" uuid;--> statement-breakpoint
ALTER TABLE "streams" ADD COLUMN "campus_id" uuid;--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campuses_school_id_code_index" ON "campuses" USING btree ("school_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "campuses_school_id_name_index" ON "campuses" USING btree ("school_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "campuses_one_main_per_school" ON "campuses" USING btree ("school_id") WHERE "campuses"."is_main";--> statement-breakpoint
CREATE UNIQUE INDEX "departments_school_id_name_index" ON "departments" USING btree ("school_id","name");--> statement-breakpoint
ALTER TABLE "fee_items" ADD CONSTRAINT "fee_items_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hostels" ADD CONSTRAINT "hostels_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streams" ADD CONSTRAINT "streams_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Backfill: every existing school gets its main campus, and its classes are placed there.
INSERT INTO "campuses" ("school_id", "name", "code", "address", "phone", "is_main")
SELECT "id", 'Main campus', 'MAIN', "address", "phone", true FROM "schools";--> statement-breakpoint
UPDATE "streams" st SET "campus_id" = c."id" FROM "campuses" c WHERE c."school_id" = st."school_id" AND c."is_main";--> statement-breakpoint
-- Backfill: the department names already in use become department records.
INSERT INTO "departments" ("school_id", "name", "kind")
SELECT DISTINCT "school_id", "department", CASE WHEN "department" IN ('Finance','HR','Library','Transport','Boarding','Stores','Administration') THEN 'office' ELSE 'academic' END
FROM (
  SELECT "school_id", "department" FROM "memberships" WHERE "department" IS NOT NULL AND btrim("department") <> ''
  UNION SELECT "school_id", "department" FROM "subjects" WHERE btrim("department") <> ''
) d
ON CONFLICT DO NOTHING;
