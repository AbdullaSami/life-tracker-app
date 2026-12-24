CREATE TYPE "public"."change_action" AS ENUM('create', 'update', 'delete', 'restore');--> statement-breakpoint
CREATE TYPE "public"."change_source" AS ENUM('dashboard', 'app', 'shortcut', 'sms', 'review', 'connector', 'system');--> statement-breakpoint
CREATE TABLE "duplicate_dismissals" (
	"a" uuid NOT NULL,
	"b" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "duplicate_dismissals_a_b_pk" PRIMARY KEY("a","b")
);
--> statement-breakpoint
CREATE TABLE "transaction_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "transaction_changes_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"transaction_id" uuid NOT NULL,
	"action" "change_action" NOT NULL,
	"source" "change_source" NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"links" jsonb,
	"undo_of" uuid,
	"undone_at" timestamp with time zone,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_a_transactions_id_fk" FOREIGN KEY ("a") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_b_transactions_id_fk" FOREIGN KEY ("b") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transaction_changes_tx_idx" ON "transaction_changes" USING btree ("transaction_id","seq");--> statement-breakpoint
CREATE INDEX "transaction_changes_deleted_idx" ON "transaction_changes" USING btree ("action","changed_at");