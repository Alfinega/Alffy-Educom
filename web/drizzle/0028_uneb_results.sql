CREATE TABLE "uneb_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"year_id" uuid NOT NULL,
	"index_no" text,
	"result" integer,
	"project_grade" text,
	"grades" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"entered_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uneb_results_result" CHECK ("uneb_results"."result" is null or "uneb_results"."result" between 1 and 3),
	CONSTRAINT "uneb_results_project" CHECK ("uneb_results"."project_grade" is null or "uneb_results"."project_grade" in ('A', 'B', 'C', 'D', 'E'))
);
--> statement-breakpoint
ALTER TABLE "uneb_results" ADD CONSTRAINT "uneb_results_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uneb_results" ADD CONSTRAINT "uneb_results_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uneb_results" ADD CONSTRAINT "uneb_results_year_id_academic_years_id_fk" FOREIGN KEY ("year_id") REFERENCES "public"."academic_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uneb_results" ADD CONSTRAINT "uneb_results_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uneb_results_unique" ON "uneb_results" USING btree ("student_id","year_id");--> statement-breakpoint
CREATE INDEX "uneb_results_school_id_year_id_index" ON "uneb_results" USING btree ("school_id","year_id");