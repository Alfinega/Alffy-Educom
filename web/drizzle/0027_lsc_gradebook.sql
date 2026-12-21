CREATE TABLE "competency_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"score" numeric(2, 1) NOT NULL,
	"entered_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "competency_scores_range" CHECK ("competency_scores"."score" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "learner_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"term_id" uuid NOT NULL,
	"subject_id" uuid,
	"title" text NOT NULL,
	"implementation" numeric(2, 1),
	"reporting" numeric(2, 1),
	"dissemination" numeric(2, 1),
	"score" numeric(2, 1),
	"for_uneb" boolean DEFAULT false NOT NULL,
	"entered_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_projects_scores" CHECK (coalesce("learner_projects"."implementation", 0) between 0 and 3 and coalesce("learner_projects"."reporting", 0) between 0 and 3 and coalesce("learner_projects"."dissemination", 0) between 0 and 3 and coalesce("learner_projects"."score", 0) between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "lsc_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"term_id" uuid NOT NULL,
	"stream_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"status" "assessment_status" DEFAULT 'draft' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "lsc_subject_notes" (
	"sheet_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"generic_skills" text,
	"remark" text,
	"end_of_year" numeric(2, 1),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lsc_subject_notes_sheet_id_student_id_pk" PRIMARY KEY("sheet_id","student_id"),
	CONSTRAINT "lsc_subject_notes_eoy" CHECK ("lsc_subject_notes"."end_of_year" is null or "lsc_subject_notes"."end_of_year" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "competency_scores" ADD CONSTRAINT "competency_scores_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_scores" ADD CONSTRAINT "competency_scores_sheet_id_lsc_sheets_id_fk" FOREIGN KEY ("sheet_id") REFERENCES "public"."lsc_sheets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_scores" ADD CONSTRAINT "competency_scores_topic_id_curriculum_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."curriculum_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_scores" ADD CONSTRAINT "competency_scores_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competency_scores" ADD CONSTRAINT "competency_scores_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_projects" ADD CONSTRAINT "learner_projects_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_projects" ADD CONSTRAINT "learner_projects_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_projects" ADD CONSTRAINT "learner_projects_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_projects" ADD CONSTRAINT "learner_projects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_projects" ADD CONSTRAINT "learner_projects_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lsc_sheets" ADD CONSTRAINT "lsc_sheets_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lsc_sheets" ADD CONSTRAINT "lsc_sheets_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lsc_sheets" ADD CONSTRAINT "lsc_sheets_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lsc_sheets" ADD CONSTRAINT "lsc_sheets_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lsc_sheets" ADD CONSTRAINT "lsc_sheets_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lsc_subject_notes" ADD CONSTRAINT "lsc_subject_notes_sheet_id_lsc_sheets_id_fk" FOREIGN KEY ("sheet_id") REFERENCES "public"."lsc_sheets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lsc_subject_notes" ADD CONSTRAINT "lsc_subject_notes_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "competency_scores_unique" ON "competency_scores" USING btree ("sheet_id","topic_id","student_id");--> statement-breakpoint
CREATE INDEX "competency_scores_student_id_index" ON "competency_scores" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "learner_projects_school_id_student_id_index" ON "learner_projects" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "learner_projects_one_uneb" ON "learner_projects" USING btree ("student_id") WHERE "learner_projects"."for_uneb";--> statement-breakpoint
CREATE UNIQUE INDEX "lsc_sheets_unique" ON "lsc_sheets" USING btree ("term_id","stream_id","subject_id");