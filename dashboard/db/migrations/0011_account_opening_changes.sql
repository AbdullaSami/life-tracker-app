CREATE TABLE "account_opening_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"delta_minor" bigint NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account_opening_changes" ADD CONSTRAINT "account_opening_changes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_opening_changes_account_idx" ON "account_opening_changes" USING btree ("account_id","changed_at");--> statement-breakpoint
-- Opening balances set before this log existed: count them when the account was added.
INSERT INTO "account_opening_changes" ("account_id", "delta_minor", "changed_at")
SELECT "id", "opening_balance_minor", "created_at" FROM "accounts" WHERE "opening_balance_minor" <> 0;
