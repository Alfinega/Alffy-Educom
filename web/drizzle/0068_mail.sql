CREATE TABLE "mail_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"thread_id" uuid,
	"reply_to_id" uuid,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"draft_to" jsonb,
	"sent_at" timestamp with time zone,
	"sender_folder" text DEFAULT 'sent' NOT NULL,
	"sender_gone" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"folder" text DEFAULT 'inbox' NOT NULL,
	"gone" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "mail_messages" ADD CONSTRAINT "mail_messages_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_messages" ADD CONSTRAINT "mail_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_recipients" ADD CONSTRAINT "mail_recipients_message_id_mail_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."mail_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_recipients" ADD CONSTRAINT "mail_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_messages_school_id_sender_id_sent_at_index" ON "mail_messages" USING btree ("school_id","sender_id","sent_at");--> statement-breakpoint
CREATE INDEX "mail_messages_thread_id_index" ON "mail_messages" USING btree ("thread_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mail_recipients_message_id_user_id_index" ON "mail_recipients" USING btree ("message_id","user_id");--> statement-breakpoint
CREATE INDEX "mail_recipients_user_id_folder_index" ON "mail_recipients" USING btree ("user_id","folder");