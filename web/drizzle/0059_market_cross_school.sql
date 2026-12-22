ALTER TABLE "listings" ADD COLUMN "cross_school" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "buyer_school_id" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_buyer_school_id_schools_id_fk" FOREIGN KEY ("buyer_school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;