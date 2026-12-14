CREATE TABLE "online_class_streams" (
	"class_id" uuid NOT NULL,
	"stream_id" uuid NOT NULL,
	CONSTRAINT "online_class_streams_class_id_stream_id_pk" PRIMARY KEY("class_id","stream_id")
);
--> statement-breakpoint
ALTER TABLE "online_classes" ALTER COLUMN "stream_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "online_classes" ALTER COLUMN "subject_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "online_classes" ADD COLUMN "audience" text DEFAULT 'streams' NOT NULL;--> statement-breakpoint
ALTER TABLE "online_class_streams" ADD CONSTRAINT "online_class_streams_class_id_online_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."online_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_class_streams" ADD CONSTRAINT "online_class_streams_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "online_class_streams_stream_id_index" ON "online_class_streams" USING btree ("stream_id");--> statement-breakpoint
INSERT INTO "online_class_streams" ("class_id", "stream_id") SELECT "id", "stream_id" FROM "online_classes" WHERE "stream_id" IS NOT NULL ON CONFLICT DO NOTHING;
