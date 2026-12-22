CREATE TABLE "follows" (
	"follower_id" uuid NOT NULL,
	"followee_id" uuid NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follows_follower_id_followee_id_school_id_pk" PRIMARY KEY("follower_id","followee_id","school_id")
);
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "shared_post_id" uuid;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "tags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_follower_id_users_id_fk" FOREIGN KEY ("follower_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_followee_id_users_id_fk" FOREIGN KEY ("followee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_shared_post_id_posts_id_fk" FOREIGN KEY ("shared_post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "posts_shared_post_id_index" ON "posts" USING btree ("shared_post_id");--> statement-breakpoint
CREATE INDEX "posts_tags_gin" ON "posts" USING gin ("tags");--> statement-breakpoint
UPDATE "posts" SET "tags" = COALESCE((SELECT array_agg(t ORDER BY first) FROM (SELECT lower(m[2]) AS t, min(o) AS first FROM regexp_matches("body", '(^|[^A-Za-z0-9_&])#([A-Za-z][A-Za-z0-9_]{1,29})(?![A-Za-z0-9_])', 'g') WITH ORDINALITY AS x(m, o) GROUP BY lower(m[2]) ORDER BY min(o) LIMIT 10) q), '{}') WHERE "body" LIKE '%#%';
