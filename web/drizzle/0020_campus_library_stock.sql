ALTER TABLE "books" ADD COLUMN "campus_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "campus_id" uuid;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;