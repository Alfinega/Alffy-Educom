CREATE TYPE "public"."curriculum_model" AS ENUM('marks', 'lsc');--> statement-breakpoint
ALTER TABLE "campuses" ADD COLUMN "uneb_centre_no" text;--> statement-breakpoint
ALTER TABLE "levels" ADD COLUMN "curriculum" "curriculum_model" DEFAULT 'marks' NOT NULL;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "uneb_centre_no" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "lin" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "uneb_index_no" text;--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN "uneb_code" text;--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN "lsc_compulsory_lower" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN "lsc_compulsory_upper" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN "lsc_elective_group" text;--> statement-breakpoint
CREATE UNIQUE INDEX "students_school_lin" ON "students" USING btree ("school_id","lin") WHERE "students"."lin" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "students_school_uneb_index" ON "students" USING btree ("school_id","uneb_index_no") WHERE "students"."uneb_index_no" is not null;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_lsc_elective_group" CHECK ("subjects"."lsc_elective_group" in ('practical', 'language', 'religious'));