ALTER TABLE "online_class_messages" ADD COLUMN "room" integer;--> statement-breakpoint
ALTER TABLE "online_class_participants" ADD COLUMN "waiting" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "online_class_participants" ADD COLUMN "room" integer;--> statement-breakpoint
ALTER TABLE "online_classes" ADD COLUMN "waiting_room" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "online_classes" ADD COLUMN "breakouts" jsonb;