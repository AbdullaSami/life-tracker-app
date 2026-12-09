ALTER TABLE "accounts" ADD COLUMN "card_last4" text;--> statement-breakpoint
CREATE INDEX "accounts_card_last4_idx" ON "accounts" USING btree ("card_last4");