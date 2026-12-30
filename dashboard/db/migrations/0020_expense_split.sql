CREATE TABLE "expense_split_paybacks" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"share_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_split_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"expense_id" uuid NOT NULL,
	"name" text NOT NULL,
	"share_minor" bigint NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "expense_split_paybacks_share_idx" ON "expense_split_paybacks" USING btree ("share_id");--> statement-breakpoint
CREATE INDEX "expense_split_shares_expense_idx" ON "expense_split_shares" USING btree ("expense_id","position");