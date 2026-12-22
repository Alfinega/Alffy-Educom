CREATE TABLE "creator_plans" (
	"seller_id" uuid NOT NULL,
	"school_id" uuid NOT NULL,
	"monthly_price" bigint NOT NULL,
	"seat_price" bigint,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_plans_seller_id_school_id_pk" PRIMARY KEY("seller_id","school_id")
);
--> statement-breakpoint
CREATE TABLE "library_subs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"payer_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"department" text,
	"seats" integer DEFAULT 1 NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creator_plans" ADD CONSTRAINT "creator_plans_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_plans" ADD CONSTRAINT "creator_plans_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_subs" ADD CONSTRAINT "library_subs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_subs" ADD CONSTRAINT "library_subs_creator_id_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_subs" ADD CONSTRAINT "library_subs_payer_id_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_subs_school_id_creator_id_ends_at_index" ON "library_subs" USING btree ("school_id","creator_id","ends_at");