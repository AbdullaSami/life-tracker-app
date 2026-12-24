ALTER TABLE "categories" ADD COLUMN "settles_expenses" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "settles_transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_settles_transaction_id_transactions_id_fk" FOREIGN KEY ("settles_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_settles_idx" ON "transactions" USING btree ("settles_transaction_id");--> statement-breakpoint
-- Your existing "Settling an account or an invoice" income category settles expenses from the start.
UPDATE "categories" SET "settles_expenses" = true WHERE "kind" = 'income' AND "name" ILIKE 'settling an account%';
